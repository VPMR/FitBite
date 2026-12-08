/*
 * Food & BMI meal logger: food search (FitBite list, USDA FoodData Central, Open Food Facts) and
 * barcodes, typed or scanned. Used by meal-log.js, which passes in what it shares (ctx).
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  const esc = FB.ui.esc;

  /** ctx: { sheet() -> the open Add food sheet, status, busy, done, toRow, renderReview, aiOn, ICON } */
  FB.mealSearch = function (ctx) {
    const { status, busy, done, toRow, renderReview, aiOn, ICON } = ctx;
    const SOURCE_NAME = { builtin: 'FitBite food list', usda: 'USDA FoodData Central', off: 'Open Food Facts' };
    const SOURCE_CREDIT = {
      usda: 'Data: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central (public domain).',
      off: 'Data: Open Food Facts contributors, openfoodfacts.org (Open Database License). Packet labels can have mistakes.'
    };

    function builtinMatches(text) {
      const words = text.toLowerCase().split(/\s+/).filter(Boolean);
      const out = [];
      (FB.FOODS || []).forEach((f) => {
        const hit = f.names.find((n) => words.every((w) => n.includes(w)));
        if (!hit) return;
        const exact = f.names.includes(text.toLowerCase()) ? 0 : f.names[0].startsWith(words[0]) ? 1 : 2;
        out.push({ f, exact, len: f.names[0].length });
      });
      out.sort((a, b) => a.exact - b.exact || a.len - b.len);
      return out.slice(0, 8).map(({ f }) => ({
        source: 'builtin', name: f.names[0].replace(/^\w/, (c) => c.toUpperCase()), unit: f.unit, grams: f.grams,
        kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat
      }));
    }

    /** A food from USDA or Open Food Facts (values per 100 g) as a review row: one serving if known, else 100 g. */
    function dbRow(food) {
      const p = food.per100;
      const sv = food.serving && food.serving.grams > 0 ? food.serving : null;
      const grams = sv ? sv.grams : 100;
      const k = grams / 100;
      const scale = (n) => (n == null ? null : n * k);
      const units = sv ? [{ unit: 'serving', grams: sv.grams }, { unit: 'g', grams: 1 }] : [{ unit: 'g', grams: 1 }];
      const row = toRow({
        name: (food.brand && !food.name.toLowerCase().includes(food.brand.toLowerCase()) ? food.brand + ' ' : '') + food.name,
        qty: sv ? 1 : 100, unit: sv ? 'serving' : 'g', units, gramsPerUnit: sv ? sv.grams : 1,
        kcal: p.kcal * k, protein: scale(p.protein), carbs: scale(p.carbs), fat: scale(p.fat), fibre: scale(p.fibre)
      }, food.source);
      row.base.kcal = p.kcal * k; // keep decimals so other portions scale exactly
      return row;
    }
    function builtinRow(f) {
      if (/^\d+\s*(g|ml)$/.test(f.unit)) {
        const u = /ml$/.test(f.unit) ? 'ml' : 'g';
        return toRow({ name: f.name, qty: f.grams, unit: u, units: [{ unit: u, grams: 1 }], gramsPerUnit: 1, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat }, 'builtin');
      }
      return toRow({ name: f.name, qty: 1, unit: f.unit, units: [{ unit: f.unit, grams: f.grams }, { unit: 'g', grams: 1 }], gramsPerUnit: f.grams, kcal: f.kcal, protein: f.protein, carbs: f.carbs, fat: f.fat }, 'builtin');
    }

    function addPicked(row) {
      if (!ctx.sheet()) return;
      ctx.sheet().rows.push(row);
      ctx.sheet().feedback = null;
      renderReview();
      FB.ui.toast(row.name + ' added below. Check the portion, then save.');
    }

    function resultGroup(host, source, foods, note) {
      const box = document.createElement('div');
      box.className = 'result-group';
      box.dataset.source = source;
      box.innerHTML = '<h4>' + SOURCE_NAME[source] + '</h4>';
      if (note) box.insertAdjacentHTML('beforeend', '<p class="small muted">' + esc(note) + '</p>');
      if (foods && foods.length) {
        const ul = document.createElement('ul');
        ul.className = 'pick-list';
        foods.forEach((f) => {
          const isDb = source !== 'builtin';
          const sub = isDb
            ? (f.serving ? Math.round(f.per100.kcal * f.serving.grams / 100) + ' kcal per serving (' + f.serving.label + ') · ' : '') + f.per100.kcal + ' kcal per 100 g'
            : (/^\d/.test(f.unit) ? f.unit : '1 ' + f.unit + ' (' + f.grams + ' g)') + ' · ' + f.kcal + ' kcal';
          const li = document.createElement('li');
          li.innerHTML = '<span class="food-name">' + esc(f.name) + (isDb && f.brand ? ' <span class="muted">' + esc(f.brand) + '</span>' : '') +
            '<span class="food-sub">' + esc(sub) + '</span></span>';
          const add = document.createElement('button');
          add.type = 'button'; add.className = 'mini-btn'; add.innerHTML = ICON.plus; add.setAttribute('aria-label', 'Add ' + f.name);
          add.addEventListener('click', () => addPicked(isDb ? dbRow(f) : builtinRow(f)));
          li.append(add);
          ul.append(li);
        });
        box.append(ul);
        if (SOURCE_CREDIT[source]) box.insertAdjacentHTML('beforeend', '<p class="small muted credit">' + SOURCE_CREDIT[source] + '</p>');
      }
      host.append(box);
      return box;
    }

    async function fetchFoods(url) {
      let res;
      try { res = await fetch(url, { signal: AbortSignal.timeout(20000) }); } catch (err) { return { error: 'The FitBite server did not answer. Is it still running?' }; }
      let body = null;
      try { body = await res.json(); } catch (err) { /* old server or not JSON */ }
      if (res.status === 404 && !(body && body.error)) return { error: 'Restart FitBite (close the server window and run Start-FitBite.bat again) to turn on online food search.' };
      if (!res.ok) return { error: (body && body.error) || 'The food database is not available right now.', status: res.status };
      return body;
    }

    async function searchFoods(text) {
      if (!ctx.sheet() || text.length < 2) { status('Type at least 2 letters.', true); return; }
      const host = ctx.sheet().el.querySelector('#search-results');
      host.innerHTML = '';
      status('');
      const mine = builtinMatches(text);
      resultGroup(host, 'builtin', mine, mine.length ? '' : 'Nothing called that in the built-in list.');
      if (!aiOn()) return;
      const btn = ctx.sheet().el.querySelector('#search-go');
      busy(btn, 'Searching...');
      const loading = ['usda', 'off'].map((src) => {
        const box = resultGroup(host, src, null, 'Searching...');
        return fetchFoods('/api/foods/search?source=' + src + '&q=' + encodeURIComponent(text)).then((r) => {
          if (!ctx.sheet()) return;
          const fresh = resultGroup(document.createDocumentFragment(), src, r.foods, r.error || (r.foods && !r.foods.length ? 'No matches.' : ''));
          box.replaceWith(fresh);
        });
      });
      await Promise.all(loading);
      if (ctx.sheet()) done(btn, 'Search');
    }

    async function lookupBarcode(code) {
      if (!ctx.sheet()) return;
      if (!/^\d{8,14}$/.test(code)) { status('A barcode has 8 to 14 digits.', true); return; }
      const btn = ctx.sheet().el.querySelector('#barcode-go');
      busy(btn, 'Looking up...');
      const r = await fetchFoods('/api/foods/barcode/' + code);
      if (!ctx.sheet()) return;
      done(btn, 'Look up');
      if (r.error) { status(r.status === 404 ? r.error + ' Try Search or Describe instead.' : r.error, true); return; }
      ctx.sheet().el.querySelector('#barcode-text').value = '';
      addPicked(dbRow(r.food));
      status('Found ' + r.food.name + ' (barcode ' + code + '). ' + SOURCE_CREDIT.off);
    }

    async function startScan() {
      if (!ctx.sheet() || ctx.sheet().scan) return;
      const video = ctx.sheet().el.querySelector('#scan-video');
      const btn = ctx.sheet().el.querySelector('#barcode-scan');
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); } catch (err) {
        status('FitBite could not use the camera. Type the barcode number instead.', true);
        return;
      }
      if (!ctx.sheet()) { stream.getTracks().forEach((t) => t.stop()); return; }
      let detector;
      try { detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }); } catch (err) {
        stream.getTracks().forEach((t) => t.stop());
        status('This browser cannot read barcodes from the camera. Type the number instead.', true);
        return;
      }
      ctx.sheet().scan = { stream, timer: 0 };
      video.srcObject = stream;
      video.classList.remove('hidden');
      btn.textContent = 'Stop';
      status('Point the camera at the barcode.');
      try { await video.play(); } catch (err) { /* autoplay is allowed for muted video */ }
      const tick = async () => {
        if (!ctx.sheet() || !ctx.sheet().scan) return;
        try {
          const codes = await detector.detect(video);
          const hit = codes.find((c) => /^\d{8,14}$/.test(c.rawValue));
          if (hit) { stopScan(); ctx.sheet().el.querySelector('#barcode-text').value = hit.rawValue; lookupBarcode(hit.rawValue); return; }
        } catch (err) { /* frame not ready yet */ }
        if (ctx.sheet() && ctx.sheet().scan) ctx.sheet().scan.timer = setTimeout(tick, 250);
      };
      tick();
    }
    function stopScan() {
      if (!ctx.sheet() || !ctx.sheet().scan) return;
      clearTimeout(ctx.sheet().scan.timer);
      ctx.sheet().scan.stream.getTracks().forEach((t) => t.stop());
      ctx.sheet().scan = null;
      const video = ctx.sheet().el.querySelector('#scan-video');
      if (video) { video.srcObject = null; video.classList.add('hidden'); }
      const btn = ctx.sheet().el.querySelector('#barcode-scan');
      if (btn) btn.textContent = 'Scan';
    }


    return { searchFoods, lookupBarcode, startScan, stopScan };
  };
})();
