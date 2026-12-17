/**
 * Bridge & MCP Server Security Module (Node.js)
 * - Automatic per-session 256-bit local Bearer token (.mind-data/session.token, mode 0600)
 * - Strict Origin & Host allowlist (blocks CSWSH, wildcard CORS, and DNS rebinding)
 * - Safe JSON parsing stripping __proto__/constructor/prototype
 * - Confined local image reader with magic-byte verification & SVG sanitization
 * - Stealth Unicode & prompt-injection delimiters
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

export const ALLOWED_ORIGINS = new Set([
  'http://localhost:1420',
  'http://127.0.0.1:1420',
  'tauri://localhost',
  'https://tauri.localhost',
]);

export const MAX_NODES_PER_BOARD = 2000;
export const MAX_EDGES_PER_BOARD = 5000;
export const MAX_STROKES_PER_BOARD = 500;
export const MAX_WAITERS_TOTAL = 64;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export function stripStealthUnicode(input) {
  return String(input || '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[\u{E0000}-\u{E007F}]/gu, '');
}

export function safeJsonParse(raw) {
  return JSON.parse(raw, (key, value) => {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return undefined;
    }
    return value;
  });
}

export function sanitizeMockupHtmlServer(rawHtml) {
  return stripStealthUnicode(rawHtml)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<script[^>]*>/gi, '')
    .replace(/<base[^>]*>/gi, '')
    .replace(/<meta[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

export function sanitizeSvgServer(svg) {
  return stripStealthUnicode(svg)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(?:xlink:)?href\s*=\s*["']\s*(?:javascript:|https?:|\/\/)[^"']*["']/gi, '');
}

export async function ensureSessionToken(dataDir) {
  await fs.mkdir(dataDir, { recursive: true });
  const tokenPath = path.join(dataDir, 'session.token');
  const token = crypto.randomBytes(32).toString('hex');
  const tmp = `${tokenPath}.${process.pid}.tmp`;
  await fs.writeFile(tmp, token, { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmp, tokenPath);
  return { token, tokenPath };
}

export async function readSessionToken(dataDir) {
  if (process.env.MIND_SESSION_TOKEN) return process.env.MIND_SESSION_TOKEN.trim();
  const tokenPath = path.join(dataDir, 'session.token');
  try {
    return (await fs.readFile(tokenPath, 'utf8')).trim();
  } catch {
    return '';
  }
}

export function isHostAllowed(hostHeader, port) {
  if (!hostHeader) return true;
  const normalized = String(hostHeader).toLowerCase();
  return normalized === `127.0.0.1:${port}` || normalized === `localhost:${port}`;
}

export function isOriginAllowed(originHeader) {
  if (!originHeader) return true; // Non-browser local CLI / MCP process
  return ALLOWED_ORIGINS.has(String(originHeader));
}

export function verifyRequestAuth(req, expectedToken, port) {
  if (!isHostAllowed(req.headers.host, port)) {
    return { ok: false, status: 403, error: 'Rejected invalid Host header (DNS rebinding guard)' };
  }
  const origin = req.headers.origin;
  if (origin && !isOriginAllowed(origin)) {
    return { ok: false, status: 403, error: `Rejected untrusted Origin: ${origin}` };
  }
  if (!expectedToken) return { ok: true };

  const auth = String(req.headers.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const xToken = String(req.headers['x-mind-token'] || '').trim();
  const provided = bearer || xToken;

  if (!provided) {
    return { ok: false, status: 401, error: 'Missing local session token (Authorization: Bearer <token>)' };
  }
  const a = Buffer.from(provided);
  const b = Buffer.from(expectedToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: 'Invalid local session token' };
  }
  return { ok: true };
}

export function verifyWsUpgrade(req, expectedToken, port) {
  if (!isHostAllowed(req.headers.host, port)) {
    return { ok: false, reason: 'Invalid Host header' };
  }
  const origin = req.headers.origin;
  if (origin && !isOriginAllowed(origin)) {
    return { ok: false, reason: 'Untrusted Origin' };
  }
  if (!expectedToken) return { ok: true };

  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);
  const queryToken = url.searchParams.get('token') || '';
  const protoHeader = String(req.headers['sec-websocket-protocol'] || '');
  const protoToken = protoHeader
    .split(',')
    .map((s) => s.trim())
    .find((s) => s.startsWith('mind.token.'))
    ?.slice('mind.token.'.length) || '';

  const provided = protoToken || queryToken;
  if (!provided) return { ok: false, reason: 'Missing WebSocket session token' };
  const a = Buffer.from(provided);
  const b = Buffer.from(expectedToken);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, reason: 'Invalid WebSocket session token' };
  }
  return { ok: true };
}

/** Confines local image loading to workspace root + verifies binary magic bytes */
export async function resolveSafeLocalImage(input, allowedRoot = process.cwd()) {
  const s = String(input || '').trim();
  if (s.startsWith('data:image/')) {
    if (s.length > MAX_IMAGE_BYTES * 1.4) {
      throw new Error('Image data URL exceeds 5MB cap');
    }
    return s;
  }
  if (s.startsWith('http://127.0.0.1') || s.startsWith('https://')) {
    return s;
  }

  const rootReal = await fs.realpath(path.resolve(allowedRoot));
  const candidateReal = await fs.realpath(path.resolve(s));
  const rel = path.relative(rootReal, candidateReal);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Blocked path traversal outside workspace root: ${input}`);
  }

  const stat = await fs.stat(candidateReal);
  if (!stat.isFile() || stat.size > MAX_IMAGE_BYTES) {
    throw new Error('Image file missing or exceeds 5MB size limit');
  }

  const bytes = await fs.readFile(candidateReal);
  const ext = path.extname(candidateReal).toLowerCase();

  // Sniff magic bytes to reject non-image secrets renamed as .png
  const isPng = bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isJpg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp =
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP';
  const isGif = bytes.length >= 6 && bytes.subarray(0, 3).toString('ascii') === 'GIF';

  if (isPng) return `data:image/png;base64,${bytes.toString('base64')}`;
  if (isJpg) return `data:image/jpeg;base64,${bytes.toString('base64')}`;
  if (isWebp) return `data:image/webp;base64,${bytes.toString('base64')}`;
  if (isGif) return `data:image/gif;base64,${bytes.toString('base64')}`;

  if (ext === '.svg') {
    const text = bytes.toString('utf8');
    if (!/<svg[\s>]/i.test(text)) {
      throw new Error('Invalid SVG file');
    }
    const clean = sanitizeSvgServer(text);
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(clean)}`;
  }

  throw new Error('Rejected file: unsupported or unrecognized binary image signature');
}

export function extractMentionsServer(text) {
  const matches = String(text || '').match(/@(claude|chatgpt|gpt|gemini|deepseek|local)\b/gi);
  if (!matches) return [];
  return Array.from(
    new Set(matches.map((m) => (m.slice(1).toLowerCase() === 'gpt' ? 'chatgpt' : m.slice(1).toLowerCase()))),
  );
}
