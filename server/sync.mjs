/*
 * Phone step sync. Each FitBite profile gets a random sync code (inside the QR code on Habits).
 * The phone sends steps with that code from sync.html; the PC page pulls them every minute.
 * Data is kept in data/step-sync.json next to the app.
 *
 * Routes (all JSON):
 *   GET  /api/sync/hello?code=...   phone: is this code linked? -> { name }
 *   POST /api/sync/push             phone: { code, source?, entries: [{ date, steps }] } or { code, steps, date? }
 *   POST /api/sync/pull             PC only: { code, name } -> { steps: { day: { steps, source, at } }, lastPush }
 *   GET  /api/sync/info             PC only: addresses a phone can use
 *   POST /api/sync/forget           PC only: { code }
 */
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises';
import path from 'node:path';
import { readBody, BodyTooLarge } from './security.mjs';

const CODE_RE = /^[A-Za-z0-9]{16,40}$/;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const cleanSource = (s) => String(s || 'Phone').replace(/[^\w .()&+-]/g, '').trim().slice(0, 40) || 'Phone';

/** True when the request comes from this PC itself (not from a phone on the Wi-Fi). */
export function isLocal(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

// One store per file, shared by the http and https servers.
const stores = new Map();

export function createSync({ dataDir, phoneUrls }) {
  const file = path.join(dataDir, 'step-sync.json');
  if (!stores.has(file)) stores.set(file, { db: null, writing: Promise.resolve(), loading: null });
  const st = stores.get(file);
  let db = null;

  async function load() {
    if (!st.db) {
      if (!st.loading) {
        st.loading = readFile(file, 'utf8').then((t) => JSON.parse(t)).catch(() => null).then((v) => {
          st.db = v && typeof v === 'object' && v.profiles && typeof v.profiles === 'object' ? v : { profiles: {} };
        });
      }
      await st.loading;
    }
    db = st.db;
    return db;
  }
  function save() {
    // Writes are queued so two quick pushes never interleave.
    st.writing = st.writing.then(async () => {
      await mkdir(dataDir, { recursive: true });
      await writeFile(file + '.tmp', JSON.stringify(db, null, 1));
      await rename(file + '.tmp', file);
    }).catch((err) => console.error('[FitBite] could not save step sync data:', err.message));
    return st.writing;
  }
  async function json(req, max) {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw Object.assign(new Error('Send JSON'), { status: 415 });
    let raw;
    try { raw = await readBody(req, max); } catch (err) { throw err instanceof BodyTooLarge ? Object.assign(new Error('Too much data at once'), { status: 413 }) : err; }
    try { const v = JSON.parse(raw || '{}'); if (v && typeof v === 'object') return v; } catch { /* fall through */ }
    throw Object.assign(new Error('Invalid JSON'), { status: 400 });
  }
  const own = (code) => (CODE_RE.test(String(code || '')) && Object.prototype.hasOwnProperty.call(db.profiles, code) ? db.profiles[code] : null);

  return async function handleSync(req, res, url, send) {
    const route = url.pathname.slice('/api/sync/'.length);
    await load();
    try {
      // From the phone (any device on the Wi-Fi).
      if (route === 'hello' && req.method === 'GET') {
        const p = own(url.searchParams.get('code'));
        return p ? send(res, 200, { ok: true, name: p.name }) : send(res, 404, { error: 'This sync link is not active. Open Habits in FitBite on your PC and scan the QR code again.' });
      }
      if (route === 'push' && req.method === 'POST') {
        const body = await json(req, 96 * 1024);
        const p = own(body.code);
        if (!p) return send(res, 404, { error: 'This sync link is not active. Scan the QR code on the PC again.' });
        const list = Array.isArray(body.entries) ? body.entries : [{ date: body.date, steps: body.steps }];
        const source = cleanSource(body.source);
        const now = new Date().toISOString();
        const d = new Date();
        const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        let saved = 0;
        for (const e of list.slice(0, 400)) {
          const date = String((e && e.date) || body.today || today).slice(0, 10);
          const steps = Math.round(Number(e && e.steps));
          if (!DAY_RE.test(date) || !(steps >= 0 && steps <= 100000)) continue;
          p.steps[date] = { steps, source: cleanSource((e && e.source) || source), at: now };
          saved++;
        }
        // Keep about a year of days.
        const days = Object.keys(p.steps).sort();
        days.slice(0, Math.max(0, days.length - 400)).forEach((k) => delete p.steps[k]);
        p.lastPush = now;
        if (saved) await save();
        return send(res, 200, { ok: true, saved, name: p.name });
      }
      // From this PC only.
      if (!isLocal(req)) return send(res, 403, { error: 'Not available from other devices' });
      if (route === 'info' && req.method === 'GET') return send(res, 200, { urls: phoneUrls() });
      if (route === 'pull' && req.method === 'POST') {
        const body = await json(req, 4096);
        const code = String(body.code || '');
        if (!CODE_RE.test(code)) return send(res, 400, { error: 'Bad code' });
        const name = String(body.name || 'FitBite').slice(0, 24);
        let p = own(code);
        if (!p) { p = db.profiles[code] = { name, steps: {}, created: new Date().toISOString() }; await save(); }
        else if (p.name !== name) { p.name = name; await save(); }
        return send(res, 200, { ok: true, steps: p.steps, lastPush: p.lastPush || null });
      }
      if (route === 'forget' && req.method === 'POST') {
        const body = await json(req, 4096);
        if (own(body.code)) { delete db.profiles[body.code]; await save(); }
        return send(res, 200, { ok: true });
      }
      return send(res, 404, { error: 'Unknown sync route' });
    } catch (err) {
      return send(res, err.status || 500, { error: err.status ? err.message : 'Sync failed' });
    }
  };
}
