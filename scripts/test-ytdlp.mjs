import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, chmodSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import adapter from '../netlify/functions/ytdlp.js';

const videoUrl = 'https://v16-webapp-prime.tiktok.com/video/sample.mp4';
const imageUrl = 'https://scontent.cdninstagram.com/photo/sample.jpg';

const ttVideo = adapter.normalizeMedia({
  id: '123', title: 'Video uji', uploader: 'Creator', uploader_id: 'creator',
  thumbnail: 'https://example.com/cover.jpg',
  formats: [
    { url: videoUrl, ext: 'mp4', vcodec: 'h264', acodec: 'aac', height: 1080, format_id: 'best' },
    { url: 'https://v16-webapp-prime.tiktok.com/video/wm.mp4', ext: 'mp4', vcodec: 'h264', acodec: 'aac', height: 720, format_note: 'Watermarked', format_id: 'watermark' }
  ]
}, 'tiktok');
assert.equal(ttVideo.platform, 'tiktok');
assert.equal(ttVideo.title, 'Video uji');
assert.equal(ttVideo.video.nowm, videoUrl);
assert.match(ttVideo.video.wm, /wm\.mp4$/);

const ttImages = adapter.normalizeMedia({
  title: 'Slideshow', entries: [
    { ext: 'jpg', url: imageUrl, thumbnail: imageUrl },
    { ext: 'jpg', url: 'https://scontent.cdninstagram.com/photo/2.jpg' }
  ]
}, 'tiktok');
assert.equal(ttImages.images.length, 2);
assert.equal(ttImages.images[0], imageUrl);

const igReel = adapter.normalizeMedia({
  title: 'Reel uji', uploader: 'IG creator',
  formats: [{ url: 'https://scontent.cdninstagram.com/reel/sample.mp4', ext: 'mp4', vcodec: 'h264', acodec: 'aac', height: 720 }]
}, 'instagram');
assert.equal(igReel.platform, 'instagram');
assert.equal(igReel.items[0].type, 'video');
assert.match(igReel.items[0].url, /sample\.mp4$/);

const profile = adapter.normalizeProfile({
  uploader: 'Creator Name', entries: [
    { id: '12345', title: 'Post 1', url: 'https://www.tiktok.com/@creator/video/12345', thumbnail: 'https://example.com/a.jpg' }
  ]
}, 'creator');
assert.equal(profile.user.handle, 'creator');
assert.equal(profile.posts.length, 1);
assert.match(profile.posts[0].url, /12345$/);

// Exercise the child-process JSON adapter with a fake executable so this test
// remains deterministic and does not depend on Instagram/TikTok being online.
const dir = mkdtempSync(join(tmpdir(), 'roti-ytdlp-test-'));
const fake = join(dir, 'fake-ytdlp');
writeFileSync(fake, '#!/bin/sh\nprintf \'%s\\n\' \'{"id":"fixture","title":"fixture","formats":[{"url":"https://v16-webapp-prime.tiktok.com/video/fixture.mp4","ext":"mp4","vcodec":"h264","acodec":"aac"}]}\'\n');
chmodSync(fake, 0o755);
process.env.ROTI_YTDLP_BIN = fake;
try {
  const data = await adapter.runYtDlp('https://www.tiktok.com/@creator/video/123');
  assert.equal(data.id, 'fixture');

  // Exercise the deployed Netlify handler with the same fake executable.
  const require = createRequire(import.meta.url);
  const api = require('../netlify/functions/api.js');
  const ping = await api.handler({ queryStringParameters: { a: 'ping' }, headers: {} });
  const pingBody = JSON.parse(ping.body);
  assert.equal(pingBody.ok, true);
  assert.equal(pingBody.env.YTDLP, true);
  assert.ok(pingBody.env.MEDIA_CDN_ALLOWLIST >= 30);

  // yt-dlp often returns Google Video URLs for YouTube. The public download
  // route must allow known CDNs and reject arbitrary/private origins.
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      assert.match(String(url), /^https:\/\/r[0-9]+---sn-[a-z0-9]+\.googlevideo\.com\//i);
      return new Response(Buffer.from('media'), {
        status: 200,
        headers: { 'content-length': '5', 'content-type': 'video/mp4' }
      });
    };
    const fileResponse = await api.handler({ queryStringParameters: {
      a: 'dl', u: 'https://r1---sn-a5mekn7e.googlevideo.com/videoplayback?id=fixture', n: 'sample.mp4'
    }, headers: {} });
    assert.equal(fileResponse.statusCode, 200);
    assert.equal(Buffer.from(fileResponse.body, 'base64').toString(), 'media');
    assert.match(fileResponse.headers['content-disposition'], /sample\.mp4/);

    const blockedFile = await api.handler({ queryStringParameters: {
      a: 'dl', u: 'https://127.0.0.1/latest/meta-data', n: 'x'
    }, headers: {} });
    assert.equal(blockedFile.statusCode, 403);

    globalThis.fetch = async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/internal' } });
    const blockedRedirect = await api.handler({ queryStringParameters: {
      a: 'dl', u: 'https://r1---sn-a5mekn7e.googlevideo.com/videoplayback?id=redirect', n: 'x.mp4'
    }, headers: {} });
    assert.equal(blockedRedirect.statusCode, 403);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const ttResponse = await api.handler({ queryStringParameters: {
    a: 'video', q: 'https://www.tiktok.com/@creator/video/123'
  }, headers: {} });
  const ttBody = JSON.parse(ttResponse.body);
  assert.equal(ttResponse.statusCode, 200);
  assert.equal(ttBody.platform, 'tiktok');
  assert.match(ttBody.video.nowm, /fixture\.mp4$/);

  const igResponse = await api.handler({ queryStringParameters: {
    a: 'video', q: 'https://www.instagram.com/reel/ABC123/'
  }, headers: {} });
  const igBody = JSON.parse(igResponse.body);
  assert.equal(igResponse.statusCode, 200);
  assert.equal(igBody.platform, 'instagram');
  assert.equal(igBody.items[0].type, 'video');

  const ytResponse = await api.handler({ queryStringParameters: {
    a: 'video', q: 'https://www.youtube.com/watch?v=fixture123'
  }, headers: {} });
  const ytBody = JSON.parse(ytResponse.body);
  assert.equal(ytResponse.statusCode, 200);
  assert.equal(ytBody.platform, 'lain');
  assert.equal(ytBody.items[0].type, 'video');

  // Host parsing must reject look-alike domains before invoking the extractor.
  const lookalike = await api.handler({ queryStringParameters: {
    a: 'video', q: 'https://instagram.com.attacker.invalid/reel/ABC123/'
  }, headers: {} });
  assert.equal(lookalike.statusCode, 502);
  assert.match(JSON.parse(lookalike.body).error, /belum didukung/i);
} finally {
  delete process.env.ROTI_YTDLP_BIN;
  rmSync(dir, { recursive: true, force: true });
}

console.log('Roti Manis backend tests: 20+ assertions passed (yt-dlp adapter, platform routing, safe media downloads).');
