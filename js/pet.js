/*
 * Companion: a plant, tree or pet drawn in SVG (line and shape art, no emojis).
 * It grows smoothly with every bit of progress: growth is a number from 0 to 6, and the
 * drawing is interpolated between stages, so half a water goal already shows.
 * Health makes it droop and fade. State comes from FitBite.data.pet.state().
 */
(function () {
  'use strict';
  const FB = window.FitBite;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * clamp(t, 0, 1);
  const ramp = (g, from, to) => clamp((g - from) / (to - from), 0, 1); // 0 before from, 1 after to
  const n1 = (v) => Math.round(v * 10) / 10;
  const fmt = (v) => String(n1(v));

  function moodOf(health) { return health >= 70 ? 'thriving' : health >= 40 ? 'okay' : 'wilting'; }
  function leafColour(health, base) {
    return health >= 70 ? (base || 'var(--pet-leaf)') : health >= 40 ? 'var(--pet-leaf-ok)' : 'var(--pet-leaf-wilt)';
  }

  /** Eyes, mouth and blush for any face. sleepy draws closed eyes. */
  function face(cx, cy, mood, s, colour, sleepy) {
    s = s || 1;
    const c = colour || 'var(--pet-face)';
    const dx = 14 * s, r = 3.2 * s;
    let g = '';
    if (sleepy || mood === 'thriving') {
      const up = sleepy ? 1 : -1; // closed curves: down for asleep, up for happy
      g += '<path d="M' + (cx - dx - 4 * s) + ' ' + cy + ' q' + (4 * s) + ' ' + (up * 4 * s) + ' ' + (8 * s) + ' 0" stroke="' + c + '" stroke-width="' + (2.2 * s) + '" fill="none" stroke-linecap="round"/>' +
        '<path d="M' + (cx + dx - 4 * s) + ' ' + cy + ' q' + (4 * s) + ' ' + (up * 4 * s) + ' ' + (8 * s) + ' 0" stroke="' + c + '" stroke-width="' + (2.2 * s) + '" fill="none" stroke-linecap="round"/>';
    } else {
      g += '<circle cx="' + (cx - dx) + '" cy="' + cy + '" r="' + r + '" fill="' + c + '"/><circle cx="' + (cx + dx) + '" cy="' + cy + '" r="' + r + '" fill="' + c + '"/>';
    }
    const my = cy + 10 * s;
    const mouth = sleepy ? 'M' + (cx - 3 * s) + ' ' + my + ' h' + (6 * s)
      : mood === 'thriving' ? 'M' + (cx - 9 * s) + ' ' + (my - 1 * s) + ' q' + (9 * s) + ' ' + (7 * s) + ' ' + (18 * s) + ' 0'
        : mood === 'okay' ? 'M' + (cx - 8 * s) + ' ' + (my + 1 * s) + ' h' + (16 * s)
          : 'M' + (cx - 9 * s) + ' ' + (my + 4 * s) + ' q' + (9 * s) + ' ' + (-6 * s) + ' ' + (18 * s) + ' 0';
    g += '<path d="' + mouth + '" stroke="' + c + '" stroke-width="' + (2.2 * s) + '" fill="none" stroke-linecap="round"/>';
    if (mood === 'thriving' && !sleepy) g += '<circle cx="' + (cx - dx - 7 * s) + '" cy="' + (cy + 8 * s) + '" r="' + (3.6 * s) + '" fill="var(--pet-blush)"/><circle cx="' + (cx + dx + 7 * s) + '" cy="' + (cy + 8 * s) + '" r="' + (3.6 * s) + '" fill="var(--pet-blush)"/>';
    return g;
  }

  /** Pot with a face (all plants and trees). */
  function pot(mood) {
    return '<path d="M58 150 h84 l-9 58 a6 6 0 0 1 -6 5 h-54 a6 6 0 0 1 -6 -5 z" fill="var(--pet-pot)"/>' +
      '<rect x="52" y="143" width="96" height="14" rx="4" fill="var(--pet-rim)"/>' + face(100, 175, mood, 1);
  }
  function seed(g) {
    if (g >= 1) return '';
    return '<ellipse cx="100" cy="139" rx="9" ry="6" fill="var(--pet-seed)" opacity="' + n1(1 - g * 0.6) + '"/>';
  }
  /** A leaf attached to the stem at (sx, sy), pointing to side (-1 left, 1 right), rotated around the stem. */
  function leafAt(sx, sy, size, side, angle, fill, opacity) {
    return '<ellipse cx="' + n1(sx + side * size * 0.8) + '" cy="' + n1(sy) + '" rx="' + n1(size) + '" ry="' + n1(size * 0.42) + '" fill="' + fill + '" transform="rotate(' + n1(angle) + ' ' + n1(sx) + ' ' + n1(sy) + ')" opacity="' + n1(opacity) + '"/>';
  }
  function blossom(x, y, r, petal, centre) {
    let g = '';
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      g += '<circle cx="' + n1(x + Math.cos(a) * r * 1.3) + '" cy="' + n1(y + Math.sin(a) * r * 1.3) + '" r="' + n1(r) + '" fill="' + petal + '"/>';
    }
    return g + '<circle cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(r * 0.8) + '" fill="' + centre + '"/>';
  }

  // ---------------- Plants ----------------
  // Stem height, leaves and flowers for each whole stage; the drawing blends between them.
  const BASIL = [
    { h: 4, leaves: 0, flowers: 0 }, { h: 26, leaves: 2, flowers: 0 }, { h: 50, leaves: 4, flowers: 0 }, { h: 74, leaves: 6, flowers: 0 },
    { h: 92, leaves: 8, flowers: 0 }, { h: 104, leaves: 9, flowers: 1 }, { h: 116, leaves: 10, flowers: 3 }
  ];
  function basil(g, health, droop) {
    const st = Math.min(5, Math.floor(g)), f = g - st;
    const a = BASIL[st], b = BASIL[st + 1];
    const h = lerp(a.h, b.h, f), leavesF = lerp(a.leaves, b.leaves, f), flowersF = lerp(a.flowers, b.flowers, f);
    const leaf = leafColour(health);
    const baseY = 150, cx = 100;
    const topX = cx + droop * 18, topY = baseY - h + droop * h * 0.12;
    let s = seed(g);
    if (h > 6) s += '<path d="M' + cx + ' ' + baseY + ' Q ' + (cx - 4) + ' ' + n1(baseY - h * 0.55) + ' ' + n1(topX) + ' ' + n1(topY) + '" stroke="' + leaf + '" stroke-width="4" fill="none" stroke-linecap="round"/>';
    else if (g > 0.05) s += '<path d="M100 141 q2 ' + n1(-3 - g * 6) + ' ' + n1(4 + g * 4) + ' ' + n1(-4 - g * 4) + '" stroke="var(--pet-leaf)" stroke-width="2" fill="none" stroke-linecap="round"/>';
    const n = Math.ceil(leavesF - 0.001);
    for (let i = 0; i < n; i++) {
      const grow = clamp(leavesF - i, 0, 1); // the newest leaf unfurls as you make progress
      const t = (i + 1) / (Math.max(leavesF, 1) + 1);
      const side = i % 2 === 0 ? -1 : 1;
      const lx = cx + (topX - cx) * t * t, ly = baseY - (baseY - topY) * t;
      const size = (13 + (1 - Math.abs(t - 0.5)) * 6) * (0.35 + 0.65 * grow);
      s += leafAt(lx, ly, size, side, side * (-35 + droop * 75), leaf, 0.85 + 0.15 * (1 - droop));
    }
    const spots = [[topX, topY], [topX - 26, topY + 26], [topX + 26, topY + 34]];
    for (let i = 0; i < Math.ceil(flowersF - 0.001); i++) {
      const grow = clamp(flowersF - i, 0, 1);
      s += blossom(spots[i][0], spots[i][1], 2 + 3.5 * grow, droop > 0.5 ? 'var(--pet-petal-wilt)' : 'var(--pet-petal)', 'var(--pet-center)');
    }
    return s;
  }

  function cactus(g, health, droop) {
    const col = leafColour(health, 'var(--pet-cactus)');
    const H = lerp(6, 92, g / 6), w = lerp(12, 34, g / 6);
    const top = 150 - H;
    let s = seed(g * 1.4);
    const tilt = droop * 9;
    s += '<g transform="rotate(' + n1(tilt) + ' 100 150)">';
    // arms grow out once the body is tall enough
    const arm1 = ramp(g, 2.4, 3.6), arm2 = ramp(g, 3.4, 4.6);
    const aw = n1(w * 0.55);
    if (arm1 > 0) {
      const y = n1(150 - H * 0.42);
      s += '<path d="M100 ' + y + ' h' + n1(-w * 0.5 - 10) + ' v' + n1(-6 - 26 * arm1) + '" stroke="' + col + '" stroke-width="' + aw + '" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    if (arm2 > 0) {
      const y = n1(150 - H * 0.62);
      s += '<path d="M100 ' + y + ' h' + n1(w * 0.5 + 9) + ' v' + n1(-5 - 20 * arm2) + '" stroke="' + col + '" stroke-width="' + aw + '" fill="none" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    s += '<rect x="' + n1(100 - w / 2) + '" y="' + n1(top) + '" width="' + n1(w) + '" height="' + n1(H + 4) + '" rx="' + n1(w / 2) + '" fill="' + col + '"/>';
    if (H > 22) {
      s += '<path d="M' + n1(100 - w * 0.18) + ' ' + n1(top + 8) + ' V148 M' + n1(100 + w * 0.18) + ' ' + n1(top + 8) + ' V148" stroke="var(--pet-rib)" stroke-width="1.6" stroke-linecap="round"/>';
      for (let y = top + 12; y < 142; y += 13) {
        s += '<path d="M' + n1(100 - w / 2) + ' ' + n1(y) + ' l-5 -2 M' + n1(100 + w / 2) + ' ' + n1(y + 6) + ' l5 -2" stroke="var(--pet-spine)" stroke-width="1.3" stroke-linecap="round"/>';
      }
    }
    const fl = ramp(g, 4.4, 5.4), fl2 = ramp(g, 5.4, 6);
    if (fl > 0) s += blossom(100, top + 1, 2 + 4 * fl, droop > 0.5 ? 'var(--pet-petal-wilt)' : 'var(--pet-bloom)', 'var(--pet-petal)');
    if (fl2 > 0) s += blossom(n1(100 - w * 0.5 - 10), n1(150 - H * 0.42 - 32), 1.5 + 3 * fl2, 'var(--pet-bloom)', 'var(--pet-petal)');
    return s + '</g>';
  }

  function sunflower(g, health, droop) {
    const leaf = leafColour(health);
    const h = lerp(4, 122, g / 6);
    const topX = 100 + droop * 22, topY = 150 - h + droop * 14;
    let s = seed(g);
    if (h > 6) s += '<path d="M100 150 Q 96 ' + n1(150 - h * 0.5) + ' ' + n1(topX) + ' ' + n1(topY) + '" stroke="' + leaf + '" stroke-width="5" fill="none" stroke-linecap="round"/>';
    const leavesF = lerp(0, 6, g / 4.5);
    for (let i = 0; i < Math.ceil(leavesF - 0.001); i++) {
      const grow = clamp(leavesF - i, 0, 1);
      const t = 0.18 + i * 0.13;
      const side = i % 2 === 0 ? -1 : 1;
      const lx = 100 + (topX - 100) * t * t, ly = 150 - (150 - topY) * t;
      const size = (11 + (5 - i) * 1.6) * (0.35 + 0.65 * grow);
      s += leafAt(lx, ly, size, side, side * (-25 + droop * 70), leaf, 0.95);
    }
    const bud = ramp(g, 3.2, 4.4), open = ramp(g, 4.4, 5.6), extra = ramp(g, 5.6, 6);
    if (bud > 0 && open === 0) s += '<circle cx="' + n1(topX) + '" cy="' + n1(topY) + '" r="' + n1(3 + 6 * bud) + '" fill="' + leaf + '"/>';
    if (open > 0) {
      const r = 8 + 7 * open, pl = 6 + 9 * open;
      const petal = droop > 0.5 ? 'var(--pet-petal-wilt)' : 'var(--pet-petal)';
      for (let p = 0; p < 14; p++) {
        const a = (p / 14) * 360;
        s += '<ellipse cx="' + n1(topX) + '" cy="' + n1(topY - r - pl * 0.45) + '" rx="' + n1(3 + 1.6 * open) + '" ry="' + n1(pl * 0.6) + '" fill="' + petal + '" transform="rotate(' + n1(a) + ' ' + n1(topX) + ' ' + n1(topY) + ')"/>';
      }
      s += '<circle cx="' + n1(topX) + '" cy="' + n1(topY) + '" r="' + n1(r) + '" fill="var(--pet-seed)"/>';
      for (let d = 0; d < 6; d++) s += '<circle cx="' + n1(topX + Math.cos(d) * r * 0.5) + '" cy="' + n1(topY + Math.sin(d) * r * 0.5) + '" r="1.4" fill="var(--pet-petal)" opacity=".7"/>';
    }
    if (extra > 0) s += blossom(n1(100 + (topX - 100) * 0.3 - 26), n1(150 - h * 0.55), 2 + 3 * extra, 'var(--pet-petal)', 'var(--pet-seed)');
    return s;
  }

  function bonsai(g, health, droop) {
    const leaf = leafColour(health, 'var(--pet-tree)');
    const H = lerp(4, 84, g / 6), tw = lerp(2.5, 12, g / 6);
    let s = seed(g);
    if (H > 6) {
      // S-shaped trunk that thickens with age
      s += '<path d="M100 150 C ' + n1(100 - H * 0.35) + ' ' + n1(150 - H * 0.35) + ' ' + n1(100 + H * 0.35) + ' ' + n1(150 - H * 0.6) + ' ' + n1(100 - H * 0.05) + ' ' + n1(150 - H) + '" stroke="var(--pet-bark)" stroke-width="' + n1(tw) + '" fill="none" stroke-linecap="round"/>';
    } else if (g > 0.05) {
      s += '<path d="M100 141 q1 ' + n1(-3 - g * 6) + ' ' + n1(3 + g * 3) + ' ' + n1(-5 - g * 4) + '" stroke="var(--pet-leaf)" stroke-width="2" fill="none" stroke-linecap="round"/>';
    }
    const topX = 100 - H * 0.05, topY = 150 - H;
    const pads = [
      [topX, topY - 4, 1, 0.6], [topX - H * 0.42, 150 - H * 0.55, 1.6, 0.55], [topX + H * 0.44, 150 - H * 0.72, 2.6, 0.5], [topX + H * 0.12, topY - 14, 3.6, 0.45]
    ];
    pads.forEach(([x, y, at, k]) => {
      const p = ramp(g, at - 0.9, at + 0.4);
      if (p <= 0) return;
      const rx = (10 + H * k * 0.55) * p, ry = rx * 0.5;
      s += '<ellipse cx="' + n1(x) + '" cy="' + n1(y + droop * 6) + '" rx="' + n1(rx) + '" ry="' + n1(ry) + '" fill="' + leaf + '"/>' +
        '<ellipse cx="' + n1(x - rx * 0.25) + '" cy="' + n1(y - ry * 0.3 + droop * 6) + '" rx="' + n1(rx * 0.55) + '" ry="' + n1(ry * 0.5) + '" fill="var(--pet-highlight)" opacity=".35"/>';
    });
    const bl = lerp(0, 9, ramp(g, 4.6, 6));
    for (let i = 0; i < Math.floor(bl); i++) {
      const pad = pads[i % 4];
      const x = pad[0] + Math.cos(i * 2.3) * (8 + H * 0.12), y = pad[1] + Math.sin(i * 1.7) * 5;
      s += '<circle cx="' + n1(x) + '" cy="' + n1(y) + '" r="2.6" fill="var(--pet-blossom)"/>';
    }
    return s;
  }

  function mango(g, health, droop) {
    const leaf = leafColour(health, 'var(--pet-tree)');
    const H = lerp(4, 76, g / 6), tw = lerp(2.5, 13, g / 6);
    let s = seed(g);
    if (H > 6) s += '<path d="M100 150 L100 ' + n1(150 - H) + '" stroke="var(--pet-bark)" stroke-width="' + n1(tw) + '" stroke-linecap="round"/>';
    if (g >= 1.4) s += '<path d="M100 ' + n1(150 - H * 0.6) + ' l' + n1(-H * 0.25) + ' ' + n1(-H * 0.25) + ' M100 ' + n1(150 - H * 0.7) + ' l' + n1(H * 0.22) + ' ' + n1(-H * 0.28) + '" stroke="var(--pet-bark)" stroke-width="' + n1(tw * 0.5) + '" stroke-linecap="round"/>';
    if (g < 1.6) {
      // sapling: a pair of leaves that unfurl
      const k = ramp(g, 0.1, 1.6);
      if (k > 0) s += leafAt(100, 150 - H, 6 + 8 * k, -1, 30, leaf, 1) + leafAt(100, 150 - H - 2, 6 + 8 * k, 1, -30, leaf, 1);
    }
    const c = ramp(g, 1, 6);
    if (c > 0) {
      const r = 16 + 34 * c, cy = 150 - H - r * 0.35 + droop * 8;
      s += '<circle cx="' + n1(100 - r * 0.55) + '" cy="' + n1(cy + r * 0.2) + '" r="' + n1(r * 0.62) + '" fill="' + leaf + '"/>' +
        '<circle cx="' + n1(100 + r * 0.55) + '" cy="' + n1(cy + r * 0.2) + '" r="' + n1(r * 0.62) + '" fill="' + leaf + '"/>' +
        '<circle cx="100" cy="' + n1(cy - r * 0.15) + '" r="' + n1(r * 0.72) + '" fill="' + leaf + '"/>' +
        '<circle cx="' + n1(100 - r * 0.25) + '" cy="' + n1(cy - r * 0.35) + '" r="' + n1(r * 0.3) + '" fill="var(--pet-highlight)" opacity=".3"/>';
      const flowers = ramp(g, 4.4, 5.2), fruit = lerp(0, 6, ramp(g, 5.1, 6));
      if (flowers > 0 && fruit < 1) for (let i = 0; i < 5; i++) s += '<circle cx="' + n1(100 + Math.cos(i * 1.3) * r * 0.6) + '" cy="' + n1(cy + Math.sin(i * 1.3) * r * 0.4) + '" r="' + n1(1.5 + 1.5 * flowers) + '" fill="var(--pet-petal)"/>';
      for (let i = 0; i < Math.floor(fruit); i++) {
        const x = 100 + Math.cos(i * 1.9 + 0.4) * r * 0.62, y = cy + r * 0.25 + Math.sin(i * 1.9) * r * 0.25;
        s += '<path d="M' + n1(x) + ' ' + n1(y - 6) + ' v-3" stroke="var(--pet-bark)" stroke-width="1.4"/><ellipse cx="' + n1(x) + '" cy="' + n1(y + 2) + '" rx="5" ry="7" fill="var(--pet-mango)"/>';
      }
    }
    return s;
  }

  // ---------------- Pets ----------------
  /** Pets get bigger with growth: scale around their feet. */
  function grow(g, inner) {
    const sc = n1(lerp(0.55, 1, g / 6) * 100) / 100;
    return '<g transform="translate(100 196) scale(' + sc + ') translate(-100 -196)">' + inner + '</g>';
  }
  function cushion() { return '<ellipse cx="100" cy="200" rx="66" ry="11" fill="var(--pet-cushion)"/>'; }

  function kitten(g, health, droop, mood) {
    const fur = 'var(--pet-fur)', dark = 'var(--pet-fur-dark)';
    const sleepy = g < 1;
    const tail = lerp(16, 46, g / 6);
    const headY = 112 + droop * 8;
    let s = '';
    s += '<path d="M134 178 q' + n1(tail * 0.6) + ' -4 ' + n1(tail * 0.5) + ' ' + n1(-tail) + '" stroke="' + fur + '" stroke-width="9" fill="none" stroke-linecap="round"/>';
    s += '<ellipse cx="100" cy="170" rx="40" ry="28" fill="' + fur + '"/>';
    s += '<ellipse cx="80" cy="194" rx="10" ry="6" fill="' + fur + '"/><ellipse cx="120" cy="194" rx="10" ry="6" fill="' + fur + '"/>';
    const ear = droop * 8;
    s += '<path d="M74 ' + (headY - 14) + ' L' + n1(70 - ear) + ' ' + n1(headY - 44 + ear * 2) + ' L96 ' + (headY - 26) + ' Z" fill="' + fur + '"/>' +
      '<path d="M126 ' + (headY - 14) + ' L' + n1(130 + ear) + ' ' + n1(headY - 44 + ear * 2) + ' L104 ' + (headY - 26) + ' Z" fill="' + fur + '"/>' +
      '<path d="M78 ' + (headY - 20) + ' L' + n1(75 - ear) + ' ' + n1(headY - 36 + ear * 2) + ' L90 ' + (headY - 26) + ' Z" fill="var(--pet-blush)"/>' +
      '<path d="M122 ' + (headY - 20) + ' L' + n1(125 + ear) + ' ' + n1(headY - 36 + ear * 2) + ' L110 ' + (headY - 26) + ' Z" fill="var(--pet-blush)"/>';
    s += '<circle cx="100" cy="' + headY + '" r="32" fill="' + fur + '"/>';
    if (g >= 1.5) {
      const o = n1(ramp(g, 1.5, 2.5));
      s += '<path d="M92 ' + (headY - 30) + ' l2 9 M100 ' + (headY - 32) + ' v10 M108 ' + (headY - 30) + ' l-2 9" stroke="' + dark + '" stroke-width="3" stroke-linecap="round" opacity="' + o + '"/>' +
        '<path d="M80 160 q4 8 0 16 M120 160 q-4 8 0 16" stroke="' + dark + '" stroke-width="3" fill="none" stroke-linecap="round" opacity="' + o + '"/>';
    }
    s += face(100, headY + 2, mood, 0.95, 'var(--pet-ink)', sleepy);
    s += '<path d="M97 ' + (headY + 6) + ' h6 l-3 3 z" fill="var(--pet-blush)"/>';
    s += '<path d="M66 ' + (headY + 6) + ' h-14 M66 ' + (headY + 11) + ' l-13 4 M134 ' + (headY + 6) + ' h14 M134 ' + (headY + 11) + ' l13 4" stroke="var(--pet-ink)" stroke-width="1.2" stroke-linecap="round" opacity=".55"/>';
    const collar = ramp(g, 3.5, 4.3);
    if (collar > 0) s += '<path d="M76 ' + (headY + 26) + ' q24 12 48 0" stroke="var(--pet-pot)" stroke-width="5" fill="none" stroke-linecap="round" opacity="' + n1(collar) + '"/><circle cx="100" cy="' + (headY + 34) + '" r="' + n1(2 + 3 * collar) + '" fill="var(--pet-rim)"/>';
    const crown = ramp(g, 5.4, 6);
    if (crown > 0) s += '<path d="M86 ' + (headY - 30) + ' l4 -12 6 8 4 -12 4 12 6 -8 4 12 z" fill="var(--pet-rim)" opacity="' + n1(crown) + '"/>';
    return cushion() + grow(g, s);
  }

  function turtle(g, health, droop, mood) {
    if (g < 1) {
      // Egg that cracks as you make progress
      let s = cushion() + '<ellipse cx="100" cy="168" rx="28" ry="34" fill="var(--pet-egg)"/>' +
        '<ellipse cx="90" cy="156" rx="6" ry="9" fill="#fff" opacity=".35"/>' +
        '<circle cx="110" cy="176" r="3" fill="var(--pet-shell)" opacity=".5"/><circle cx="94" cy="186" r="2.4" fill="var(--pet-shell)" opacity=".5"/>';
      const crack = ramp(g, 0.2, 0.9);
      if (crack > 0) s += '<path d="M' + n1(76 + (1 - crack) * 20) + ' 164 l6 -6 6 6 6 -6 6 6 6 -6 6 6" stroke="var(--pet-seed)" stroke-width="2" fill="none" stroke-linejoin="round" opacity="' + n1(crack) + '"/>';
      return s;
    }
    const shell = 'var(--pet-shell)', skin = 'var(--pet-skin)';
    const headY = 166 + droop * 10;
    let s = '';
    s += '<ellipse cx="66" cy="190" rx="10" ry="7" fill="' + skin + '"/><ellipse cx="134" cy="190" rx="10" ry="7" fill="' + skin + '"/>';
    s += '<path d="M48 178 l-10 4 10 2" fill="' + skin + '"/>';
    s += '<circle cx="156" cy="' + headY + '" r="17" fill="' + skin + '"/>';
    s += '<path d="M52 184 a48 44 0 0 1 96 0 z" fill="' + shell + '"/>';
    s += '<path d="M50 184 h100" stroke="var(--pet-shell-dark)" stroke-width="5" stroke-linecap="round"/>';
    const plates = lerp(1, 6, ramp(g, 1, 5.5));
    const spots = [[100, 160], [78, 170], [122, 170], [88, 150], [112, 150], [100, 176]];
    for (let i = 0; i < Math.floor(plates); i++) {
      const [x, y] = spots[i];
      s += '<path d="M' + (x - 7) + ' ' + y + ' l3.5 -6 h7 l3.5 6 -3.5 6 h-7 z" fill="var(--pet-shell-dark)" opacity=".55"/>';
    }
    if (g >= 5.6) s += '<path d="M54 182 a46 42 0 0 1 92 0" stroke="var(--pet-rim)" stroke-width="2.5" fill="none"/>';
    s += '<circle cx="151" cy="' + (headY - 3) + '" r="2.6" fill="var(--pet-ink)"/><circle cx="163" cy="' + (headY - 3) + '" r="2.6" fill="var(--pet-ink)"/>';
    const m = mood === 'thriving' ? 'M150 ' + (headY + 5) + ' q7 5 13 0' : mood === 'okay' ? 'M151 ' + (headY + 6) + ' h11' : 'M150 ' + (headY + 8) + ' q7 -5 13 0';
    s += '<path d="' + m + '" stroke="var(--pet-ink)" stroke-width="2" fill="none" stroke-linecap="round"/>';
    if (mood === 'thriving') s += '<circle cx="145" cy="' + (headY + 4) + '" r="3" fill="var(--pet-blush)"/><circle cx="168" cy="' + (headY + 4) + '" r="3" fill="var(--pet-blush)"/>';
    return cushion() + grow(g, s);
  }

  function bunny(g, health, droop, mood) {
    const fur = 'var(--pet-bunny)';
    const ear = lerp(18, 48, g / 6);
    const headY = 128 + droop * 6;
    const flop = droop * 30;
    let s = '';
    s += '<circle cx="140" cy="178" r="11" fill="#fff" opacity=".95"/>';
    s += '<ellipse cx="100" cy="172" rx="38" ry="28" fill="' + fur + '"/>';
    s += '<ellipse cx="78" cy="196" rx="12" ry="6" fill="' + fur + '"/><ellipse cx="122" cy="196" rx="12" ry="6" fill="' + fur + '"/>';
    s += '<g transform="rotate(' + n1(-12 - flop) + ' 88 ' + (headY - 20) + ')"><ellipse cx="88" cy="' + n1(headY - 20 - ear / 2) + '" rx="9" ry="' + n1(ear / 2 + 4) + '" fill="' + fur + '"/><ellipse cx="88" cy="' + n1(headY - 20 - ear / 2) + '" rx="4.5" ry="' + n1(ear / 2 - 1) + '" fill="var(--pet-blush)"/></g>';
    s += '<g transform="rotate(' + n1(12 + flop) + ' 112 ' + (headY - 20) + ')"><ellipse cx="112" cy="' + n1(headY - 20 - ear / 2) + '" rx="9" ry="' + n1(ear / 2 + 4) + '" fill="' + fur + '"/><ellipse cx="112" cy="' + n1(headY - 20 - ear / 2) + '" rx="4.5" ry="' + n1(ear / 2 - 1) + '" fill="var(--pet-blush)"/></g>';
    s += '<circle cx="100" cy="' + headY + '" r="28" fill="' + fur + '"/>';
    s += face(100, headY - 1, mood, 0.85, 'var(--pet-ink)', g < 0.6);
    s += '<path d="M97 ' + (headY + 4) + ' h6 l-3 3 z" fill="var(--pet-blush)"/>';
    const scarf = ramp(g, 3.6, 4.4);
    if (scarf > 0) s += '<path d="M76 ' + (headY + 24) + ' q24 10 48 0" stroke="var(--pet-pot)" stroke-width="7" fill="none" stroke-linecap="round" opacity="' + n1(scarf) + '"/><path d="M114 ' + (headY + 28) + ' l6 14 6 -3 z" fill="var(--pet-pot)" opacity="' + n1(scarf) + '"/>';
    const crown = ramp(g, 5.4, 6);
    if (crown > 0) for (let i = 0; i < 5; i++) s += blossom(80 + i * 10, headY - 26 + Math.abs(i - 2) * 2, 1.6 + crown, i % 2 ? 'var(--pet-blossom)' : 'var(--pet-petal)', 'var(--pet-rim)');
    return cushion() + grow(g, s);
  }

  const DRAW = { basil, cactus, sunflower, bonsai, mango, kitten, turtle, bunny };
  const FAMILY = { basil: 'plant', cactus: 'plant', sunflower: 'plant', bonsai: 'tree', mango: 'tree', kitten: 'pet', turtle: 'pet', bunny: 'pet' };

  /**
   * SVG for a companion. state: { kind, growth (0-6), health, mood, name, stageName }.
   * opts.locked draws a shadow for the collection.
   */
  function svg(state, size, opts) {
    opts = opts || {};
    const kind = DRAW[state.kind] ? state.kind : 'basil';
    const health = clamp(state.health == null ? 80 : state.health, 0, 100);
    const mood = state.mood || moodOf(health);
    const g = clamp(state.growth != null ? state.growth : state.stage || 0, 0, 6);
    const droop = health >= 70 ? 0 : health >= 40 ? 0.45 : 1;
    const family = FAMILY[kind];
    const body = DRAW[kind](g, health, droop, mood);
    const label = (state.name || 'Your companion') + ', ' + String(state.stageName || '').toLowerCase() + ', ' + mood;
    size = size || 200;
    const inner = family === 'pet' ? '<g class="pet-body">' + body + '</g>'
      : '<ellipse cx="100" cy="214" rx="56" ry="5" fill="var(--pet-shadow)"/><g class="pet-plant">' + body + '</g>' + pot(mood);
    return '<svg class="pet-svg ' + family + ' ' + mood + (opts.locked ? ' locked' : '') + (opts.extraClass ? ' ' + opts.extraClass : '') + '" viewBox="0 0 200 220" width="' + size + '" height="' + Math.round(size * 1.1) + '" role="img" aria-label="' + FB.ui.esc(opts.locked ? 'Locked companion' : label) + '">' + inner + '</svg>';
  }

  const GOAL_LABEL = { water: 'Water', food: 'Meals logged', swap: 'Craving swapped', checkin: 'Check-in', steps: 'Moved', sleep: 'Sleep' };
  const CHECK = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>';

  function chips(s) {
    return '<div class="goal-chips">' + Object.keys(GOAL_LABEL).map((k) => {
      const p = s.parts ? s.parts[k] || 0 : (s.today[k] ? 1 : 0);
      const done = !!s.today[k];
      const pct = Math.round(p * 100);
      return '<span class="goal-chip' + (done ? ' done' : p > 0 ? ' part' : '') + '" title="' + (done ? 'Done: +1 growth' : p > 0 ? pct + '% done: +' + fmt(p) + ' growth so far' : 'Not started') + '">' +
        (p > 0 && !done ? '<i class="goal-fill" style="width:' + pct + '%"></i>' : '') +
        '<span class="goal-text">' + (done ? CHECK : '') + GOAL_LABEL[k] + (p > 0 && !done ? ' ' + pct + '%' : '') + '</span></span>';
    }).join('') + '</div>';
  }

  /** The collection picker. onPick runs after a choice. */
  function openCollection(onPick) {
    const D = FB.data;
    const st = D.pet.state();
    const list = D.pet.companions();
    const got = list.filter((c) => c.unlocked).length;
    const FAM = { plant: 'Plant', tree: 'Tree', pet: 'Pet' };
    const html = '<h2>Your companions</h2>' +
      '<p class="small muted">' + got + ' of ' + list.length + ' collected. They all share your growth (' + fmt(st.xp) + '), so switching never loses progress. Keep growing to unlock the rest.</p>' +
      '<div class="companion-grid">' + list.map((c) => {
        const look = { kind: c.kind, growth: st.growth, health: st.health, name: c.name, stageName: D.pet.companionOf(c.kind).stages[st.stage] };
        const status = c.current ? '<span class="tag green">With you</span>'
          : c.unlocked ? '<span class="tag">Choose</span>'
            : '<span class="small muted">' + fmt(c.toGo) + ' growth to unlock</span><span class="progress thin"><span style="width:' + Math.round(Math.min(1, st.xp / c.unlock) * 100) + '%"></span></span>';
        return '<button type="button" class="companion' + (c.current ? ' current' : '') + '" data-kind="' + c.kind + '"' + (c.unlocked ? '' : ' disabled') + ' aria-pressed="' + c.current + '">' +
          svg(look, 96, { locked: !c.unlocked }) +
          '<span class="companion-name">' + FB.ui.esc(c.unlocked ? c.name : c.title) + '</span>' +
          '<span class="small muted">' + FAM[c.family] + (c.unlocked && c.name !== c.title ? ' · ' + c.title : '') + '</span>' + status + '</button>';
      }).join('') + '</div>';
    const close = FB.ui.modal(html, 'Your companions', { print: false });
    document.querySelectorAll('.companion-grid .companion:not([disabled])').forEach((b) => b.addEventListener('click', () => {
      const kind = b.dataset.kind;
      if (!D.pet.choose(kind)) return;
      close();
      FB.ui.toast(D.pet.nameOf(kind) + ' the ' + D.pet.companionOf(kind).title.toLowerCase() + ' is your companion now.');
      if (onPick) onPick(kind);
    }));
  }

  let baseline; // pet:seen as it was when this page loaded

  /** Render the full companion card into el. */
  async function card(el, opts) {
    if (!el || !FB.data) return;
    opts = opts || {};
    const D = FB.data;
    const s = D.pet.state();
    const fresh = D.pet.newUnlocks();
    // Compare with what was shown before this page opened, so re-renders keep the "grew" line.
    if (baseline === undefined) baseline = D.pet.lastSeen(s); else D.pet.lastSeen(s);
    const before = baseline;
    const grew = before && before.kind === s.kind && s.xp - before.xp >= 0.1 ? n1(s.xp - before.xp) : 0;
    const stagedUp = before && before.kind === s.kind && s.stage > before.stage;
    const toNext = s.nextXp ? n1(s.nextXp - s.xp) : 0;
    el.innerHTML =
      '<div class="pet-wrap">' + '<div class="pet-art">' + svg(s, opts.size || 170, { extraClass: grew ? 'grew' : '' }) +
      (grew ? '<span class="pet-plus" aria-hidden="true">+' + fmt(grew) + '</span>' : '') + '</div>' +
      '<div class="pet-info">' +
      '<div class="row"><h2 style="margin:0">' + FB.ui.esc(s.name) + '</h2><span class="tag ' + (s.mood === 'thriving' ? 'green' : s.mood === 'okay' ? 'blue' : 'warn') + '">' + s.mood + '</span>' +
      '<span class="spacer"></span><button type="button" class="btn secondary sm pet-collection">Companions</button></div>' +
      '<div class="small muted">' + (s.name !== s.species ? FB.ui.esc(s.species) + ' · ' : '') + FB.ui.esc(s.stageName) + ' · ' + fmt(s.xp) + ' growth' + (s.nextXp ? ' · ' + fmt(toNext) + ' to ' + FB.ui.esc(s.nextStageName) : ' · fully grown') + '</div>' +
      '<div class="meter-label small">Health</div><div class="progress' + (s.health < 40 ? ' over' : '') + '"><span style="width:' + s.health + '%"></span></div>' +
      '<div class="meter-label small">Growth to next stage</div><div class="progress blue"><span style="width:' + Math.round(s.progress * 100) + '%"></span></div>' +
      (opts.compact ? '' : '<div class="meter-label small">Today +' + fmt(s.growthToday) + ' growth <span class="muted" style="font-weight:400">· every glass, step and hour of sleep counts</span></div>' + chips(s)) +
      (grew ? '<p class="pet-grew small">' + (stagedUp ? FB.ui.esc(s.name) + ' reached a new stage: ' + FB.ui.esc(s.stageName) + '.' : FB.ui.esc(s.name) + ' grew +' + fmt(grew) + ' since you last looked.') + '</p>' : '') +
      '<p class="pet-say small" aria-live="polite"></p>' +
      '</div></div>';
    el.querySelector('.pet-collection').addEventListener('click', () => openCollection(() => card(el, opts)));
    if (fresh.length) FB.ui.toast('New companion unlocked: ' + fresh.map((c) => c.title).join(', ') + '. Open Companions to choose.');
    const r = await FB.skill.petStatus({ name: s.name, kind: s.species, family: s.family, stage: s.stage, health: s.health, today: s.today, parts: s.parts, growthToday: s.growthToday });
    const say = el.querySelector('.pet-say');
    if (say) say.textContent = r.message;
  }

  FB.pet = { svg, card, openCollection };
})();
