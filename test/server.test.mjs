/*
 * FitBite server tests. Run with:  npm test   (or: node --test test/)
 * No API key and no internet needed: the AI is never actually called.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import http from 'node:http';
import { readFileSync, readdirSync, statSync, mkdtempSync } from 'node:fs';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

process.env.AI_PROVIDER = 'gemini';
delete process.env.GEMINI_API_KEY;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { createFitBiteServer } = await import('../server/server.mjs');
const { resolveStatic, hostAllowed, originAllowed, RateLimiter } = await import('../server/security.mjs');
const { ensureCerts } = await import('../server/certs.mjs');
const DATA = mkdtempSync(path.join(os.tmpdir(), 'fitbite-test-'));

const HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '192.168.1.20']);
let server, base, phoneServer, phoneBase;
const CERTS = ensureCerts(path.join(DATA, 'certs'), ['192.168.1.20']);

before(async () => {
  server = createFitBiteServer({ hosts: HOSTS, aiPerMin: 3, foodsPerMin: 30, dataDir: DATA });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + server.address().port;
  // The same app as a phone on the Wi-Fi sees it over plain http.
  phoneServer = createFitBiteServer({ hosts: HOSTS, dataDir: DATA, isLocal: () => false, phone: { httpsPort: 8788, ca: CERTS, ips: () => ['192.168.1.20'] } });
  await new Promise((r) => phoneServer.listen(0, '127.0.0.1', r));
  phoneBase = 'http://127.0.0.1:' + phoneServer.address().port;
});
after(() => Promise.all([new Promise((r) => server.close(r)), new Promise((r) => phoneServer.close(r))]));

/** Raw GET so the path reaches the server exactly as typed (fetch would tidy it up). */
function get(p, headers = {}, at = base) {
  return new Promise((resolve, reject) => {
    const req = http.request(at + '/', { path: p, headers }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, text, headers: { get: (k) => res.headers[k] }, location: res.headers.location }));
    });
    req.on('error', reject);
    req.end();
  });
}
function postSkill(body, headers = {}) {
  return fetch(base + '/api/skill', {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
    body: typeof body === 'string' ? body : JSON.stringify(body)
  });
}

// ---------- S1: only public files, never .env ----------
test('Windows backslash tricks cannot reach .env or server code', () => {
  const winRoot = 'C:\\Users\\HP\\Desktop\\My Projects\\FitBite';
  for (const p of ['/%5C.env', '/%5c.env', '/.env', '/js/%5C..%5C.env', '/js/..%5C.env', '/server%5Cserver.mjs',
    '/server/server.mjs', '/node_modules/x.js', '/index.html::$DATA', '/.git/config', '/js/.hidden.js', '/package.json', '/README.md']) {
    assert.ok(!resolveStatic(p, winRoot, path.win32).file, p + ' must not be served');
  }
  assert.equal(resolveStatic('/js/app.js', winRoot, path.win32).file, winRoot + '\\js\\app.js');
  assert.equal(resolveStatic('/', winRoot, path.win32).file, winRoot + '\\index.html');
});

test('hidden and private files answer 404 over HTTP', async () => {
  for (const p of ['/.env', '/%5C.env', '/%2e%65nv', '/server/server.mjs', '/server%5Cserver.mjs', '/package.json', '/test/server.test.mjs']) {
    assert.equal((await get(p)).status, 404, p);
  }
});

test('app pages and files are served with security headers', async () => {
  const r = await get('/index.html');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await get('/')).status, 200);
  assert.equal((await get('/sw.js')).status, 200);
  assert.equal((await get('/manifest.webmanifest')).status, 200);
  assert.match((await get('/js/config.js')).text, /provider: 'ai'/);
});

// ---------- S2: bad URLs never stop the server ----------
test('a stray % answers 400 and the server keeps running', async () => {
  assert.equal((await get('/%')).status, 400);
  assert.equal((await get('/js/%E0%A4%A.js')).status, 400);
  assert.equal((await get('/index.html')).status, 200);
});

// ---------- S3: other websites cannot use the server ----------
test('unknown Host names are refused (DNS rebinding)', async () => {
  assert.equal((await get('/index.html', { Host: 'evil.example' })).status, 403);
  assert.equal((await get('/api/status', { Host: 'evil.example:8787' })).status, 403);
  assert.ok(hostAllowed('192.168.1.20:8787', HOSTS));
  assert.ok(hostAllowed('[::1]:8787', HOSTS));
  assert.ok(!hostAllowed('', HOSTS));
});

test('API calls from another website are refused', async () => {
  assert.equal((await postSkill({ task: 'recipe', input: {} }, { Origin: 'https://evil.example' })).status, 403);
  assert.ok(originAllowed('http://localhost:8787', HOSTS));
  assert.ok(!originAllowed('null', HOSTS));
});

test('text/plain posts (cross-site form trick) are refused', async () => {
  const res = await fetch(base + '/api/skill', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{"task":"recipe","input":{}}' });
  assert.equal(res.status, 415);
});

test('unknown tasks are refused and a schema in the request is ignored', async () => {
  assert.equal((await postSkill({ task: 'writePoem', input: {} })).status, 400);
  assert.equal((await postSkill('{not json')).status, 400);
  assert.equal((await postSkill({ task: 'recipe', input: 'x' })).status, 400);
});

test('only photo requests may be large', async () => {
  const big = 'a'.repeat(40 * 1024);
  assert.equal((await postSkill({ task: 'recipe', input: { name: big } })).status, 413);
  assert.equal((await postSkill({ task: 'photoMeal', input: { hint: 'x'.repeat(7 * 1024 * 1024) } })).status, 413);
});

// ---------- S4: rate limit ----------
test('AI calls are rate limited', async () => {
  const codes = [];
  for (let i = 0; i < 5; i++) {
    const res = await postSkill({ task: 'recipe', input: { name: 'test' } });
    codes.push(res.status);
    await res.text();
  }
  // No key is set, so allowed calls answer 502 (AI unavailable); later ones are paused.
  assert.ok(codes.includes(429), 'expected a 429 in ' + codes.join(','));
  assert.equal(codes[0], 502);
});

test('rate limiter refills over time', () => {
  let t = 0;
  const lim = new RateLimiter(2, () => t);
  assert.equal(lim.take(), 0);
  assert.equal(lim.take(), 0);
  assert.ok(lim.take() > 0);
  t += 30000;
  assert.equal(lim.take(), 0);
});

// ---------- Q2: the service worker caches every app file ----------
test('sw.js lists every app file (run npm run build-sw after adding files)', () => {
  const sw = readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const listed = new Set([...sw.matchAll(/^\s+'([^']+)',?$/gm)].map((m) => m[1]));
  const walk = (dir) => readdirSync(path.join(ROOT, dir)).flatMap((n) => {
    const rel = dir ? dir + '/' + n : n;
    return statSync(path.join(ROOT, rel)).isDirectory() ? walk(rel) : [rel];
  });
  const files = readdirSync(ROOT).filter((n) => /\.(html|webmanifest)$/.test(n))
    .concat(walk('css'), walk('js'), walk('icons'));
  const missing = files.filter((f) => !listed.has(f));
  assert.deepEqual(missing, []);
});

// ---------- Phone access and step sync ----------
test('a phone over plain http only gets the setup and step sync pages', async () => {
  assert.equal((await get('/', {}, phoneBase)).location, '/phone.html');
  assert.equal((await get('/phone.html', {}, phoneBase)).status, 200);
  assert.equal((await get('/sync.html', {}, phoneBase)).status, 200);
  const app = await get('/index.html', {}, phoneBase);
  assert.equal(app.status, 302);
  assert.match(app.location, /^https:\/\/127\.0\.0\.1:8788\/index\.html$/);
  assert.equal((await get('/api/status', {}, phoneBase)).status, 403);
  const ca = await get('/fitbite-ca.crt', {}, phoneBase);
  assert.equal(ca.status, 200);
  assert.equal(ca.headers.get('content-type'), 'application/x-x509-ca-cert');
  const info = JSON.parse((await get('/api/phone', {}, phoneBase)).text);
  assert.equal(info.lan, true);
  assert.equal(info.setupUrls, undefined, 'only the PC gets the addresses');
});

test('step sync: the PC links a code, the phone pushes, the PC pulls', async () => {
  const code = 'abcDEF234567ghjkLMNP';
  const json = (b) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
  assert.equal((await fetch(phoneBase + '/api/sync/hello?code=' + code)).status, 404);
  assert.equal((await fetch(base + '/api/sync/pull', json({ code, name: 'Test' }))).status, 200);
  assert.equal((await fetch(phoneBase + '/api/sync/hello?code=' + code)).status, 200);
  const push = await fetch(phoneBase + '/api/sync/push', json({ code, source: 'Google Fit', entries: [{ date: '2026-12-01', steps: 8123 }, { date: 'bad', steps: 5 }] }));
  assert.equal((await push.json()).saved, 1);
  const pulled = await (await fetch(base + '/api/sync/pull', json({ code, name: 'Test' }))).json();
  assert.equal(pulled.steps['2026-12-01'].steps, 8123);
  assert.equal((await fetch(phoneBase + '/api/sync/pull', json({ code, name: 'Test' }))).status, 403, 'pull is PC only');
  assert.equal((await fetch(phoneBase + '/api/sync/hello?code=__proto__')).status, 404);
});

test('the phone certificate is signed by the FitBite CA and limited to home networks', () => {
  const ca = new crypto.X509Certificate(CERTS.caDer);
  const leaf = new crypto.X509Certificate(CERTS.cert);
  assert.ok(leaf.checkIssued(ca));
  assert.ok(leaf.verify(ca.publicKey));
  assert.equal(leaf.checkIP('192.168.1.20'), '192.168.1.20');
  assert.ok(ca.ca);
  assert.ok(!leaf.ca);
  // A second call reuses the same files.
  assert.equal(ensureCerts(path.join(DATA, 'certs'), ['192.168.1.20']).cert, CERTS.cert);
  assert.notEqual(ensureCerts(path.join(DATA, 'certs'), ['192.168.1.21']).cert, CERTS.cert, 'a new address makes a new certificate');
});
