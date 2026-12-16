import express from 'express';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import {
  sources,
  buildSourceEmbedUrl,
  isSafeHttpUrl,
} from '../lib/sourcesData.mjs';

const PROBE_TIMEOUT_MS = 4500;
const MAX_BODY_BYTES = 180 * 1024;
const STREAM_TOKEN_TTL_MS = 3 * 60 * 60 * 1000;

const STREAM_HMAC_KEY = (() => {
  const configured = process.env.STREAM_SECRET?.trim();
  if (configured) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return crypto.randomBytes(32);
})();

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const PRIVATE_HOST_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|\[?::1\]?|\[?fe80:|\[?fc00:|\[?fd00:|.*\.local$|.*\.internal$)/i;

const UNAVAILABLE_TEXT_PATTERNS = [
  /404\s*(?:page\s*)?not\s*found/i,
  /404\s*error\s*-\s*zackvn/i,
  /this\s+video\s+(?:is\s+)?(?:unavailable|not\s+found|has\s+been\s+removed)/i,
  /(?:media|movie|episode|file)\s+(?:not\s+found|unavailable|does\s+not\s+exist)/i,
  /sorry,\s*(?:the\s*)?(?:requested\s*)?(?:video|movie|file|page)\s*(?:was\s*)?not\s+found/i,
  /no\s+sources?\s+(?:available|found)/i,
  /coming\s+soon/i,
  /domain\s+(?:is\s+)?for\s+sale/i,
  /account\s+suspended/i,
  /attention\s+required!\s*\|\s*cloudflare/i,
];

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const PNG_IEND_WITH_CRC = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);

function isUnsafeTargetUrl(rawUrl) {
  if (!isSafeHttpUrl(rawUrl)) return true;
  try {
    const parsed = new URL(rawUrl);
    if (PRIVATE_HOST_REGEX.test(parsed.hostname)) return true;
    const cleanHost = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (
      cleanHost === '::' ||
      cleanHost.startsWith('::ffff:127.') ||
      cleanHost.startsWith('::ffff:10.') ||
      cleanHost.startsWith('::ffff:192.168.')
    ) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

function createStreamToken(targetUrl, refererUrl, originUrl) {
  const payload = {
    u: targetUrl,
    r: refererUrl,
    ...(originUrl ? { o: originUrl } : {}),
    exp: Date.now() + STREAM_TOKEN_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', STREAM_HMAC_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyStreamToken(token) {
  if (!token || typeof token !== 'string' || token.length > 4096) return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;
  const encoded = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac('sha256', STREAM_HMAC_KEY)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    );
    if (
      !decoded ||
      typeof decoded.u !== 'string' ||
      typeof decoded.r !== 'string' ||
      (decoded.o !== undefined && (typeof decoded.o !== 'string' || isUnsafeTargetUrl(decoded.o))) ||
      typeof decoded.exp !== 'number' ||
      Date.now() > decoded.exp ||
      isUnsafeTargetUrl(decoded.u)
    ) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

async function fetchSafeExternal(rawUrl, init, maxRedirects = 4) {
  let currentUrl = rawUrl;
  for (let i = 0; i <= maxRedirects; i++) {
    if (isUnsafeTargetUrl(currentUrl)) {
      throw new Error('Blocked unsafe target URL');
    }
    const res = await fetch(currentUrl, {
      ...init,
      redirect: 'manual',
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return res;
      currentUrl = new URL(location, currentUrl).toString();
      continue;
    }
    Object.defineProperty(res, 'resolvedFinalUrl', {
      value: currentUrl,
      enumerable: false,
    });
    return res;
  }
  throw new Error('Too many redirects');
}

function getFinalUrl(res, fallback) {
  const custom = res.resolvedFinalUrl;
  return custom || res.url || fallback;
}

function isEmbeddingBlocked(headers) {
  const xfo = (headers.get('x-frame-options') || '').toLowerCase();
  if (xfo.includes('deny') || xfo.includes('sameorigin')) {
    return true;
  }
  const csp = (headers.get('content-security-policy') || '').toLowerCase();
  const frameAncestorsMatch = csp.match(/frame-ancestors\s+([^;]+)/);
  if (frameAncestorsMatch) {
    const directive = frameAncestorsMatch[1].trim();
    if (directive === "'none'" || directive === "'self'") {
      return true;
    }
    if (!directive.includes('*') && !directive.includes('http')) {
      return true;
    }
  }
  return false;
}

const STREAM_URL_REGEX =
  /https?:\/\/[^\s"'<>\\`]+?\.(?:m3u8|mp4)(?:\?[^\s"'<>\\`]*)?/gi;

const IGNORED_STREAM_SUBSTRINGS = [
  'trailer',
  'preview',
  'sample',
  'teaser',
  'promo',
  'ads.',
  'doubleclick',
  'googlesyndication',
  'jwplayer.com',
];

function extractDirectStreamUrl(html, baseUrl) {
  const candidates = [];
  let match;

  const normalized = html.replace(/\\\//g, '/');
  STREAM_URL_REGEX.lastIndex = 0;

  while ((match = STREAM_URL_REGEX.exec(normalized)) !== null) {
    const candidate = match[0].replace(/\\u0026/g, '&');
    if (isUnsafeTargetUrl(candidate)) continue;
    try {
      const parsed = new URL(candidate, baseUrl);
      const lower = candidate.toLowerCase();
      if (IGNORED_STREAM_SUBSTRINGS.some((bad) => lower.includes(bad))) continue;
      candidates.push(parsed.toString());
    } catch {
      // Ignore malformed candidate
    }
    if (candidates.length >= 10) break;
  }

  const hls = candidates.find((u) => u.toLowerCase().includes('.m3u8'));
  return hls || candidates[0];
}

function extractAssignedJsonObject(html, marker) {
  const idx = html.indexOf(marker);
  if (idx < 0) return null;
  const start = html.indexOf('{', idx + marker.length);
  if (start < 0) return null;

  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (ch === '\\' && inString) {
      escapeNext = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (!inString) {
      if (ch === '{') depth += 1;
      else if (ch === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(html.slice(start, i + 1));
          } catch {
            return null;
          }
        }
      }
    }
  }
  return null;
}

const HARDSUB_LABEL_REGEX =
  /(?:^|[^a-z0-9])(hardsub(?:bed)?|subbed|engsub|english\s+sub|korsub|chisub|hcsub|hc|vnh\d*|pep\d*|sub)(?:[^a-z0-9]|$)/i;
const HARDSUB_HOST_REGEX = /(^|\.)goodstream\./i;
const HARDSUB_PATH_REGEX =
  /(?:^|[^a-z0-9])(hardsub(?:bed)?|subbed|engsub|korsub|chisub|hcsub)(?:[^a-z0-9]|$)/i;

function isHardsubLabel(label) {
  if (typeof label !== 'string' || !label) return false;
  return HARDSUB_LABEL_REGEX.test(label);
}

function isHardsubStreamUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    if (HARDSUB_HOST_REGEX.test(parsed.hostname)) return true;
    return HARDSUB_PATH_REGEX.test(parsed.pathname);
  } catch {
    return false;
  }
}

function scoreBuzzServer(srv) {
  const name = (srv.name || '').toLowerCase();
  const lang = (srv.lang || '').toLowerCase();
  if (name.includes('vny') || name.includes('vnr')) return 99;
  if (name.includes('mp4') || name.includes('mkv')) return 50;
  if (isHardsubLabel(name)) return 10;
  if (lang.includes('english') || name.includes('english')) return 1;
  if (!lang && !/(hindi|tamil|telugu|dub|spanish|french)/i.test(name)) return 2;
  return 20;
}

async function readLimitedBytes(response, limitBytes = 512) {
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (total < limitBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(Buffer.from(value));
        total += value.byteLength;
      }
    }
  } catch {
    // Ignore abort/truncation
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel errors
    }
  }

  const combined = Buffer.concat(chunks);
  return combined.length > limitBytes ? combined.subarray(0, limitBytes) : combined;
}

async function readLimitedText(response, limitBytes = MAX_BODY_BYTES) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let totalBytes = 0;
  let result = '';

  try {
    while (totalBytes < limitBytes) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        result += decoder.decode(value, { stream: true });
      }
    }
  } catch {
    // Ignore stream read errors on abort/truncation
  } finally {
    try {
      await reader.cancel();
    } catch {
      // Ignore cancel errors
    }
  }

  return result;
}

async function verifyAndWrapHlsPlaylist(
  playlistUrl,
  refererUrl,
  originUrl,
  signal
) {
  if (isUnsafeTargetUrl(playlistUrl)) return undefined;
  const headers = {
    'User-Agent': BROWSER_UA,
    Accept: '*/*',
    Referer: refererUrl,
  };
  if (originUrl) {
    headers.Origin = originUrl;
  }

  const checkRes = await fetchSafeExternal(playlistUrl, {
    method: 'GET',
    signal,
    headers,
  });
  if (checkRes.status >= 400) return undefined;

  const finalMasterUrl = getFinalUrl(checkRes, playlistUrl);
  const manifestHead = await readLimitedText(checkRes, 12 * 1024);
  if (!manifestHead.includes('#EXTM3U')) return undefined;

  const firstEntry = manifestHead
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0 && !l.startsWith('#'));
  if (!firstEntry) return undefined;

  let mediaPlaylistUrl = finalMasterUrl;
  let mediaPlaylistText = manifestHead;

  if (manifestHead.includes('#EXT-X-STREAM-INF')) {
    const subUrl = new URL(firstEntry, finalMasterUrl).toString();
    if (isUnsafeTargetUrl(subUrl)) return undefined;
    const subRes = await fetchSafeExternal(subUrl, {
      method: 'GET',
      signal,
      headers,
    });
    if (subRes.status >= 400) return undefined;
    mediaPlaylistUrl = getFinalUrl(subRes, subUrl);
    mediaPlaylistText = await readLimitedText(subRes, 12 * 1024);
    if (!mediaPlaylistText.includes('#EXTM3U')) return undefined;
  }

  const mapMatch = mediaPlaylistText.match(/#EXT-X-MAP:URI="([^"]+)"/);
  const firstSegEntry =
    mapMatch?.[1] ||
    mediaPlaylistText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0 && !l.startsWith('#'));

  if (!firstSegEntry) return undefined;

  const firstSegUrl = new URL(firstSegEntry, mediaPlaylistUrl).toString();
  if (isUnsafeTargetUrl(firstSegUrl)) return undefined;

  const segRes = await fetchSafeExternal(firstSegUrl, {
    method: 'GET',
    signal,
    headers: {
      ...headers,
      Range: 'bytes=0-511',
    },
  });
  if (segRes.status >= 400) return undefined;

  const sample = await readLimitedBytes(segRes, 512);
  if (sample.length <= 100) return undefined;

  if (sample.subarray(0, 8).equals(PNG_MAGIC)) {
    const iendIdx = sample.indexOf(PNG_IEND_WITH_CRC);
    if (iendIdx < 0) return undefined;
    const payloadOffset = iendIdx + PNG_IEND_WITH_CRC.length;
    if (payloadOffset >= sample.length || sample[payloadOffset] !== 0x47) {
      return undefined;
    }
  }

  const signedToken = createStreamToken(
    finalMasterUrl,
    refererUrl,
    originUrl
  );
  const hardsub =
    isHardsubStreamUrl(playlistUrl) ||
    isHardsubStreamUrl(finalMasterUrl) ||
    isHardsubStreamUrl(mediaPlaylistUrl) ||
    isHardsubStreamUrl(firstSegUrl);
  return {
    url: `/api/stream/hls?token=${encodeURIComponent(signedToken)}&.m3u8`,
    hardsub,
  };
}

async function extractBuzzDirectStream(
  host,
  type,
  tmdbId,
  season,
  episode,
  signal,
  startCandidateIndex = 0
) {
  const embedPath =
    type === 'movie'
      ? `/embed/movie/${tmdbId}`
      : `/embed/tv/${tmdbId}/${season}/${episode}`;
  const targetEmbedUrl = `${host}${embedPath}`;
  const apiBase = host.includes('vidsrc.buzz')
    ? `${host}/pl/api.php`
    : `${host}/api.php`;

  const htmlRes = await fetchSafeExternal(targetEmbedUrl, {
    method: 'GET',
    signal,
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: 'https://www.2embed.skin/',
    },
  });

  if (htmlRes.status >= 400) return undefined;
  const html = await htmlRes.text();
  const qObj = extractAssignedJsonObject(html, 'var Q =');
  if (!qObj) return undefined;

  const expectedBuzzType = type === 'movie' ? 'movie' : 'tv';
  if (typeof qObj.type === 'string' && qObj.type.toLowerCase() !== expectedBuzzType) {
    return undefined;
  }
  if (type === 'show') {
    const returnedSeason =
      qObj.s !== undefined ? Number(qObj.s) : qObj.season !== undefined ? Number(qObj.season) : null;
    const returnedEpisode =
      qObj.e !== undefined ? Number(qObj.e) : qObj.episode !== undefined ? Number(qObj.episode) : null;
    if (
      (returnedSeason !== null && Number.isFinite(returnedSeason) && returnedSeason !== season) ||
      (returnedEpisode !== null && Number.isFinite(returnedEpisode) && returnedEpisode !== episode)
    ) {
      return undefined;
    }
  }

  const ssr = qObj.ssr;
  const tokenT = typeof qObj.t === 'string' ? qObj.t : '';
  if (!tokenT || ssr?.status !== 'ok' || !Array.isArray(ssr.servers) || ssr.servers.length === 0) {
    return undefined;
  }

  const ranked = [...ssr.servers]
    .filter((s) => typeof s.ref === 'string' && s.ref.length > 0)
    .sort((a, b) => scoreBuzzServer(a) - scoreBuzzServer(b))
    .filter((s) => scoreBuzzServer(s) < 50);

  const clean = ranked.filter((s) => !isHardsubLabel(s.name));
  const hardsub = ranked.filter((s) => isHardsubLabel(s.name));
  const rotatedClean =
    startCandidateIndex > 0 && clean.length > startCandidateIndex
      ? [...clean.slice(startCandidateIndex), ...clean.slice(0, startCandidateIndex)]
      : clean;
  const candidates = [...rotatedClean, ...hardsub].slice(0, 5);
  let firstHardsub;

  for (const srv of candidates) {
    if (signal.aborted) break;
    const labelHardsub = isHardsubLabel(srv.name);
    if (labelHardsub && firstHardsub) break;
    try {
      const playApiUrl = `${apiBase}?a=play&ref=${encodeURIComponent(srv.ref)}&t=${encodeURIComponent(tokenT)}`;
      const playRes = await fetchSafeExternal(playApiUrl, {
        method: 'GET',
        signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: '*/*',
          Referer: targetEmbedUrl,
          'Sec-Fetch-Dest': 'empty',
          'Sec-Fetch-Mode': 'cors',
          'Sec-Fetch-Site': 'same-origin',
        },
      });
      if (playRes.status >= 400) continue;

      const playData = await playRes.json().catch(() => null);
      if (!playData?.url) continue;

      const resolvedStream = new URL(playData.url, host).toString();
      if (
        playData.type === 'hls' ||
        resolvedStream.includes('.m3u8') ||
        resolvedStream.includes('/_stream')
      ) {
        const wrapped = await verifyAndWrapHlsPlaylist(
          resolvedStream,
          targetEmbedUrl,
          undefined,
          signal
        );
        if (wrapped) {
          const isHardsub =
            labelHardsub ||
            isHardsubStreamUrl(resolvedStream) ||
            wrapped.hardsub;
          if (!isHardsub) {
            return { url: wrapped.url, hardsub: false };
          }
          if (!firstHardsub) {
            firstHardsub = { url: wrapped.url, hardsub: true };
          }
        }
      }
    } catch {
      // Try next server candidate
    }
  }

  return firstHardsub;
}

const VERIFIED_PAIRED_SHOW_IDS = new Set(['387']);
const SEASON_ALIGNMENT_CACHE_TTL_MS = 60 * 60 * 1000;
const SEASON_ALIGNMENT_CACHE_MAX = 200;
const seasonAlignmentCache = new Map();

function getCachedSeasonAlignment(cacheKey) {
  const entry = seasonAlignmentCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    seasonAlignmentCache.delete(cacheKey);
    return null;
  }
  return entry.mode;
}

function setCachedSeasonAlignment(cacheKey, mode) {
  if (seasonAlignmentCache.size >= SEASON_ALIGNMENT_CACHE_MAX) {
    const oldestKey = seasonAlignmentCache.keys().next().value;
    if (oldestKey !== undefined) {
      seasonAlignmentCache.delete(oldestKey);
    }
  }
  seasonAlignmentCache.set(cacheKey, {
    mode,
    expiresAt: Date.now() + SEASON_ALIGNMENT_CACHE_TTL_MS,
  });
}

async function probeBuzzEpisodeExists(tmdbId, season, episode, signal) {
  for (const host of ['https://videm.buzz', 'https://vidsrc.buzz']) {
    if (signal.aborted) return null;
    try {
      const targetUrl = `${host}/embed/tv/${tmdbId}/${season}/${episode}`;
      const res = await fetchSafeExternal(targetUrl, {
        method: 'GET',
        signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          Referer: 'https://www.2embed.skin/',
        },
      });
      if (res.status >= 400) continue;
      const html = await res.text();
      const qObj = extractAssignedJsonObject(html, 'var Q =');
      if (!qObj) continue;
      const returnedSeason =
        qObj.s !== undefined ? Number(qObj.s) : qObj.season !== undefined ? Number(qObj.season) : null;
      const returnedEpisode =
        qObj.e !== undefined ? Number(qObj.e) : qObj.episode !== undefined ? Number(qObj.episode) : null;
      if (
        (returnedSeason !== null && Number.isFinite(returnedSeason) && returnedSeason !== season) ||
        (returnedEpisode !== null && Number.isFinite(returnedEpisode) && returnedEpisode !== episode)
      ) {
        return false;
      }
      const ssr = qObj.ssr;
      return Boolean(ssr?.status === 'ok' && Array.isArray(ssr.servers) && ssr.servers.length > 0);
    } catch {
      // Try next host
    }
  }
  return null;
}

const MOVIESAPI_PLAYER_KEY =
  '3a67e8866ae1d2bb9e81fe7f73315a56eb3bdf5e3e755c7554c8be6910aa6b13';
const VIDPRIME_PLAYER_KEY =
  'f3b72e73c80c9a996574379798703796a1936efa3516a7105cb0e43048b46b5a';
const VIDROCK_AES_KEY = Buffer.from(
  '7f3e9c2a8b5d1f4e6a9c3b7d2e5f8a1c4b6d9e2f5a8c1b4d7e9f2a5c8b1d4e7f',
  'hex'
);

async function extractMoviesApiDirectStream(
  type,
  tmdbId,
  season,
  episode,
  signal
) {
  const apiUrl =
    type === 'movie'
      ? `https://moviesapi.to/api/vidora/v1/movie/${tmdbId}`
      : `https://moviesapi.to/api/vidora/v1/tv/${tmdbId}/${season}/${episode}`;

  const res = await fetchSafeExternal(apiUrl, {
    method: 'GET',
    signal,
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'application/json',
      'x-player-key': MOVIESAPI_PLAYER_KEY,
      Referer: 'https://moviesapi.to/',
      Origin: 'https://moviesapi.to',
    },
  });

  if (res.status >= 400) return undefined;
  const data = await res.json().catch(() => null);

  if (!data?.result || !Array.isArray(data.sources)) return undefined;

  const orderedSources = [...data.sources]
    .sort((a, b) => {
      const labelA = `${a?.label || ''} ${a?.name || ''} ${a?.language || ''} ${a?.title || ''}`;
      const labelB = `${b?.label || ''} ${b?.name || ''} ${b?.language || ''} ${b?.title || ''}`;
      const hardA = isHardsubLabel(labelA) || isHardsubStreamUrl(a?.url) ? 1 : 0;
      const hardB = isHardsubLabel(labelB) || isHardsubStreamUrl(b?.url) ? 1 : 0;
      return hardA - hardB;
    })
    .slice(0, 4);

  let firstHardsub;
  for (const item of orderedSources) {
    if (signal.aborted) break;
    if (!item?.url) continue;
    const itemLabel = `${item?.label || ''} ${item?.name || ''} ${item?.language || ''} ${item?.title || ''}`;
    const hintHardsub = isHardsubLabel(itemLabel) || isHardsubStreamUrl(item.url);
    if (hintHardsub && firstHardsub) break;
    try {
      const wrapped = await verifyAndWrapHlsPlaylist(
        item.url,
        'https://moviesapi.to/',
        'https://moviesapi.to',
        signal
      );
      if (wrapped) {
        const isHardsub = hintHardsub || wrapped.hardsub;
        if (!isHardsub) {
          return { url: wrapped.url, hardsub: false };
        }
        if (!firstHardsub) {
          firstHardsub = { url: wrapped.url, hardsub: true };
        }
      }
    } catch {
      // Try next source
    }
  }

  return firstHardsub;
}

async function extractVidPrimeDirectStream(
  type,
  tmdbId,
  season,
  episode,
  signal
) {
  const basePath =
    type === 'movie'
      ? `https://vidprime.top/api/vidora/v1/movie/${tmdbId}`
      : `https://vidprime.top/api/vidora/v1/tv/${tmdbId}/${season}/${episode}`;

  let firstHardsub;
  for (const sourceKey of ['h5kq', 'vjej']) {
    if (signal.aborted) break;
    try {
      const res = await fetchSafeExternal(`${basePath}?source=${sourceKey}`, {
        method: 'GET',
        signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'application/json',
          'x-player-key': VIDPRIME_PLAYER_KEY,
          Referer: 'https://vidprime.top/',
          Origin: 'https://vidprime.top',
        },
      });
      if (res.status >= 400) continue;

      const data = await res.json().catch(() => null);
      if (!data?.result || !Array.isArray(data.sources)) continue;

      const orderedSources = [...data.sources]
        .sort((a, b) => {
          const labelA = `${a?.label || ''} ${a?.name || ''} ${a?.language || ''} ${a?.title || ''}`;
          const labelB = `${b?.label || ''} ${b?.name || ''} ${b?.language || ''} ${b?.title || ''}`;
          const hardA = isHardsubLabel(labelA) || isHardsubStreamUrl(a?.url) ? 1 : 0;
          const hardB = isHardsubLabel(labelB) || isHardsubStreamUrl(b?.url) ? 1 : 0;
          return hardA - hardB;
        })
        .slice(0, 3);

      for (const item of orderedSources) {
        if (!item?.url) continue;
        const itemLabel = `${item?.label || ''} ${item?.name || ''} ${item?.language || ''} ${item?.title || ''}`;
        const hintHardsub = isHardsubLabel(itemLabel) || isHardsubStreamUrl(item.url);
        if (hintHardsub && firstHardsub) break;
        const wrapped = await verifyAndWrapHlsPlaylist(
          item.url,
          'https://vidprime.top/',
          'https://vidprime.top',
          signal
        );
        if (wrapped) {
          const isHardsub = hintHardsub || wrapped.hardsub;
          if (!isHardsub) {
            return { url: wrapped.url, hardsub: false };
          }
          if (!firstHardsub) {
            firstHardsub = { url: wrapped.url, hardsub: true };
          }
        }
      }
    } catch {
      // Try next server key
    }
  }

  return firstHardsub;
}

function decryptVidRockToken(encrypted) {
  try {
    let b64 = encrypted.trim().replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    const buf = Buffer.from(b64, 'base64');
    if (buf.length < 28) return undefined;

    const iv = buf.subarray(0, 12);
    const ciphertext = buf.subarray(12, buf.length - 16);
    const authTag = buf.subarray(buf.length - 16);

    const decipher = crypto.createDecipheriv('aes-256-gcm', VIDROCK_AES_KEY, iv);
    decipher.setAuthTag(authTag);
    return decipher.update(ciphertext, undefined, 'utf8') + decipher.final('utf8');
  } catch {
    return undefined;
  }
}

const VIDROCK_PREFERRED_SERVERS = ['Lyra', 'Astra', 'Elara', 'Luna', 'Vega', 'Orion'];
const NON_ENGLISH_DUB_REGEX = /\b(hindi|tamil|telugu|bengali|malayalam|kannada|punjabi|marathi|dubbed)\b/i;

async function extractVidRockDirectStream(
  type,
  tmdbId,
  season,
  episode,
  signal
) {
  const apiUrl =
    type === 'movie'
      ? `https://vidrock.net/api/movie/${tmdbId}`
      : `https://vidrock.net/api/tv/${tmdbId}/${season}/${episode}`;

  const res = await fetchSafeExternal(apiUrl, {
    method: 'GET',
    signal,
    headers: {
      'User-Agent': BROWSER_UA,
      Accept: 'application/json',
      Referer: 'https://vidrock.net/',
    },
  });

  if (res.status >= 400) return undefined;
  const data = await res.json().catch(() => null);
  if (!data || typeof data !== 'object') return undefined;

  const entries = Object.entries(data)
    .filter(
      ([name, info]) =>
        Boolean(info?.url) &&
        name !== 'Atlas' &&
        name !== 'Nova' &&
        !NON_ENGLISH_DUB_REGEX.test(info?.language || '')
    )
    .sort(([nameA, infoA], [nameB, infoB]) => {
      const hardA = isHardsubLabel(
        `${nameA} ${infoA?.label || ''} ${infoA?.language || ''}`
      )
        ? 1
        : 0;
      const hardB = isHardsubLabel(
        `${nameB} ${infoB?.label || ''} ${infoB?.language || ''}`
      )
        ? 1
        : 0;
      if (hardA !== hardB) return hardA - hardB;

      const engA = (infoA?.language || '').toLowerCase() === 'english' ? 0 : 1;
      const engB = (infoB?.language || '').toLowerCase() === 'english' ? 0 : 1;
      if (engA !== engB) return engA - engB;

      const idxA = VIDROCK_PREFERRED_SERVERS.indexOf(nameA);
      const idxB = VIDROCK_PREFERRED_SERVERS.indexOf(nameB);
      return (idxA === -1 ? 99 : idxA) - (idxB === -1 ? 99 : idxB);
    })
    .slice(0, 5);

  let firstHardsub;
  for (const [name, info] of entries) {
    if (signal.aborted) break;
    if (!info?.url) continue;
    const labelHardsub = isHardsubLabel(
      `${name} ${info?.label || ''} ${info?.language || ''}`
    );
    if (labelHardsub && firstHardsub) break;
    const decryptedUrl = decryptVidRockToken(info.url);
    if (!decryptedUrl) continue;

    try {
      const wrapped = await verifyAndWrapHlsPlaylist(
        decryptedUrl,
        'https://vidrock.net/',
        'https://vidrock.net',
        signal
      );
      if (wrapped) {
        const isHardsub =
          labelHardsub ||
          isHardsubStreamUrl(decryptedUrl) ||
          wrapped.hardsub;
        if (!isHardsub) {
          return { url: wrapped.url, hardsub: false };
        }
        if (!firstHardsub) {
          firstHardsub = { url: wrapped.url, hardsub: true };
        }
      }
    } catch {
      // Try next server
    }
  }

  return firstHardsub;
}

async function extract123EmbedStream(
  embedUrl,
  type,
  tmdbId,
  season,
  episode,
  signal
) {
  const apiPath =
    type === 'movie'
      ? `/movie/${tmdbId}`
      : `/tv/${tmdbId}/${season}/${episode}`;

  const srvRes = await fetchSafeExternal(
    `https://play2.123embed.net/server/2?path=${encodeURIComponent(apiPath)}`,
    {
      method: 'GET',
      signal,
      headers: {
        'User-Agent': BROWSER_UA,
        Referer: embedUrl,
      },
    }
  );
  const srvJson = await srvRes.json().catch(() => null);

  if (Array.isArray(srvJson?.playlist) && srvJson.playlist.length > 0) {
    const orderedPlaylist = [...srvJson.playlist]
      .sort((a, b) => {
        const urlA = typeof a?.file === 'string' ? a.file : typeof a?.url === 'string' ? a.url : '';
        const urlB = typeof b?.file === 'string' ? b.file : typeof b?.url === 'string' ? b.url : '';
        const labelA = `${a?.title || ''} ${a?.label || ''} ${a?.name || ''}`;
        const labelB = `${b?.title || ''} ${b?.label || ''} ${b?.name || ''}`;
        const hardA = isHardsubLabel(labelA) || isHardsubStreamUrl(urlA) ? 1 : 0;
        const hardB = isHardsubLabel(labelB) || isHardsubStreamUrl(urlB) ? 1 : 0;
        return hardA - hardB;
      })
      .slice(0, 3);

    let firstHardsubUrl;
    for (const item of orderedPlaylist) {
      if (signal.aborted) break;
      const fileUrl = typeof item?.file === 'string' ? item.file : typeof item?.url === 'string' ? item.url : '';
      const itemLabel = `${item?.title || ''} ${item?.label || ''} ${item?.name || ''}`;
      const hintHardsub = isHardsubLabel(itemLabel) || isHardsubStreamUrl(fileUrl);
      if (hintHardsub && firstHardsubUrl) break;
      if (fileUrl && !isUnsafeTargetUrl(fileUrl)) {
        const wrapped = await verifyAndWrapHlsPlaylist(
          fileUrl,
          embedUrl,
          'https://play2.123embed.net',
          signal
        ).catch(() => undefined);
        if (wrapped) {
          const isHardsub = hintHardsub || wrapped.hardsub;
          if (!isHardsub) {
            return { mode: 'direct', directStreamUrl: wrapped.url, hardsub: false };
          }
          if (!firstHardsubUrl) {
            firstHardsubUrl = wrapped.url;
          }
        }
      }
    }
    if (firstHardsubUrl) {
      return { mode: 'direct', directStreamUrl: firstHardsubUrl, hardsub: true };
    }
    return { mode: 'embed' };
  }

  if (srvJson?.iframe && !isUnsafeTargetUrl(srvJson.iframe)) {
    const innerRes = await fetchSafeExternal(srvJson.iframe, {
      method: 'GET',
      signal,
      headers: { 'User-Agent': BROWSER_UA, Referer: embedUrl },
    });
    const innerHtml = await readLimitedText(innerRes, 16 * 1024);
    if (innerRes.status >= 400 || UNAVAILABLE_TEXT_PATTERNS.some((p) => p.test(innerHtml))) {
      return { mode: 'unavailable', reason: 'Title not available on source' };
    }
    const directCandidate = extractDirectStreamUrl(innerHtml, srvJson.iframe);
    if (directCandidate) {
      const wrapped = await verifyAndWrapHlsPlaylist(
        directCandidate,
        srvJson.iframe,
        undefined,
        signal
      ).catch(() => undefined);
      if (wrapped) {
        const hardsub =
          isHardsubStreamUrl(srvJson.iframe) ||
          isHardsubStreamUrl(directCandidate) ||
          wrapped.hardsub;
        return { mode: 'direct', directStreamUrl: wrapped.url, hardsub };
      }
    }
    return { mode: 'embed' };
  }

  return { mode: 'unavailable', reason: 'No servers available' };
}

function extractJsOrMetaRedirect(html, baseUrl) {
  const replaceMatch = html.match(
    /window\.location\.(?:replace|assign)\(\s*['"]([^'"]+)['"]\s*\)/i
  );
  if (replaceMatch?.[1]) {
    try {
      return new URL(replaceMatch[1], baseUrl).toString();
    } catch {
      return undefined;
    }
  }
  const hrefMatch = html.match(/window\.location(?:\.href)?\s*=\s*['"]([^'"]+)['"]/i);
  if (hrefMatch?.[1]) {
    try {
      return new URL(hrefMatch[1], baseUrl).toString();
    } catch {
      return undefined;
    }
  }
  const metaMatch = html.match(
    /<meta[^>]+http-equiv=["']refresh["'][^>]+content=["']\d+\s*;\s*url=([^"']+)["']/i
  );
  if (metaMatch?.[1]) {
    try {
      return new URL(metaMatch[1].trim(), baseUrl).toString();
    } catch {
      return undefined;
    }
  }
  return undefined;
}

async function probeSource(
  source,
  type,
  tmdbId,
  season,
  episode,
  parentSignal
) {
  const embedUrl = buildSourceEmbedUrl(source, type, tmdbId, season, episode);
  const startedAt = Date.now();

  if (isUnsafeTargetUrl(embedUrl)) {
    return {
      sourceId: source.id,
      name: source.name,
      isFrench: source.isFrench,
      status: 'unavailable',
      playbackMode: 'embed',
      embedUrl,
      latencyMs: Date.now() - startedAt,
      reason: 'Invalid source URL',
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort('timeout'), PROBE_TIMEOUT_MS);
  const onParentAbort = () => controller.abort('client_closed');
  parentSignal.addEventListener('abort', onParentAbort, { once: true });

  try {
    if (
      source.id === 'vidsrcbuzz' ||
      source.id === 'vidembuzz' ||
      source.id === '2embed' ||
      source.id === 'vidprime' ||
      source.id === 'moviesapi' ||
      source.id === 'vidrock'
    ) {
      let directResult;

      if (source.id === 'vidprime') {
        directResult = await extractVidPrimeDirectStream(
          type,
          tmdbId,
          season,
          episode,
          controller.signal
        );
      } else if (source.id === 'moviesapi') {
        directResult = await extractMoviesApiDirectStream(
          type,
          tmdbId,
          season,
          episode,
          controller.signal
        );
      } else if (source.id === 'vidrock') {
        directResult = await extractVidRockDirectStream(
          type,
          tmdbId,
          season,
          episode,
          controller.signal
        );
      } else if (source.id === '2embed') {
        const primary = await extractBuzzDirectStream(
          'https://vidsrc.buzz',
          type,
          tmdbId,
          season,
          episode,
          controller.signal,
          1
        );
        if (primary && !primary.hardsub) {
          directResult = primary;
        } else {
          const secondary = await extractBuzzDirectStream(
            'https://videm.buzz',
            type,
            tmdbId,
            season,
            episode,
            controller.signal,
            0
          );
          directResult =
            secondary && !secondary.hardsub ? secondary : primary || secondary;
        }
      } else {
        const primaryHost =
          source.id === 'vidembuzz' ? 'https://videm.buzz' : 'https://vidsrc.buzz';
        directResult = await extractBuzzDirectStream(
          primaryHost,
          type,
          tmdbId,
          season,
          episode,
          controller.signal,
          0
        );
      }

      const latencyMs = Date.now() - startedAt;
      if (directResult?.url) {
        const hasBurnedInSubtitles = Boolean(directResult.hardsub);
        return {
          sourceId: source.id,
          name: source.name,
          isFrench: source.isFrench,
          status: 'available',
          playbackMode: 'direct',
          embedUrl,
          directStreamUrl: directResult.url,
          hasBurnedInSubtitles,
          latencyMs,
          reason: hasBurnedInSubtitles
            ? 'Direct HLS (burned-in subtitles)'
            : 'Direct HLS ready',
        };
      }

      if (source.id !== '2embed') {
        return {
          sourceId: source.id,
          name: source.name,
          isFrench: source.isFrench,
          status: 'unavailable',
          playbackMode: 'embed',
          embedUrl,
          latencyMs,
          reason: 'No playable stream found',
        };
      }
    }

    const parsedTarget = new URL(embedUrl);
    let currentUrl = embedUrl;
    let response = null;
    let bodyText = '';

    for (let hop = 0; hop < 3; hop++) {
      response = await fetchSafeExternal(currentUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent': BROWSER_UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          Referer: `${parsedTarget.origin}/`,
        },
      });

      if (response.status >= 400) {
        return {
          sourceId: source.id,
          name: source.name,
          isFrench: source.isFrench,
          status: 'unavailable',
          playbackMode: 'embed',
          embedUrl,
          latencyMs: Date.now() - startedAt,
          reason:
            response.status === 403 || response.status === 401
              ? 'Protected / Blocked'
              : `HTTP ${response.status}`,
        };
      }

      bodyText = await readLimitedText(response);
      const jsRedirect =
        bodyText.length < 4096
          ? extractJsOrMetaRedirect(bodyText, getFinalUrl(response, currentUrl))
          : undefined;

      if (jsRedirect && !isUnsafeTargetUrl(jsRedirect) && jsRedirect !== currentUrl) {
        currentUrl = jsRedirect;
        continue;
      }
      break;
    }

    const latencyMs = Date.now() - startedAt;

    if (!response) {
      return {
        sourceId: source.id,
        name: source.name,
        isFrench: source.isFrench,
        status: 'unavailable',
        playbackMode: 'embed',
        embedUrl,
        latencyMs,
        reason: 'Empty response',
      };
    }

    if (source.id === '123embed') {
      try {
        const outcome = await extract123EmbedStream(
          embedUrl,
          type,
          tmdbId,
          season,
          episode,
          controller.signal
        );
        if (outcome.mode === 'direct' && outcome.directStreamUrl) {
          const hasBurnedInSubtitles = Boolean(outcome.hardsub);
          return {
            sourceId: source.id,
            name: source.name,
            isFrench: source.isFrench,
            status: 'available',
            playbackMode: 'direct',
            embedUrl,
            directStreamUrl: outcome.directStreamUrl,
            hasBurnedInSubtitles,
            latencyMs: Date.now() - startedAt,
            reason: hasBurnedInSubtitles
              ? 'Direct HLS (burned-in subtitles)'
              : 'Direct HLS ready',
          };
        }
        if (outcome.mode === 'unavailable') {
          return {
            sourceId: source.id,
            name: source.name,
            isFrench: source.isFrench,
            status: 'unavailable',
            playbackMode: 'embed',
            embedUrl,
            latencyMs: Date.now() - startedAt,
            reason: outcome.reason || 'Unavailable',
          };
        }
      } catch {
        return {
          sourceId: source.id,
          name: source.name,
          isFrench: source.isFrench,
          status: 'unavailable',
          playbackMode: 'embed',
          embedUrl,
          latencyMs: Date.now() - startedAt,
          reason: 'Source API unreachable',
        };
      }
    }

    const directStreamUrl = extractDirectStreamUrl(bodyText, embedUrl);
    if (directStreamUrl) {
      const wrapped = await verifyAndWrapHlsPlaylist(
        directStreamUrl,
        embedUrl,
        undefined,
        controller.signal
      ).catch(() => undefined);
      if (wrapped?.url) {
        const hasBurnedInSubtitles = Boolean(
          isHardsubStreamUrl(directStreamUrl) || wrapped.hardsub
        );
        return {
          sourceId: source.id,
          name: source.name,
          isFrench: source.isFrench,
          status: 'available',
          playbackMode: 'direct',
          embedUrl,
          directStreamUrl: wrapped.url,
          hasBurnedInSubtitles,
          latencyMs: Date.now() - startedAt,
          reason: hasBurnedInSubtitles
            ? 'Direct stream (burned-in subtitles)'
            : 'Direct stream ready',
        };
      }
    }

    if (isEmbeddingBlocked(response.headers)) {
      return {
        sourceId: source.id,
        name: source.name,
        isFrench: source.isFrench,
        status: 'unavailable',
        playbackMode: 'embed',
        embedUrl,
        latencyMs,
        reason: 'Embedding blocked',
      };
    }

    if (/disable-devtool/i.test(bodyText) || /#sbxErr/i.test(bodyText)) {
      return {
        sourceId: source.id,
        name: source.name,
        isFrench: source.isFrench,
        status: 'unavailable',
        playbackMode: 'embed',
        embedUrl,
        latencyMs,
        reason: 'Anti-embed script',
      };
    }

    const isUnavailablePage =
      bodyText.length > 0 &&
      UNAVAILABLE_TEXT_PATTERNS.some((pattern) => pattern.test(bodyText)) &&
      !/<video|<iframe|m3u8/i.test(bodyText);

    if (isUnavailablePage) {
      return {
        sourceId: source.id,
        name: source.name,
        isFrench: source.isFrench,
        status: 'unavailable',
        playbackMode: 'embed',
        embedUrl,
        latencyMs,
        reason: 'Title not available on source',
      };
    }

    return {
      sourceId: source.id,
      name: source.name,
      isFrench: source.isFrench,
      status: 'available',
      playbackMode: 'embed',
      embedUrl,
      latencyMs,
      reason: 'Source player ready',
    };
  } catch {
    const latencyMs = Date.now() - startedAt;
    const isTimeout =
      controller.signal.aborted && controller.signal.reason === 'timeout';
    const message = isTimeout ? 'Timed out' : 'Unreachable';

    return {
      sourceId: source.id,
      name: source.name,
      isFrench: source.isFrench,
      status: 'unavailable',
      playbackMode: 'embed',
      embedUrl,
      latencyMs,
      reason: message,
    };
  } finally {
    clearTimeout(timeout);
    parentSignal.removeEventListener('abort', onParentAbort);
  }
}

function parseScanQuery(query) {
  const rawType = typeof query.type === 'string' ? query.type : '';
  const rawTmdbId = typeof query.tmdbId === 'string' ? query.tmdbId.trim() : '';
  const rawSeason = typeof query.season === 'string' ? query.season : '1';
  const rawEpisode = typeof query.episode === 'string' ? query.episode : '1';

  if (rawType !== 'movie' && rawType !== 'show') {
    return { error: 'Invalid media type. Expected "movie" or "show".' };
  }

  if (!/^\d{1,10}$/.test(rawTmdbId)) {
    return { error: 'Invalid tmdbId. Expected a positive numeric ID.' };
  }

  const season = Math.max(1, Math.min(999, Number.parseInt(rawSeason, 10) || 1));
  const episode = Math.max(1, Math.min(9999, Number.parseInt(rawEpisode, 10) || 1));

  return {
    type: rawType,
    tmdbId: rawTmdbId,
    season,
    episode,
  };
}

function rewritePlaylistLineUri(
  rawUri,
  baseUrl,
  referer,
  isPlaylistUri,
  originUrl
) {
  try {
    const abs = new URL(rawUri, baseUrl).toString();
    if (isUnsafeTargetUrl(abs)) return rawUri;
    const tok = createStreamToken(abs, referer, originUrl);
    return isPlaylistUri
      ? `/api/stream/hls?token=${encodeURIComponent(tok)}&.m3u8`
      : `/api/stream/seg?token=${encodeURIComponent(tok)}`;
  } catch {
    return rawUri;
  }
}

function rewriteHlsManifest(
  manifest,
  manifestFinalUrl,
  referer,
  originUrl
) {
  const lines = manifest.split(/\r?\n/);
  const output = [];
  let nextLineIsPlaylist = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      output.push(line);
      continue;
    }

    if (trimmed.startsWith('#')) {
      if (
        (trimmed.startsWith('#EXT-X-MEDIA:') &&
          /\bTYPE\s*=\s*(?:"(SUBTITLES|CLOSED-CAPTIONS)"|(SUBTITLES|CLOSED-CAPTIONS)\b)/i.test(
            trimmed
          )) ||
        (trimmed.startsWith('#EXT-X-SESSION-DATA:') &&
          /subtitle|caption/i.test(trimmed))
      ) {
        continue;
      }

      let processedTag = trimmed;
      if (trimmed.startsWith('#EXT-X-STREAM-INF') || trimmed.startsWith('#EXT-X-I-FRAME-STREAM-INF')) {
        const isIFrameStream = trimmed.startsWith('#EXT-X-I-FRAME-STREAM-INF');
        nextLineIsPlaylist = !isIFrameStream;
        processedTag = processedTag
          .replace(/,?\s*SUBTITLES="[^"]*"/gi, '')
          .replace(/,?\s*CLOSED-CAPTIONS="[^"]*"/gi, '')
          .replace(/,?\s*CLOSED-CAPTIONS=NONE/gi, '')
          .replace(/:,/, ':')
          .replace(/,\s*$/, '');
        if (!isIFrameStream) {
          processedTag = processedTag.endsWith(':')
            ? `${processedTag}CLOSED-CAPTIONS=NONE`
            : `${processedTag},CLOSED-CAPTIONS=NONE`;
        }
      }

      if (processedTag.includes('URI="')) {
        const isMetaPlaylist =
          processedTag.startsWith('#EXT-X-MEDIA') || processedTag.startsWith('#EXT-X-I-FRAME-STREAM-INF');
        const rewrittenTag = processedTag.replace(/URI="([^"]+)"/g, (_m, uriVal) => {
          const rewritten = rewritePlaylistLineUri(
            uriVal,
            manifestFinalUrl,
            referer,
            isMetaPlaylist,
            originUrl
          );
          return `URI="${rewritten}"`;
        });
        output.push(rewrittenTag);
      } else {
        output.push(processedTag === trimmed ? line : processedTag);
      }
      continue;
    }

    const isSubPlaylist =
      nextLineIsPlaylist ||
      trimmed.toLowerCase().includes('.m3u8') ||
      trimmed.includes('/_stream');
    nextLineIsPlaylist = false;

    output.push(
      rewritePlaylistLineUri(trimmed, manifestFinalUrl, referer, isSubPlaylist, originUrl)
    );
  }

  return output.join('\n');
}

export function createApiRouter() {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({ ok: true, totalSources: sources.length });
  });

  router.get('/stream/hls', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const grant = verifyStreamToken(token);
    if (!grant) {
      res.status(403).json({ error: 'Invalid or expired stream token' });
      return;
    }

    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    try {
      const reqHeaders = {
        'User-Agent': BROWSER_UA,
        Accept: '*/*',
        Referer: grant.r,
      };
      if (grant.o) {
        reqHeaders.Origin = grant.o;
      }

      const upstream = await fetchSafeExternal(grant.u, {
        method: 'GET',
        signal: abortController.signal,
        headers: reqHeaders,
      });

      if (upstream.status >= 400) {
        res.status(upstream.status).end();
        return;
      }

      const finalUrl = getFinalUrl(upstream, grant.u);
      const text = await upstream.text();
      if (!text.includes('#EXTM3U')) {
        res.status(502).json({ error: 'Upstream did not return a valid HLS playlist' });
        return;
      }

      const rewritten = rewriteHlsManifest(text, finalUrl, grant.r, grant.o);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-cache');
      res.send(rewritten);
    } catch {
      if (!res.headersSent) {
        res.status(502).json({ error: 'Failed to load stream playlist' });
      }
    }
  });

  router.get('/stream/seg', async (req, res) => {
    const token = typeof req.query.token === 'string' ? req.query.token : '';
    const grant = verifyStreamToken(token);
    if (!grant) {
      res.status(403).end();
      return;
    }

    const abortController = new AbortController();
    req.on('close', () => abortController.abort());

    try {
      const reqHeaders = {
        'User-Agent': BROWSER_UA,
        Accept: '*/*',
        Referer: grant.r,
      };
      if (grant.o) {
        reqHeaders.Origin = grant.o;
      }
      if (typeof req.headers.range === 'string') {
        reqHeaders.Range = req.headers.range;
      }

      const upstream = await fetchSafeExternal(grant.u, {
        method: 'GET',
        signal: abortController.signal,
        headers: reqHeaders,
      });

      const rawContentType = (upstream.headers.get('content-type') || '').toLowerCase();
      const safeContentType =
        rawContentType.startsWith('image/') || !rawContentType
          ? 'video/mp2t'
          : rawContentType;

      const acceptRanges = upstream.headers.get('accept-ranges');
      const contentRange = upstream.headers.get('content-range');
      const contentLengthHeader = upstream.headers.get('content-length');

      if (!upstream.body) {
        res.status(upstream.status);
        res.setHeader('Content-Type', safeContentType);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.end();
        return;
      }

      const mayHavePngWrapper =
        upstream.status < 300 &&
        !contentRange &&
        (rawContentType.includes('png') || grant.u.toLowerCase().includes('.png'));

      if (mayHavePngWrapper) {
        const reader = upstream.body.getReader();
        const prefixChunks = [];
        let prefixLen = 0;

        while (prefixLen < 512) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            prefixChunks.push(value);
            prefixLen += value.byteLength;
          }
        }

        let headBuf = Buffer.concat(prefixChunks.map((c) => Buffer.from(c)));
        let strippedBytes = 0;

        if (headBuf.length >= 16 && headBuf.subarray(0, 8).equals(PNG_MAGIC)) {
          const iendIdx = headBuf.indexOf(PNG_IEND_WITH_CRC);
          if (iendIdx >= 0) {
            const payloadOffset = iendIdx + PNG_IEND_WITH_CRC.length;
            if (payloadOffset < headBuf.length && headBuf[payloadOffset] === 0x47) {
              strippedBytes = payloadOffset;
              headBuf = headBuf.subarray(payloadOffset);
            }
          }
        }

        res.status(upstream.status);
        res.setHeader('Content-Type', safeContentType);
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cache-Control', 'private, max-age=300');
        if (acceptRanges && strippedBytes === 0) res.setHeader('Accept-Ranges', acceptRanges);
        if (contentLengthHeader) {
          const parsedLen = Number.parseInt(contentLengthHeader, 10);
          if (Number.isFinite(parsedLen) && parsedLen >= strippedBytes) {
            res.setHeader('Content-Length', String(parsedLen - strippedBytes));
          }
        }

        if (headBuf.length > 0 && !res.writableEnded) {
          res.write(headBuf);
        }

        try {
          while (!abortController.signal.aborted && !res.writableEnded) {
            const { value, done } = await reader.read();
            if (done) break;
            if (value && value.byteLength > 0) {
              const ok = res.write(Buffer.from(value));
              if (!ok) {
                await new Promise((resolve) => res.once('drain', resolve));
              }
            }
          }
        } catch {
          // Ignore stream abort errors
        } finally {
          if (!res.writableEnded) res.end();
        }
        return;
      }

      res.status(upstream.status);
      res.setHeader('Content-Type', safeContentType);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'private, max-age=300');

      if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
      if (contentRange) res.setHeader('Content-Range', contentRange);
      if (contentLengthHeader) res.setHeader('Content-Length', contentLengthHeader);

      const nodeStream = Readable.fromWeb(upstream.body);
      nodeStream.on('error', () => {
        if (!res.writableEnded) res.end();
      });
      nodeStream.pipe(res);
    } catch {
      if (!res.headersSent) {
        res.status(502).end();
      }
    }
  });

  router.get('/sources/season-alignment', async (req, res) => {
    const rawTmdbId = typeof req.query.tmdbId === 'string' ? req.query.tmdbId.trim() : '';
    const rawSeason = typeof req.query.season === 'string' ? req.query.season.trim() : '';
    const rawPaired = typeof req.query.pairedCount === 'string' ? req.query.pairedCount.trim() : '';
    const rawTotal = typeof req.query.rawCount === 'string' ? req.query.rawCount.trim() : '';

    if (
      !/^\d{1,10}$/.test(rawTmdbId) ||
      !/^\d{1,3}$/.test(rawSeason) ||
      !/^\d{1,3}$/.test(rawPaired) ||
      !/^\d{1,3}$/.test(rawTotal)
    ) {
      res.status(400).json({ error: 'Invalid season alignment parameters.' });
      return;
    }

    const season = Number.parseInt(rawSeason, 10);
    const pairedCount = Number.parseInt(rawPaired, 10);
    const rawCount = Number.parseInt(rawTotal, 10);
    if (season < 1 || season > 999 || pairedCount < 1 || rawCount < 1) {
      res.status(400).json({ error: 'Invalid season alignment bounds.' });
      return;
    }

    res.setHeader('Cache-Control', 'private, max-age=300');

    if (pairedCount >= rawCount) {
      res.status(200).json({ mode: 'default', source: 'fallback' });
      return;
    }

    if (VERIFIED_PAIRED_SHOW_IDS.has(rawTmdbId)) {
      res.status(200).json({ mode: 'paired', source: 'verified' });
      return;
    }

    const cacheKey = `${rawTmdbId}:${season}:${pairedCount}:${rawCount}`;
    const cached = getCachedSeasonAlignment(cacheKey);
    if (cached) {
      res.status(200).json({ mode: cached, source: 'cache' });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort('timeout'), 4500);
    const onClose = () => controller.abort('client_closed');
    req.on('close', onClose);

    try {
      const probeFurther = Math.min(rawCount, pairedCount + 3);
      const [atPaired, afterPaired, further] = await Promise.all([
        probeBuzzEpisodeExists(rawTmdbId, season, pairedCount, controller.signal),
        probeBuzzEpisodeExists(rawTmdbId, season, pairedCount + 1, controller.signal),
        probeFurther > pairedCount + 1
          ? probeBuzzEpisodeExists(rawTmdbId, season, probeFurther, controller.signal)
          : Promise.resolve(false),
      ]);

      const mode = atPaired === true && afterPaired === false && further === false ? 'paired' : 'default';
      if (atPaired !== null) {
        setCachedSeasonAlignment(cacheKey, mode);
      }
      res.status(200).json({ mode, source: atPaired === null ? 'fallback' : 'probed' });
    } catch {
      res.status(200).json({ mode: 'default', source: 'fallback' });
    } finally {
      clearTimeout(timeout);
      req.off('close', onClose);
    }
  });

  router.get('/sources/scan', async (req, res) => {
    const parsed = parseScanQuery(req.query);
    if ('error' in parsed) {
      res.status(400).json({ error: parsed.error });
      return;
    }

    const { type, tmdbId, season, episode } = parsed;
    const isJsonFormat = req.query.format === 'json';
    const directOnly = req.query.mode === 'direct';
    const targetSources = directOnly
      ? sources.filter((s) => s.directCapable)
      : sources;

    const scanAbortController = new AbortController();
    let closed = false;

    req.on('close', () => {
      closed = true;
      scanAbortController.abort('client_disconnected');
    });

    if (isJsonFormat) {
      const results = [];
      let availableCount = 0;

      await Promise.allSettled(
        targetSources.map(async (source) => {
          const result = await probeSource(
            source,
            type,
            tmdbId,
            season,
            episode,
            scanAbortController.signal
          );
          if (result.status === 'available') {
            availableCount += 1;
          }
          results.push(result);
        })
      );

      if (!closed && !res.writableEnded) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.status(200).json({
          type: 'done',
          total: targetSources.length,
          available: availableCount,
          results,
        });
      }
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const sendEvent = (payload) => {
      if (closed || res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    sendEvent({
      type: 'init',
      total: targetSources.length,
    });

    let availableCount = 0;

    await Promise.allSettled(
      targetSources.map(async (source) => {
        const result = await probeSource(
          source,
          type,
          tmdbId,
          season,
          episode,
          scanAbortController.signal
        );
        if (result.status === 'available') {
          availableCount += 1;
        }
        sendEvent({
          type: 'result',
          result,
        });
      })
    );

    if (!closed && !res.writableEnded) {
      sendEvent({
        type: 'done',
        total: targetSources.length,
        available: availableCount,
      });
      res.end();
    }
  });

  router.use('/tmdb', async (req, res) => {
    try {
      const safeSubPath = req.url.startsWith('/') ? req.url : `/${req.url}`;
      const targetUrl = new URL(`https://api.themoviedb.org/3${safeSubPath}`);
      if (targetUrl.hostname !== 'api.themoviedb.org') {
        res.status(400).json({ error: 'Invalid TMDB path' });
        return;
      }
      const upstream = await fetch(targetUrl.toString(), {
        headers: {
          Accept: 'application/json',
        },
      });
      res.status(upstream.status);
      const contentType = upstream.headers.get('content-type');
      if (contentType) res.setHeader('Content-Type', contentType);
      const body = await upstream.text();
      res.send(body);
    } catch {
      res.status(502).json({ error: 'Failed to reach TMDB API' });
    }
  });

  router.use('/tmdb-image', async (req, res) => {
    try {
      const safeSubPath = req.url.startsWith('/') ? req.url : `/${req.url}`;
      const targetUrl = new URL(`https://image.tmdb.org/t/p${safeSubPath}`);
      if (targetUrl.hostname !== 'image.tmdb.org') {
        res.status(400).end();
        return;
      }
      const upstream = await fetch(targetUrl.toString());
      res.status(upstream.status);
      const contentType = upstream.headers.get('content-type');
      if (contentType) res.setHeader('Content-Type', contentType);
      const cacheControl = upstream.headers.get('cache-control');
      if (cacheControl) res.setHeader('Cache-Control', cacheControl);

      if (upstream.body) {
        const nodeStream = Readable.fromWeb(upstream.body);
        nodeStream.pipe(res);
      } else {
        res.end();
      }
    } catch {
      res.status(502).end();
    }
  });

  return router;
}

export function createApiApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', createApiRouter());
  return app;
}
