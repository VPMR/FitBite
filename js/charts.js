/*
 * Tiny SVG charts shared by every page (no libraries).
 *   FitBite.charts.bar(el, points, opts)   points: [{ label, value, state?: 'met'|'over', title? }]
 *   FitBite.charts.line(el, points, opts)  points: [{ label, value|null }]
 * opts: { goal?: number, goalLabel?: string, unit?: string, fmt?: fn, height?: number, labelEvery?: number, min?: number, max?: number }
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  let W = 640;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Draw at the element's real width so labels stay readable in narrow cards.
  function sizeFor(el) { W = Math.max(280, Math.min(1000, Math.round(el.clientWidth || 640))); }

  function frame(points, opts) {
    const H = opts.height || 200;
    const pad = { l: 44, r: 12, t: 16, b: 28 };
    const vals = points.map((p) => p.value).filter((v) => v != null && isFinite(v));
    if (opts.goal != null) vals.push(opts.goal);
    let lo = opts.min != null ? opts.min : 0;
    let hi = opts.max != null ? opts.max : Math.max(1, ...vals);
    if (opts.min == null && opts.fitMin && vals.length) {
      const mn = Math.min(...vals), mx = Math.max(...vals);
      const span = Math.max(1, mx - mn);
      lo = Math.floor(mn - span * 0.25); hi = Math.ceil(mx + span * 0.25);
    }
    if (hi <= lo) hi = lo + 1;
    hi = hi * (opts.fitMin ? 1 : 1.08);
    const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
    const x = (i) => pad.l + (points.length <= 1 ? iw / 2 : (i * iw) / (points.length - 1));
    const y = (v) => pad.t + ih - ((v - lo) / (hi - lo)) * ih;
    return { H, pad, lo, hi, iw, ih, x, y };
  }

  function axes(f, points, opts) {
    const fmt = opts.fmt || ((v) => Math.round(v).toLocaleString());
    let s = '';
    [0, 0.5, 1].forEach((t) => {
      const v = f.lo + (f.hi - f.lo) * t;
      const yy = f.y(v);
      s += '<line x1="' + f.pad.l + '" x2="' + (W - f.pad.r) + '" y1="' + yy + '" y2="' + yy + '" class="ch-grid"/>' +
        '<text x="' + (f.pad.l - 6) + '" y="' + (yy + 4) + '" class="ch-axis" text-anchor="end">' + esc(fmt(v)) + '</text>';
    });
    return s;
  }

  function labels(f, points, opts, xOf) {
    const every = opts.labelEvery || Math.max(1, Math.ceil(points.length / Math.max(4, Math.floor(W / 70))));
    return points.map((p, i) => (i % every === 0 || i === points.length - 1)
      ? '<text x="' + xOf(i) + '" y="' + (f.H - 8) + '" class="ch-axis" text-anchor="middle">' + esc(p.label) + '</text>' : '').join('');
  }

  function goalLine(f, opts) {
    if (opts.goal == null || !isFinite(opts.goal)) return '';
    const yy = f.y(opts.goal);
    return '<line x1="' + f.pad.l + '" x2="' + (W - f.pad.r) + '" y1="' + yy + '" y2="' + yy + '" class="ch-goal"/>' +
      '<text x="' + (W - f.pad.r) + '" y="' + (yy - 5) + '" class="ch-goal-label" text-anchor="end">' + esc(opts.goalLabel || 'Goal') + '</text>';
  }

  function wrap(el, f, inner, summary) {
    el.innerHTML = '<svg class="chart" viewBox="0 0 ' + W + ' ' + f.H + '" role="img" aria-label="' + esc(summary) + '">' + inner + '</svg>';
  }

  function bar(el, points, opts) {
    if (!el) return;
    opts = opts || {};
    sizeFor(el);
    const f = frame(points, opts);
    const slot = f.iw / Math.max(1, points.length);
    const bw = Math.max(3, Math.min(38, slot * 0.7));
    const xOf = (i) => f.pad.l + slot * i + slot / 2;
    const fmt = opts.fmt || ((v) => Math.round(v).toLocaleString());
    let inner = axes(f, points, opts);
    points.forEach((p, i) => {
      if (p.value == null || !(p.value > 0)) return;
      const yy = f.y(p.value);
      inner += '<rect x="' + (xOf(i) - bw / 2) + '" y="' + yy + '" width="' + bw + '" height="' + Math.max(1, f.y(f.lo) - yy) + '" rx="3" class="ch-bar ' + (p.state || '') + '">' +
        '<title>' + esc(p.title || (p.label + ': ' + fmt(p.value) + (opts.unit ? ' ' + opts.unit : ''))) + '</title></rect>';
    });
    inner += goalLine(f, opts) + labels(f, points, opts, xOf);
    wrap(el, f, inner, opts.summary || 'Bar chart');
  }

  function line(el, points, opts) {
    if (!el) return;
    opts = opts || {};
    sizeFor(el);
    const f = frame(points, Object.assign({ fitMin: true }, opts));
    const fmt = opts.fmt || ((v) => Math.round(v).toLocaleString());
    let inner = axes(f, points, Object.assign({}, opts));
    let d = '', pen = false;
    points.forEach((p, i) => {
      if (p.value == null) { pen = opts.connect ? pen : false; return; }
      d += (pen ? 'L' : 'M') + f.x(i).toFixed(1) + ' ' + f.y(p.value).toFixed(1) + ' ';
      pen = true;
    });
    inner += goalLine(f, opts);
    if (d) inner += '<path d="' + d + '" class="ch-line"/>';
    points.forEach((p, i) => {
      if (p.value == null) return;
      inner += '<circle cx="' + f.x(i) + '" cy="' + f.y(p.value) + '" r="3.5" class="ch-dot"><title>' + esc(p.label + ': ' + fmt(p.value) + (opts.unit ? ' ' + opts.unit : '')) + '</title></circle>';
    });
    inner += labels(f, points, opts, f.x);
    if (!points.some((p) => p.value != null)) inner += '<text x="' + W / 2 + '" y="' + f.H / 2 + '" class="ch-axis" text-anchor="middle">No entries yet</text>';
    wrap(el, f, inner, opts.summary || 'Line chart');
  }

  FB.charts = { bar, line };
})();
