/*
 * FitBite phone step sync (sync.html). Opened on the phone from the QR code on the Habits page.
 * The sync code arrives in the link (#code) and is remembered on this phone.
 * Sends daily step totals to the FitBite server on the PC: POST /api/sync/push { code, entries: [{ date, steps, source }] }.
 * Export files are read here on the phone; only day totals leave it.
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const MAX_DAYS = 365;
  let code = '';
  let pending = null; // { days: { date: steps }, source }

  function pad(n) { return String(n).padStart(2, '0'); }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  const fmt = (n) => Math.round(n).toLocaleString();
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem('fitbite:phone:' + k); localStorage.setItem('fitbite:phone:' + k, v); } catch (e) { return null; } return null; }
  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    document.querySelector('.toast-host').append(t);
    setTimeout(() => t.remove(), 3500);
  }
  function status(id, html, kind) { $(id).innerHTML = (kind ? '<span class="tag ' + kind + '">' + (kind === 'green' ? 'Sent' : kind === 'warn' ? 'Check' : 'Working') + '</span> ' : '') + html; }

  async function push(entries, source) {
    const r = await fetch('/api/sync/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, source, entries }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'FitBite did not accept the steps (' + r.status + ').');
    return j;
  }

  // ---------- Link check ----------
  async function start() {
    const fromHash = decodeURIComponent((location.hash || '').slice(1));
    if (/^[A-Za-z0-9]{16,40}$/.test(fromHash)) { code = fromHash; store('code', code); }
    else code = store('code') || '';
    const block = (msg) => { $('who').textContent = 'Not linked'; $('blocked-msg').textContent = msg; $('blocked').classList.remove('hidden'); };
    if (!code) return block('This page needs the QR code from FitBite on your PC.');
    try {
      const r = await fetch('/api/sync/hello?code=' + encodeURIComponent(code));
      const j = await r.json().catch(() => ({}));
      if (!r.ok) return block(j.error || 'FitBite on the PC did not recognise this link.');
      $('who').innerHTML = 'Linked to <strong>' + esc(j.name) + '</strong> in FitBite on your PC. Steps you send here show up there within a minute.';
    } catch (e) {
      return block('Could not reach FitBite on your PC. Check that FitBite is running there and this phone is on the same Wi-Fi.');
    }
    $('ready').classList.remove('hidden');
    const url = location.origin + '/api/sync/push';
    $('push-url').textContent = url;
    $('push-url-2').textContent = url;
    $('code-val').textContent = code;
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) { $('ios').open = true; $('m-source').value = 'Apple Health'; }
    else if (/Android/.test(navigator.userAgent)) $('m-source').value = /Samsung|SM-/.test(navigator.userAgent) ? 'Samsung Health' : 'Google Fit';
    const saved = store('source');
    if (saved) $('m-source').value = saved;
  }

  // ---------- Type today's number ----------
  $('m-date').value = dayKey(new Date());
  $('m-date').max = dayKey(new Date());
  $('m-source').addEventListener('change', () => store('source', $('m-source').value));
  $('manual').addEventListener('submit', async (e) => {
    e.preventDefault();
    const steps = Math.round(Number($('m-steps').value));
    if (!(steps >= 0 && steps <= 100000)) { status('m-status', 'Enter a number up to 100,000.', 'warn'); return; }
    const date = $('m-date').value || dayKey(new Date());
    const btn = e.target.querySelector('button');
    btn.disabled = true;
    try {
      await push([{ date, steps }], $('m-source').value);
      status('m-status', fmt(steps) + ' steps sent for ' + (date === dayKey(new Date()) ? 'today' : esc(date)) + '.', 'green');
      $('m-steps').value = '';
    } catch (err) { status('m-status', esc(err.message), 'warn'); }
    btn.disabled = false;
  });

  // ---------- Export files ----------
  // A tiny zip reader: finds the files we want and streams them out without loading the whole zip.
  async function zipEntries(file) {
    const tailLen = Math.min(file.size, 65557);
    const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('This zip file looks damaged.');
    let count = tail.getUint16(eocd + 10, true);
    let cdSize = tail.getUint32(eocd + 12, true);
    let cdOff = tail.getUint32(eocd + 16, true);
    if (cdOff === 0xffffffff || count === 0xffff) { // zip64 (very large exports)
      const loc = eocd - 20;
      if (loc >= 0 && tail.getUint32(loc, true) === 0x07064b50) {
        const z64off = Number(tail.getBigUint64(loc + 8, true));
        const z = new DataView(await file.slice(z64off, z64off + 56).arrayBuffer());
        count = Number(z.getBigUint64(32, true));
        cdSize = Number(z.getBigUint64(40, true));
        cdOff = Number(z.getBigUint64(48, true));
      }
    }
    const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
    const dec = new TextDecoder();
    const out = [];
    let p = 0;
    for (let n = 0; n < count && p + 46 <= cd.byteLength; n++) {
      if (cd.getUint32(p, true) !== 0x02014b50) break;
      const method = cd.getUint16(p + 10, true);
      let comp = cd.getUint32(p + 20, true), size = cd.getUint32(p + 24, true);
      const nameLen = cd.getUint16(p + 28, true), extraLen = cd.getUint16(p + 30, true), commentLen = cd.getUint16(p + 32, true);
      let local = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nameLen));
      let e = p + 46 + nameLen;
      const eEnd = e + extraLen;
      while (e + 4 <= eEnd) {
        const id = cd.getUint16(e, true), len = cd.getUint16(e + 2, true);
        if (id === 1) {
          let q = e + 4;
          if (size === 0xffffffff) { size = Number(cd.getBigUint64(q, true)); q += 8; }
          if (comp === 0xffffffff) { comp = Number(cd.getBigUint64(q, true)); q += 8; }
          if (local === 0xffffffff) { local = Number(cd.getBigUint64(q, true)); }
        }
        e += 4 + len;
      }
      out.push({ name, method, comp, size, local });
      p = eEnd + commentLen;
    }
    return out;
  }
  async function entryText(file, ent) {
    const h = new DataView(await file.slice(ent.local, ent.local + 30).arrayBuffer());
    const start = ent.local + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    let s = file.slice(start, start + ent.comp).stream();
    if (ent.method === 8) {
      if (!('DecompressionStream' in window)) throw new Error('This browser cannot open zip files. Unzip it first and choose the file inside.');
      s = s.pipeThrough(new DecompressionStream('deflate-raw'));
    } else if (ent.method !== 0) throw new Error('This zip uses a compression FitBite cannot read. Unzip it first.');
    return s.pipeThrough(new TextDecoderStream());
  }
  function fileText(file) { return file.stream().pipeThrough(new TextDecoderStream()); }
  async function readAll(stream) { let t = ''; const r = stream.getReader(); for (;;) { const { done, value } = await r.read(); if (done) return t; t += value; } }

  // Apple Health export.xml: read as a stream (it can be very large). Steps are summed per source per day;
  // the busiest source wins each day so iPhone and Watch are not counted twice.
  async function parseApple(stream, onProgress) {
    const perDay = {};
    const re = /<Record type="HKQuantityTypeIdentifierStepCount"[^>]*>/g;
    const attr = (tag, name) => { const m = tag.match(new RegExp('\\s' + name + '="([^"]*)"')); return m ? m[1] : ''; };
    const reader = stream.getReader();
    let buf = '', read = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (value) { buf += value; read += value.length; }
      const cut = done ? buf.length : buf.lastIndexOf('<');
      const part = buf.slice(0, cut);
      buf = buf.slice(cut);
      if (part.indexOf('StepCount') >= 0) {
        let m;
        re.lastIndex = 0;
        while ((m = re.exec(part))) {
          const tag = m[0];
          const day = attr(tag, 'startDate').slice(0, 10);
          const v = Number(attr(tag, 'value'));
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(v > 0)) continue;
          const src = attr(tag, 'sourceName') || 'x';
          const d = perDay[day] || (perDay[day] = {});
          d[src] = (d[src] || 0) + v;
        }
      }
      if (onProgress) onProgress(read);
      if (done) break;
    }
    const days = {};
    Object.keys(perDay).forEach((k) => { days[k] = Math.max.apply(null, Object.values(perDay[k])); });
    return days;
  }

  function splitCsv(line) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',' || ch === ';' || ch === '\t') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((x) => x.trim());
  }
  /** Turn a date cell into yyyy-mm-dd, and say whether it carried a time of day. */
  function toDay(v) {
    v = String(v || '').trim();
    if (/^\d{11,13}$/.test(v)) { const d = new Date(Number(v)); const mid = d.getUTCHours() === 0 && d.getUTCMinutes() === 0; return { day: mid ? d.toISOString().slice(0, 10) : dayKey(d), timed: !mid }; }
    let m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(.*)$/);
    if (m) return { day: m[1] + '-' + pad(m[2]) + '-' + pad(m[3]), timed: /\d:\d/.test(m[4]) && !/^[ T]?00:00(:00)?/.test(m[4].trim()) };
    m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})(.*)$/); // month/day/year (Fitbit, US apps); day/month when the first number is over 12
    if (m) {
      let a = Number(m[1]), b = Number(m[2]);
      const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
      if (a > 12) { const t = a; a = b; b = t; }
      return { day: y + '-' + pad(a) + '-' + pad(b), timed: /\d:\d/.test(m[4]) && !/^[ T]?00:00(:00)?/.test(m[4].trim()) };
    }
    const d = new Date(v);
    return isNaN(d) ? null : { day: dayKey(d), timed: true };
  }
  function addDays(days, rows, sum) {
    rows.forEach(([day, n]) => { days[day] = sum ? (days[day] || 0) + n : Math.max(days[day] || 0, n); });
  }

  // Any CSV with a date column and a steps column (Google Fit daily metrics, Samsung step_daily_trend, others).
  function parseCsv(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    const short = (h) => h.toLowerCase().replace(/^.*\./, '').replace(/[^a-z_ ]/g, '').trim();
    for (let hi = 0; hi < Math.min(4, lines.length); hi++) {
      const head = splitCsv(lines[hi]).map(short);
      const stepCol = ['step count', 'steps', 'total steps', 'step_count', 'stepcount', 'count', 'value'].map((n) => head.indexOf(n)).find((i) => i >= 0);
      const dateCol = ['date', 'day_time', 'day', 'start time', 'start_time', 'starttime', 'datetime', 'timestamp', 'time', 'start'].map((n) => head.indexOf(n)).find((i) => i >= 0);
      if (stepCol == null || dateCol == null) continue;
      const srcCol = head.indexOf('source_type');
      let rows = lines.slice(hi + 1).map(splitCsv);
      if (srcCol >= 0 && rows.some((r) => r[srcCol] === '-2')) rows = rows.filter((r) => r[srcCol] === '-2'); // Samsung: all devices combined
      let timed = false;
      const out = [];
      rows.forEach((r) => {
        const d = toDay(r[dateCol]);
        const n = Number(String(r[stepCol] || '').replace(/[, ]/g, ''));
        if (!d || !(n >= 0) || r[stepCol] === '') return;
        if (d.timed) timed = true;
        out.push([d.day, n]);
      });
      if (!out.length) continue;
      const days = {};
      addDays(days, out, timed); // timed rows are parts of a day, so add them up
      return days;
    }
    return null;
  }

  // Fitbit steps-YYYY-MM-DD.json ([{ dateTime, value }] by the minute) or a simple [{ date, steps }] list.
  function parseJson(text) {
    let j;
    try { j = JSON.parse(text); } catch (e) { return null; }
    if (!Array.isArray(j)) j = j && (j['activities-steps'] || j.steps || j.data || j.entries);
    if (!Array.isArray(j)) return null;
    const out = []; let timed = false;
    j.forEach((r) => {
      if (!r || typeof r !== 'object') return;
      const d = toDay(r.dateTime || r.date || r.day || r.startTime);
      const n = Number(r.value != null ? r.value : r.steps != null ? r.steps : r.count);
      if (!d || !(n >= 0)) return;
      if (d.timed) timed = true;
      out.push([d.day, n]);
    });
    if (!out.length) return null;
    const days = {};
    addDays(days, out, timed || /dateTime/.test(text.slice(0, 200)));
    return days;
  }

  function guessSource(name) {
    const n = name.toLowerCase();
    if (n.indexOf('export') >= 0 && /\.(zip|xml)$/.test(n)) return 'Apple Health';
    if (n.indexOf('samsung') >= 0 || n.indexOf('shealth') >= 0) return 'Samsung Health';
    if (n.indexOf('daily activity metrics') >= 0 || n.indexOf('takeout') >= 0) return 'Google Fit';
    if (/^steps-\d/.test(n.split('/').pop())) return 'Fitbit';
    return $('m-source').value || 'Phone';
  }

  async function readOne(file, progress) {
    const name = file.name.toLowerCase();
    if (name.endsWith('.zip')) {
      const ents = (await zipEntries(file)).filter((e) => !e.name.endsWith('/'));
      const pick = (test) => ents.filter((e) => test(e.name.toLowerCase()));
      const apple = pick((n) => /(^|\/)export\.xml$/.test(n));
      if (apple.length) return { days: await parseApple(await entryText(file, apple[0]), progress), source: 'Apple Health' };
      const lists = [
        [pick((n) => n.endsWith('daily activity metrics.csv')), 'Google Fit'],
        [pick((n) => n.indexOf('step_daily_trend') >= 0 && n.endsWith('.csv')), 'Samsung Health'],
        [pick((n) => /(^|\/)steps-\d{4}-\d{2}-\d{2}\.json$/.test(n)), 'Fitbit']
      ];
      for (const [list, source] of lists) {
        if (!list.length) continue;
        const days = {};
        for (const ent of list) {
          const text = await readAll(await entryText(file, ent));
          const d = ent.name.endsWith('.json') ? parseJson(text) : parseCsv(text);
          if (d) Object.keys(d).forEach((k) => { days[k] = (days[k] || 0) + d[k]; });
        }
        if (Object.keys(days).length) return { days, source };
      }
      throw new Error('No step data found in this zip. Try choosing the steps file inside it.');
    }
    if (name.endsWith('.xml')) return { days: await parseApple(fileText(file), progress), source: 'Apple Health' };
    const text = await readAll(fileText(file));
    const days = name.endsWith('.json') ? parseJson(text) : (parseCsv(text) || parseJson(text));
    if (!days || !Object.keys(days).length) throw new Error('No step data found in ' + file.name + '. It needs a date column and a steps column.');
    return { days, source: guessSource(file.name) };
  }

  $('file').addEventListener('change', async (e) => {
    const files = Array.from(e.target.files || []);
    $('f-send').classList.add('hidden');
    pending = null;
    if (!files.length) return;
    const total = files.reduce((a, f) => a + f.size, 0);
    status('f-status', 'Reading ' + esc(files.length === 1 ? files[0].name : files.length + ' files') + '...', 'blue');
    try {
      const days = {}; let source = null;
      for (const f of files) {
        const r = await readOne(f, (n) => { if (total > 5e6) status('f-status', 'Reading... ' + Math.min(99, Math.round((n / total) * 100)) + '%', 'blue'); });
        Object.keys(r.days).forEach((k) => { days[k] = (days[k] || 0) + r.days[k]; });
        source = source || r.source;
      }
      const today = dayKey(new Date());
      const keys = Object.keys(days).filter((k) => k <= today && days[k] <= 100000).sort().slice(-MAX_DAYS);
      if (!keys.length) throw new Error('No step days found in that file.');
      pending = { entries: keys.map((k) => ({ date: k, steps: Math.round(days[k]) })), source };
      const last = pending.entries[pending.entries.length - 1];
      status('f-status', 'Found <strong>' + keys.length + ' day' + (keys.length === 1 ? '' : 's') + '</strong> from ' + esc(source) + ', ' + esc(keys[0]) + ' to ' + esc(keys[keys.length - 1]) +
        '. Latest: ' + fmt(last.steps) + ' steps.' + (Object.keys(days).length > MAX_DAYS ? ' Only the most recent ' + MAX_DAYS + ' days are sent.' : ''));
      $('f-send').classList.remove('hidden');
    } catch (err) {
      status('f-status', esc(err.message || 'Could not read that file.'), 'warn');
    }
  });
  $('f-send').addEventListener('click', async (e) => {
    if (!pending) return;
    e.target.disabled = true;
    try {
      const r = await push(pending.entries, pending.source);
      status('f-status', fmt(r.saved) + ' days sent to FitBite.', 'green');
      $('f-send').classList.add('hidden');
      pending = null;
      $('file').value = '';
    } catch (err) { status('f-status', esc(err.message), 'warn'); }
    e.target.disabled = false;
  });

  document.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
    const text = $(b.dataset.copy).textContent;
    try { await navigator.clipboard.writeText(text); toast('Copied.'); }
    catch (e) { const r = document.createRange(); r.selectNodeContents($(b.dataset.copy)); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('Selected. Use Copy from the menu.'); }
  }));

  start();
})();
