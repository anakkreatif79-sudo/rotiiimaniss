'use strict';

// Open-source media extraction adapter for Netlify Functions.
// The yt-dlp executable is installed during the Netlify build from its pinned
// official GitHub release. No API key or third-party downloader API is needed.

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp']);
const MAX_STDOUT = 5 * 1024 * 1024;
const MAX_STDERR = 128 * 1024;

function binaryCandidates() {
  const candidates = [];
  if (process.env.ROTI_YTDLP_BIN) candidates.push(process.env.ROTI_YTDLP_BIN);
  candidates.push(
    path.join(__dirname, 'vendor', 'yt-dlp_linux'),
    path.join(process.cwd(), 'netlify', 'functions', 'vendor', 'yt-dlp_linux'),
    path.join(process.cwd(), 'vendor', 'yt-dlp_linux')
  );
  return [...new Set(candidates)];
}

function getBinaryPath() {
  for (const candidate of binaryCandidates()) {
    try {
      fs.accessSync(candidate, fs.constants.X_OK);
      return candidate;
    } catch (_) {
      // Try the next bundle layout.
    }
  }
  return null;
}

function hasYtDlp() {
  return Boolean(getBinaryPath());
}

function runYtDlp(url, options = {}) {
  const binary = getBinaryPath();
  if (!binary) return Promise.reject(new Error('yt-dlp belum ikut terpasang dalam Netlify Function. Deploy ulang melalui GitHub agar build script mengunduh mesinnya.'));

  const args = [
    '--ignore-config',
    '--no-warnings',
    '--no-progress',
    '--no-call-home',
    '--no-cache-dir',
    '--socket-timeout', '9',
    '--retries', '1',
    '--extractor-retries', '1',
    '--js-runtimes', 'node',
    '--skip-download',
    '--dump-single-json'
  ];

  if (options.flatPlaylist) {
    args.push('--flat-playlist', '--playlist-end', String(options.playlistEnd || 18));
  } else {
    // Never let a playlist expand a single URL request into an unbounded job.
    args.push('--yes-playlist', '--playlist-end', String(options.playlistEnd || 18));
  }
  if (options.audio) args.push('-f', 'bestaudio/best');
  else args.push('-f', 'best/b');
  args.push('--', url);

  return new Promise((resolve, reject) => {
    let settled = false;
    let stdout = '';
    let stderr = '';
    const child = spawn(binary, args, {
      cwd: '/tmp',
      env: { ...process.env, HOME: '/tmp', XDG_CACHE_HOME: '/tmp' },
      stdio: ['ignore', 'pipe', 'pipe']
    });

    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    };

    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch (_) {}
      finish(new Error('yt-dlp melewati batas waktu ekstraksi. Coba tautan publik lain atau ulangi beberapa saat lagi.'));
    }, options.timeoutMs || 26000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
      if (stdout.length > MAX_STDOUT) {
        try { child.kill('SIGKILL'); } catch (_) {}
        finish(new Error('Respons metadata dari platform terlalu besar.'));
      }
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < MAX_STDERR) stderr += chunk.toString('utf8').slice(0, MAX_STDERR - stderr.length);
    });
    child.on('error', (error) => finish(new Error('Mesin yt-dlp tidak dapat dijalankan: ' + error.message)));
    child.on('close', (code) => {
      if (settled) return;
      const raw = stdout.trim();
      if (!raw) {
        const detail = stderr.trim().split('\n').filter(Boolean).slice(-2).join(' ');
        return finish(new Error(detail || 'Platform tidak mengembalikan data media.'));
      }
      try {
        const data = JSON.parse(raw);
        if (data && (data.entries || data.url || data.formats || data.requested_formats)) return finish(null, data);
        if (code !== 0) return finish(new Error(stderr.trim() || 'yt-dlp gagal membaca media ini.'));
        finish(new Error('Format data media tidak dikenali.'));
      } catch (_) {
        const detail = stderr.trim().split('\n').filter(Boolean).slice(-2).join(' ');
        finish(new Error(detail || 'yt-dlp tidak mengirim metadata JSON yang valid.'));
      }
    });
  });
}

function isHttpUrl(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch (_) {
    return false;
  }
}

function bestThumbnail(info) {
  if (!info) return null;
  const thumbs = Array.isArray(info.thumbnails) ? info.thumbnails : [];
  const selected = thumbs.filter((x) => x && isHttpUrl(x.url)).sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)))[0];
  return (selected && selected.url) || (isHttpUrl(info.thumbnail) ? info.thumbnail : null);
}

function sortFormats(formats) {
  return formats.slice().sort((a, b) => {
    const ah = Number(a.height || 0), bh = Number(b.height || 0);
    if (ah !== bh) return bh - ah;
    const at = Number(a.tbr || a.abr || a.bitrate || 0), bt = Number(b.tbr || b.abr || b.bitrate || 0);
    return bt - at;
  });
}

function formatsOf(info) {
  const requested = Array.isArray(info && info.requested_formats) ? info.requested_formats : [];
  const formats = Array.isArray(info && info.formats) ? info.formats : [];
  return requested.length ? requested.concat(formats) : formats;
}

function bestMediaUrl(info, kind = 'video') {
  const formats = formatsOf(info).filter((f) => f && isHttpUrl(f.url));
  if (kind === 'audio') {
    const audio = sortFormats(formats.filter((f) => f.acodec && f.acodec !== 'none' && (!f.vcodec || f.vcodec === 'none')))[0];
    if (audio) return audio.url;
  } else {
    const video = sortFormats(formats.filter((f) => f.vcodec && f.vcodec !== 'none' && f.ext && !IMAGE_EXT.has(String(f.ext).toLowerCase())));
    const combined = video.find((f) => f.acodec && f.acodec !== 'none');
    if (combined) return combined.url;
    if (video.length) return video[0].url;
  }
  if (isHttpUrl(info && info.url)) {
    const ext = String((info && info.ext) || '').toLowerCase();
    if (kind === 'audio' ? (info.acodec && info.acodec !== 'none') : (!IMAGE_EXT.has(ext) && info.vcodec !== 'none')) return info.url;
  }
  return null;
}

function nodeMedia(node) {
  if (!node) return null;
  const ext = String(node.ext || '').toLowerCase();
  const imageFormat = IMAGE_EXT.has(ext) || String(node.mime_type || '').startsWith('image/');
  const thumb = bestThumbnail(node);
  if (imageFormat) {
    const url = bestMediaUrl(node, 'video') || (isHttpUrl(node.url) ? node.url : null);
    return url ? { type: 'image', url, cover: thumb || url } : null;
  }
  const video = bestMediaUrl(node, 'video');
  if (video) return { type: 'video', url: video, cover: thumb };
  // Some Instagram photo extractors expose the original image as url without ext.
  if (isHttpUrl(node.url) && (!node.vcodec || node.vcodec === 'none') && (!node.acodec || node.acodec === 'none')) {
    return { type: 'image', url: node.url, cover: thumb || node.url };
  }
  return null;
}

function normalizeMedia(info, platform = 'instagram', audioOnly = false) {
  if (!info || typeof info !== 'object') throw new Error('Metadata media kosong.');
  const entries = Array.isArray(info.entries) ? info.entries.filter(Boolean) : [info];
  const title = String(info.title || info.description || '');
  const author = String(info.uploader || info.channel || info.creator || '');
  const handle = String(info.uploader_id || info.channel_id || info.extractor_key || '');
  const cover = bestThumbnail(info) || (entries[0] && bestThumbnail(entries[0])) || null;

  if (audioOnly) {
    const audio = bestMediaUrl(info, 'audio') || bestMediaUrl(entries[0] || {}, 'audio');
    if (!audio) throw new Error('Audio tidak tersedia dari tautan ini.');
    return { platform, title, cover, author, handle, music: audio };
  }

  const items = entries.map(nodeMedia).filter(Boolean);
  if (!items.length) {
    const fallback = bestMediaUrl(info, 'video');
    if (fallback) items.push({ type: 'video', url: fallback, cover });
  }
  if (!items.length) throw new Error('yt-dlp tidak menemukan URL foto/video langsung.');

  if (platform === 'tiktok' && items.every((item) => item.type === 'image')) {
    return { platform, title, cover: cover || items[0].url, author, handle, images: items.map((item) => item.url) };
  }

  if (platform === 'tiktok' && items.length === 1 && items[0].type === 'video') {
    const all = formatsOf(info).filter((f) => f && isHttpUrl(f.url) && f.vcodec && f.vcodec !== 'none');
    const watermark = all.find((f) => /watermark|with.?wm/i.test(String(f.format_note || '') + ' ' + String(f.format_id || '')));
    const nonWatermark = sortFormats(all.filter((f) => !/watermark|with.?wm/i.test(String(f.format_note || '') + ' ' + String(f.format_id || ''))));
    const best = nonWatermark[0] || all[0] || null;
    return {
      platform, title, cover, author, handle,
      video: { nowm: best ? best.url : items[0].url, hd: best ? best.url : items[0].url, wm: watermark ? watermark.url : null },
      music: bestMediaUrl(info, 'audio') || null
    };
  }
  return { platform, title, cover, author, handle, items };
}

function normalizeProfile(info, username) {
  const entries = Array.isArray(info && info.entries) ? info.entries.filter(Boolean) : [];
  const posts = entries.map((entry) => {
    const id = String(entry.id || '').trim();
    const postUrl = entry.webpage_url || entry.original_url || (id ? `https://www.tiktok.com/@${encodeURIComponent(username)}/video/${encodeURIComponent(id)}` : '');
    if (!isHttpUrl(postUrl) || !/(^|\.)tiktok\.com$/i.test(new URL(postUrl).hostname)) return null;
    return { cover: bestThumbnail(entry) || '', title: String(entry.title || entry.description || ''), url: postUrl };
  }).filter(Boolean);
  return {
    user: {
      handle: username,
      name: String(info.uploader || info.channel || username),
      avatar: bestThumbnail(info) || (entries[0] ? bestThumbnail(entries[0]) : ''),
      bio: String(info.description || ''),
      verified: false,
      priv: false,
      stats: { Video: Number(info.playlist_count || posts.length || 0) }
    },
    posts
  };
}

async function extractMedia(url, platform, audioOnly = false) {
  const info = await runYtDlp(url, { audio: audioOnly });
  return normalizeMedia(info, platform, audioOnly);
}

async function extractTikTokProfile(username) {
  const info = await runYtDlp(`https://www.tiktok.com/@${encodeURIComponent(username)}`, { flatPlaylist: true, playlistEnd: 18, timeoutMs: 26000 });
  return normalizeProfile(info, username);
}

module.exports = {
  getBinaryPath,
  hasYtDlp,
  runYtDlp,
  normalizeMedia,
  normalizeProfile,
  extractMedia,
  extractTikTokProfile
};
