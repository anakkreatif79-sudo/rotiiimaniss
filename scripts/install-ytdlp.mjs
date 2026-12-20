import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, chmodSync, unlinkSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

// Pinned official yt-dlp standalone Linux x86_64 release and verified SHA-256.
const VERSION = '2026.12.12';
const ASSET = 'yt-dlp_linux';
const SHA256 = '57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a';
const URL = `https://github.com/yt-dlp/yt-dlp/releases/download/${VERSION}/${ASSET}`;
const TARGET = resolve('netlify/functions/vendor/yt-dlp_linux');
const TEMP = `${TARGET}.download`;

if (process.platform !== 'linux' || process.arch !== 'x64') {
  throw new Error(`Build Roti Manis membutuhkan Linux x64 untuk yt-dlp. Arsitektur terdeteksi: ${process.platform}/${process.arch}`);
}

mkdirSync(dirname(TARGET), { recursive: true });
if (existsSync(TARGET)) unlinkSync(TARGET);
if (existsSync(TEMP)) unlinkSync(TEMP);

console.log(`[Roti Manis] Mengunduh yt-dlp ${VERSION} dari GitHub resmi...`);
const response = await fetch(URL, { redirect: 'follow', headers: { 'user-agent': 'roti-manis-netlify-build' } });
if (!response.ok || !response.body) {
  throw new Error(`Gagal mengunduh yt-dlp dari GitHub (HTTP ${response.status}).`);
}
const file = createWriteStream(TEMP, { mode: 0o755 });
await pipeline(Readable.fromWeb(response.body), file);

const bytes = await (await import('node:fs/promises')).readFile(TEMP);
const actual = createHash('sha256').update(bytes).digest('hex');
if (actual !== SHA256) {
  unlinkSync(TEMP);
  throw new Error(`Checksum yt-dlp tidak cocok. Build dihentikan demi keamanan. SHA-256: ${actual}`);
}
if (bytes.subarray(0, 4).toString('hex') !== '7f454c46') {
  unlinkSync(TEMP);
  throw new Error('File yt-dlp bukan executable Linux yang valid.');
}

chmodSync(TEMP, 0o755);
const result = spawnSync(TEMP, ['--version'], { encoding: 'utf8', timeout: 10000 });
if (result.status !== 0 || !String(result.stdout || '').trim().startsWith(VERSION)) {
  unlinkSync(TEMP);
  throw new Error(`Uji versi yt-dlp gagal: ${(result.stderr || result.stdout || 'unknown error').trim()}`);
}

// Atomic replace after checksum and self-test have passed.
const { renameSync } = await import('node:fs');
renameSync(TEMP, TARGET);
console.log(`[Roti Manis] yt-dlp ${VERSION} siap. SHA-256 terverifikasi.`);
