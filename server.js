const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');

const PORT = Number(process.env.PORT) || 3000;
const INDEX_PATH = path.join(__dirname, 'index.html');
const X_HOSTS = new Set(['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com', 'mobile.twitter.com']);

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function getPostId(value) {
  let parsed;
  try {
    parsed = new URL(value.trim());
  } catch {
    throw new Error('Pegá un enlace válido de X.');
  }
  if (parsed.protocol !== 'https:' || !X_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new Error('El enlace debe pertenecer a x.com o twitter.com.');
  }
  const match = parsed.pathname.match(/\/status\/(\d+)/);
  if (!match) throw new Error('No encontramos el ID del post en ese enlace.');
  return match[1];
}

function findMp4Variants(value, found = []) {
  if (!value || typeof value !== 'object') return found;
  if (Array.isArray(value)) {
    for (const item of value) findMp4Variants(item, found);
    return found;
  }
  const url = typeof value.url === 'string' ? value.url : null;
  const type = value.content_type || value.contentType || '';
  if (url && (type === 'video/mp4' || /\.mp4(?:\?|$)/i.test(url))) {
    found.push({ url, bitrate: Number(value.bitrate || value.bit_rate || 0) });
  }
  for (const child of Object.values(value)) findMp4Variants(child, found);
  return found;
}

function parseResolution(videoUrl) {
  const match = videoUrl.match(/\/(\d{2,5})x(\d{2,5})\//);
  return match ? { width: Number(match[1]), height: Number(match[2]) } : { width: 0, height: 0 };
}

async function resolvePost(postUrl) {
  const id = getPostId(postUrl);
  const endpoint = `https://cdn.syndication.twimg.com/tweet-result?id=${id}&lang=es`;
  const response = await fetch(endpoint, { headers: { 'user-agent': 'Mozilla/5.0 XVideoDownloader/1.0' } });
  const data = response.ok ? await response.json() : {};
  const unique = new Map();
  for (const variant of findMp4Variants(data)) {
    const cleanUrl = variant.url.replace(/\\u0026/g, '&');
    const resolution = parseResolution(cleanUrl);
    const key = cleanUrl.split('?')[0];
    unique.set(key, { ...variant, ...resolution, url: cleanUrl });
  }
  const variants = [...unique.values()].sort(
    (a, b) => b.width * b.height - a.width * a.height || b.bitrate - a.bitrate,
  );
  if (!variants.length) return resolveViaSss(postUrl, id);
  return {
    id,
    author: data.user?.name || data.user?.screen_name || 'X',
    username: data.user?.screen_name ? `@${data.user.screen_name}` : '',
    text: data.text || 'Video de X',
    thumbnail: data.mediaDetails?.[0]?.media_url_https || data.photos?.[0]?.url || '',
    variants: variants.map((item, index) => ({
      token: Buffer.from(item.url).toString('base64url'),
      width: item.width,
      height: item.height,
      bitrate: item.bitrate,
      best: index === 0,
    })),
  };
}

function decodeEntities(value) {
  return value.replaceAll('&amp;', '&').replaceAll('&#x2F;', '/').replaceAll('&#039;', "'").replaceAll('&quot;', '"');
}

async function resolveViaSss(postUrl, id) {
  const home = await fetch('https://ssstwitter.com/es', {
    headers: { 'user-agent': 'Mozilla/5.0 XVideoDownloader/1.0' },
  });
  const homepage = await home.text();
  const cookies =
    typeof home.headers.getSetCookie === 'function'
      ? home.headers
          .getSetCookie()
          .map((value) => value.split(';')[0])
          .join('; ')
      : '';
  const tt = homepage.match(/include-vals="tt:'([^']+)'/)?.[1];
  const ts = homepage.match(/include-vals="tt:'[^']+',ts:(\d+)/)?.[1];
  if (!tt || !ts) throw new Error('El proveedor de video no está disponible en este momento.');
  const body = new URLSearchParams({ id: postUrl, locale: 'es', tt, ts, source: 'form' });
  const response = await fetch('https://ssstwitter.com/es', {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'hx-request': 'true',
      'hx-current-url': 'https://ssstwitter.com/es',
      origin: 'https://ssstwitter.com',
      referer: 'https://ssstwitter.com/es',
      ...(cookies ? { cookie: cookies } : {}),
      'user-agent': 'Mozilla/5.0 XVideoDownloader/1.0',
    },
    body,
  });
  const html = await response.text();
  const candidates = [];
  const anchorPattern = /<a\b([^>]*(?:download-btn|download_link)[^>]*)>([\s\S]*?)<\/a>/gi;
  for (const match of html.matchAll(anchorPattern)) {
    const attrs = match[1];
    const rawUrl = attrs.match(/data-directurl="([^"]+)"/)?.[1] || attrs.match(/href="(https:[^"]+)"/)?.[1];
    const resolution = match[2].replace(/<[^>]+>/g, ' ').match(/(\d{2,5})\s*x\s*(\d{2,5})/i);
    if (!rawUrl || !resolution) continue;
    candidates.push({
      url: decodeEntities(rawUrl),
      width: Number(resolution[1]),
      height: Number(resolution[2]),
      bitrate: 0,
    });
  }
  candidates.sort((a, b) => b.width * b.height - a.width * a.height);
  if (!candidates.length) throw new Error('Este post no contiene un video público descargable.');
  return {
    id,
    author: 'Video de X',
    username: '',
    text: 'Elegí una calidad para iniciar la descarga.',
    thumbnail: '',
    variants: candidates.map((item, index) => ({
      token: Buffer.from(item.url).toString('base64url'),
      width: item.width,
      height: item.height,
      bitrate: 0,
      best: index === 0,
    })),
  };
}

function decodeVideoToken(token) {
  let value;
  try {
    value = Buffer.from(token, 'base64url').toString('utf8');
  } catch {
    throw new Error('Enlace de descarga inválido.');
  }
  const url = new URL(value);
  const allowed =
    url.hostname.endsWith('.twimg.com') || url.hostname === 'ssscdn.io' || url.hostname.endsWith('.ssscdn.io');
  if (url.protocol !== 'https:' || !allowed) throw new Error('Origen de video no permitido.');
  return url;
}

async function streamVideo(req, res, url, download) {
  const source = decodeVideoToken(url.searchParams.get('token') || '');
  const upstream = await fetch(source, { headers: req.headers.range ? { range: req.headers.range } : {} });
  if (!upstream.ok && upstream.status !== 206) throw new Error('No se pudo iniciar la descarga desde X.');
  const headers = {
    'content-type': upstream.headers.get('content-type') || 'video/mp4',
    'content-disposition': `${download ? 'attachment' : 'inline'}; filename="x-video.mp4"`,
    'accept-ranges': upstream.headers.get('accept-ranges') || 'bytes',
    'cache-control': 'private, max-age=300',
  };
  for (const name of ['content-length', 'content-range']) {
    const value = upstream.headers.get(name);
    if (value) headers[name] = value;
  }
  res.writeHead(upstream.status, headers);
  Readable.fromWeb(upstream.body).pipe(res);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'GET' && url.pathname === '/') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      return fs.createReadStream(INDEX_PATH).pipe(res);
    }
    if (req.method === 'POST' && url.pathname === '/api/info') {
      let raw = '';
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 10_000) throw new Error('Solicitud demasiado grande.');
      }
      const payload = JSON.parse(raw || '{}');
      return sendJson(res, 200, await resolvePost(payload.url || ''));
    }
    if (req.method === 'GET' && url.pathname === '/api/download') return await streamVideo(req, res, url, true);
    if (req.method === 'GET' && url.pathname === '/api/preview') return await streamVideo(req, res, url, false);
    sendJson(res, 404, { error: 'Ruta no encontrada.' });
  } catch (error) {
    if (!res.headersSent) sendJson(res, 400, { error: error.message || 'Ocurrió un error inesperado.' });
    else res.destroy(error);
  }
});

server.listen(PORT, () => console.log(`MVP disponible en http://localhost:${PORT}`));
