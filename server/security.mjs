/*
 * Small, testable safety helpers for the FitBite server (see test/server.test.mjs).
 *
 * - resolveStatic: turns a URL path into a file inside the app folder, or null. Only the app's own
 *   public files are served: never hidden files such as .env, never server/ or node_modules/.
 * - hostAllowed / originAllowed: block other websites (and DNS-rebinding tricks) from using the server.
 * - RateLimiter: caps how many AI and food-database calls can be made per minute.
 * - readBody: reads a request body with a size cap, without building huge strings first.
 */
import path from 'node:path';
import os from 'node:os';

// Top-level folders and files the browser may load. Everything else answers 404.
const PUBLIC_DIRS = new Set(['css', 'js', 'icons']);
const PUBLIC_FILE = /^[a-z0-9-]+\.(html|webmanifest)$|^sw\.js$/i;
export const PUBLIC_TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

/**
 * Maps a raw URL pathname (still percent-encoded) to an absolute file path under root, or returns
 * { status } when it must not be served. pathImpl lets tests check Windows rules on any machine.
 */
export function resolveStatic(rawPathname, root, pathImpl = path) {
  let rel;
  try { rel = decodeURIComponent(rawPathname); } catch { return { status: 400 }; }
  // Windows treats \ as a folder separator, so treat it as / before any check.
  rel = rel.replace(/\\/g, '/');
  if (rel === '/' || rel === '') rel = '/index.html';
  // NUL bytes, drive letters and NTFS streams (index.html::$DATA) are never part of a real app path.
  if (/[\0:]/.test(rel)) return { status: 404 };
  const parts = rel.split('/').filter(Boolean);
  if (!parts.length) return { status: 404 };
  // No hidden files or folders (.env, .git) and no parent-folder steps anywhere in the path.
  if (parts.some((p) => p.startsWith('.') || p.trim() !== p)) return { status: 404 };
  const top = parts[0];
  if (parts.length === 1 ? !PUBLIC_FILE.test(top) : !PUBLIC_DIRS.has(top)) return { status: 404 };
  const ext = pathImpl.extname(parts[parts.length - 1]).toLowerCase();
  if (!PUBLIC_TYPES[ext]) return { status: 404 };
  const file = pathImpl.resolve(root, ...parts);
  if (!file.startsWith(root + pathImpl.sep)) return { status: 404 };
  return { file, type: PUBLIC_TYPES[ext], rel: '/' + parts.join('/') };
}

/** Host names this server answers to: localhost, this PC's own addresses, and FITBITE_ALLOWED_HOSTS. */
export function allowedHosts(extra = process.env.FITBITE_ALLOWED_HOSTS) {
  const hosts = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
  try {
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) hosts.add(a.family === 'IPv6' || a.family === 6 ? '[' + a.address + ']' : a.address);
    }
  } catch { /* no network info: localhost only */ }
  try { hosts.add(os.hostname().toLowerCase()); } catch { /* ignore */ }
  String(extra || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean).forEach((h) => hosts.add(h));
  return hosts;
}

function hostName(hostHeader) {
  const h = String(hostHeader || '').trim().toLowerCase();
  if (!h) return '';
  if (h.startsWith('[')) return h.slice(0, h.indexOf(']') + 1);
  return h.replace(/:\d+$/, '');
}

/** True when the Host header names this PC (stops DNS-rebinding pages from reading the server). */
export function hostAllowed(hostHeader, hosts) {
  return hosts.has(hostName(hostHeader));
}

/** True when there is no Origin header (same-page navigation) or it is one of this PC's own addresses. */
export function originAllowed(originHeader, hosts) {
  if (!originHeader) return true;
  try {
    const u = new URL(originHeader);
    return (u.protocol === 'http:' || u.protocol === 'https:') && hosts.has(u.hostname.startsWith('[') ? u.hostname : u.hostname.toLowerCase());
  } catch { return false; }
}

/** A simple token bucket: `perMinute` requests a minute, refilled smoothly. */
export class RateLimiter {
  constructor(perMinute, now = () => Date.now()) {
    this.perMinute = perMinute;
    this.now = now;
    this.tokens = perMinute;
    this.at = now();
  }
  /** Returns 0 when allowed, or the seconds to wait. */
  take() {
    const t = this.now();
    this.tokens = Math.min(this.perMinute, this.tokens + ((t - this.at) / 60000) * this.perMinute);
    this.at = t;
    if (this.tokens >= 1) { this.tokens -= 1; return 0; }
    return Math.ceil(((1 - this.tokens) / this.perMinute) * 60);
  }
}

export class BodyTooLarge extends Error {}

/** Reads the whole request body as text, stopping as soon as it passes `limit` bytes. */
export async function readBody(req, limit) {
  const declared = Number(req.headers['content-length']);
  if (Number.isFinite(declared) && declared > limit) throw new BodyTooLarge();
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new BodyTooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** Security headers sent with every response. The app has no inline scripts, so script-src can be strict. */
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    // Pages build some markup with style="..." attributes, so inline styles stay allowed.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self' https://api.open-meteo.com https://geocoding-api.open-meteo.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'"
  ].join('; ')
};
