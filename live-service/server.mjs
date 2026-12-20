import { createServer } from 'node:http';
import { URL } from 'node:url';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';

const PORT = Number(process.env.PORT || 8787);
const MAX_STREAMS = Math.max(1, Number(process.env.MAX_ACTIVE_STREAMS || 4));
const MAX_TOTAL_CLIENTS = Math.max(1, Number(process.env.MAX_TOTAL_CLIENTS || 80));
const MAX_CLIENTS_PER_STREAM = Math.max(1, Number(process.env.MAX_CLIENTS_PER_STREAM || 30));
const IDLE_MS = Math.max(5000, Number(process.env.IDLE_DISCONNECT_MS || 20000));
const allowedOrigins = (process.env.LIVE_ALLOWED_ORIGINS || '*')
  .split(',').map((value) => value.trim()).filter(Boolean);

const streams = new Map();
let totalClients = 0;

function text(value, max = 300) {
  if (value === undefined || value === null) return '';
  return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max);
}

function normalizeUsername(input) {
  let value = text(input, 300).trim();
  const urlMatch = value.match(/tiktok\.com\/@?([^/?#]+)/i);
  if (urlMatch) value = urlMatch[1];
  value = value.replace(/^@/, '').trim();
  if (!/^[A-Za-z0-9._]{2,24}$/.test(value)) {
    throw new Error('Username TikTok tidak valid. Masukkan @username yang benar.');
  }
  return value;
}

function corsHeaders(req, res) {
  const origin = req.headers.origin || '';
  const wildcard = allowedOrigins.includes('*');
  if (!wildcard && origin && !allowedOrigins.includes(origin)) return false;
  res.setHeader('Access-Control-Allow-Origin', wildcard ? '*' : (origin || allowedOrigins[0] || '*'));
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  return true;
}

function send(client, eventName, payload) {
  if (client.closed || client.res.destroyed) return;
  try {
    client.res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
  } catch {
    // A disconnected browser is removed by the response close handler.
  }
}

function broadcast(stream, eventName, payload) {
  for (const client of stream.clients) send(client, eventName, payload);
}

function userSummary(user = {}) {
  const avatarList = user.avatarThumb?.urlList || user.avatarMedium?.urlList || user.avatarLarger?.urlList || [];
  return {
    username: text(user.displayId || user.uniqueId || user.nickname || 'pengguna', 64),
    nickname: text(user.nickname || user.displayId || 'Pengguna TikTok', 80),
    userId: text(user.id || user.userId || '', 80),
    avatar: typeof avatarList[0] === 'string' && avatarList[0].startsWith('https://') ? avatarList[0] : ''
  };
}

function scheduleIdleDisconnect(stream) {
  clearTimeout(stream.idleTimer);
  if (stream.clients.size) return;
  stream.idleTimer = setTimeout(async () => {
    if (stream.clients.size) return;
    if (streams.get(stream.username) === stream) streams.delete(stream.username);
    try { await stream.connection.disconnect(); } catch { /* already disconnected */ }
  }, IDLE_MS);
  stream.idleTimer.unref?.();
}

function createStream(username) {
  if (streams.size >= MAX_STREAMS) {
    throw new Error(`Server sedang menangani batas ${MAX_STREAMS} LIVE. Putuskan sesi lain lalu coba lagi.`);
  }

  const connection = new TikTokLiveConnection(username, {
    processInitialData: true,
    fetchRoomInfoOnConnect: true,
    enableExtendedGiftInfo: true,
    apiKey: process.env.SIGN_API_KEY || undefined
  });
  const stream = {
    username,
    connection,
    clients: new Set(),
    state: 'connecting',
    roomId: '',
    idleTimer: null
  };
  streams.set(username, stream);

  connection.on(WebcastEvent.GIFT, (event = {}) => {
    broadcast(stream, 'gift', {
      user: userSummary(event.user),
      giftName: text(event.giftDetails?.giftName || event.giftName || `Gift ${event.giftId || ''}`, 80),
      count: Number(event.repeatCount || event.comboCount || 1) || 1
    });
  });

  connection.on(WebcastEvent.LIKE, (event = {}) => {
    broadcast(stream, 'like', {
      user: userSummary(event.user),
      count: Number(event.likeCount || event.count || 1) || 1,
      total: text(event.total || '', 32)
    });
  });

  connection.on(WebcastEvent.FOLLOW, (event = {}) => {
    broadcast(stream, 'follow', { user: userSummary(event.user) });
  });

  connection.on(WebcastEvent.SHARE, (event = {}) => {
    broadcast(stream, 'share', { user: userSummary(event.user) });
  });

  connection.on(WebcastEvent.MEMBER, (event = {}) => {
    broadcast(stream, 'member', { user: userSummary(event.user) });
  });

  connection.on(WebcastEvent.ROOM_USER, (event = {}) => {
    const info = event.roomUser || event;
    const count = info.viewerCount ?? info.total ?? info.userCount ?? info.totalUser;
    if (count !== undefined && count !== null) {
      broadcast(stream, 'viewers', { count: text(count, 32) });
    }
  });

  connection.on(WebcastEvent.STREAM_END, () => {
    stream.state = 'ended';
    broadcast(stream, 'status', { state: 'ended', username });
    scheduleIdleDisconnect(stream);
  });

  connection.on(ControlEvent.ERROR, ({ info, exception } = {}) => {
    const message = text(info || exception?.message || 'Koneksi TikTok LIVE mengalami kesalahan.', 240);
    broadcast(stream, 'live-error', { message });
  });

  connection.on(ControlEvent.DISCONNECTED, ({ code, reason } = {}) => {
    stream.state = 'disconnected';
    broadcast(stream, 'status', {
      state: 'disconnected',
      message: text(reason || `Koneksi terputus${code ? ` (${code})` : ''}.`, 160)
    });
    scheduleIdleDisconnect(stream);
  });

  connection.connect().then((state) => {
    stream.state = 'connected';
    stream.roomId = text(state?.roomId || '', 80);
    broadcast(stream, 'status', {
      state: 'connected',
      username,
      roomId: stream.roomId,
      profileUrl: `https://www.tiktok.com/@${encodeURIComponent(username)}`
    });
  }).catch((error) => {
    stream.state = 'failed';
    const message = text(error?.message || 'Tidak bisa tersambung. Pastikan akun sedang LIVE dan publik.', 240);
    broadcast(stream, 'live-error', { message });
    broadcast(stream, 'status', { state: 'failed', message });
    scheduleIdleDisconnect(stream);
  });

  return stream;
}

function getStream(username) {
  const current = streams.get(username);
  if (current && !['failed', 'ended', 'disconnected'].includes(current.state)) return current;
  if (current) {
    streams.delete(username);
    try { void current.connection.disconnect(); } catch { /* ignore */ }
  }
  return createStream(username);
}

const heartbeat = setInterval(() => {
  for (const stream of streams.values()) {
    for (const client of stream.clients) {
      if (!client.closed && !client.res.destroyed) client.res.write(': keep-alive\n\n');
    }
  }
}, 15000);
heartbeat.unref?.();

const server = createServer((req, res) => {
  const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  if (!corsHeaders(req, res)) {
    res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Origin tidak diizinkan.' }));
    return;
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && requestUrl.pathname === '/health') {
    res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ ok: true, service: 'roti-manis-live', activeStreams: streams.size, connectedClients: totalClients }));
    return;
  }

  if (req.method !== 'GET' || requestUrl.pathname !== '/events') {
    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Endpoint tidak ditemukan.' }));
    return;
  }

  let username;
  try {
    username = normalizeUsername(requestUrl.searchParams.get('username') || '');
  } catch (error) {
    res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: error.message }));
    return;
  }

  if (totalClients >= MAX_TOTAL_CLIENTS) {
    res.writeHead(429, { 'content-type': 'application/json; charset=utf-8', 'retry-after': '15' });
    res.end(JSON.stringify({ error: 'Server sedang penuh. Coba lagi sebentar.' }));
    return;
  }

  let stream;
  try {
    stream = getStream(username);
  } catch (error) {
    res.writeHead(429, { 'content-type': 'application/json; charset=utf-8', 'retry-after': '15' });
    res.end(JSON.stringify({ error: error.message }));
    return;
  }

  if (stream.clients.size >= MAX_CLIENTS_PER_STREAM) {
    res.writeHead(429, { 'content-type': 'application/json; charset=utf-8', 'retry-after': '15' });
    res.end(JSON.stringify({ error: 'Batas koneksi pemantau aktivitas LIVE ini sudah penuh.' }));
    return;
  }

  clearTimeout(stream.idleTimer);
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    'connection': 'keep-alive',
    'x-accel-buffering': 'no'
  });
  res.flushHeaders?.();
  res.write('retry: 5000\n\n');

  const client = { res, closed: false };
  stream.clients.add(client);
  totalClients += 1;
  send(client, 'status', { state: stream.state, username, roomId: stream.roomId });

  res.on('close', () => {
    if (client.closed) return;
    client.closed = true;
    stream.clients.delete(client);
    totalClients = Math.max(0, totalClients - 1);
    scheduleIdleDisconnect(stream);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Roti Manis LIVE service listening on :${PORT}`);
});

async function shutdown() {
  clearInterval(heartbeat);
  server.close();
  await Promise.all([...streams.values()].map(async (stream) => {
    try { await stream.connection.disconnect(); } catch { /* ignore */ }
  }));
  process.exit(0);
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
