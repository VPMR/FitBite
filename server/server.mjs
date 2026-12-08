/*
 * FitBite AI server: serves the FitBite pages and answers the agent skill at POST /api/skill.
 *
 * Free option (Google Gemini):
 *   PowerShell:  $env:GEMINI_API_KEY="your-key";  node server/server.mjs
 * Claude option (paid, needs `npm install` first):
 *   PowerShell:  $env:ANTHROPIC_API_KEY="sk-ant-...";  npm install;  node server/server.mjs
 *
 * Then open http://localhost:8787. Pages opened through this server use the AI automatically.
 * Keys stay here on the server and are never sent to the browser.
 * AI_PROVIDER=gemini|claude picks one when both keys are set (default: Gemini if its key is set).
 */
import http from 'node:http';
import https from 'node:https';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleFoods, sourcesStatus } from './food-sources.mjs';
import { createSync, isLocal as isLocalReq } from './sync.mjs';
import { ensureCerts, lanAddresses } from './certs.mjs';
import { resolveStatic, allowedHosts, hostAllowed, originAllowed, RateLimiter, readBody, BodyTooLarge, SECURITY_HEADERS } from './security.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8787;
/*
 * Phone access (FITBITE_LAN, on unless set to 0): the server also listens on your Wi-Fi.
 * - http://PC-IP:8787 gives other devices only the phone setup page and the step sync page.
 * - https://PC-IP:8788 serves the whole app to your phone over a secure connection, using a
 *   certificate FitBite makes for this PC (see server/certs.mjs and phone.html).
 * This PC itself always gets the full app at http://127.0.0.1:8787.
 */
const LAN = process.env.FITBITE_LAN !== '0';
const HOST = process.env.HOST || (LAN ? '0.0.0.0' : '127.0.0.1');
const HTTPS_PORT = Number(process.env.HTTPS_PORT) || PORT + 1;
const DATA_DIR = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), 'data');
const PROVIDER = (process.env.AI_PROVIDER || (process.env.GEMINI_API_KEY ? 'gemini' : 'claude')).toLowerCase();
const CLAUDE_MODEL = process.env.CLAUDE_MODEL || process.env.FITBITE_MODEL || 'claude-opus-5-5';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash'; // free-tier Flash model; change if Google renames it
const MODEL = PROVIDER === 'gemini' ? GEMINI_MODEL : CLAUDE_MODEL;
const TASKS = new Set(['swapCraving', 'waterGoal', 'waterTip', 'bodyInsight', 'savedSummary', 'estimateFood', 'agentCommand',
  'moodCravings', 'cravingOfDay', 'recipe', 'planWeek', 'groceryList', 'dailyCheckin', 'progressInsight', 'petStatus',
  'parseMeal', 'photoMeal']);
// AI and food-database calls allowed per minute (free tiers have limits; a runaway page should not use them up).
const AI_PER_MIN = Number(process.env.FITBITE_AI_PER_MIN) || 20;
const FOODS_PER_MIN = Number(process.env.FITBITE_FOODS_PER_MIN) || 30;

/**
 * The task schemas come from js/schemas.js, the same file the pages use. The server never takes a
 * schema or prompt text from the request, so the endpoint cannot be used to ask the AI anything else.
 */
function loadSchemas() {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(path.join(ROOT, 'js', 'schemas.js'), 'utf8'), sandbox, { filename: 'js/schemas.js', timeout: 1000 });
  const all = (sandbox.window.FitBite && sandbox.window.FitBite.SCHEMAS) || {};
  const out = {};
  for (const t of TASKS) {
    const sc = all[t];
    if (!sc || typeof sc.output !== 'string' || typeof sc.description !== 'string') throw new Error('js/schemas.js has no schema for ' + t);
    out[t] = { description: sc.description, output: sc.output };
  }
  return out;
}
const SCHEMAS = loadSchemas();
const MAX_BODY = 32 * 1024;
const MAX_PHOTO_BODY = 6 * 1024 * 1024; // meal photos are shrunk in the browser first, so they are usually 100-300 KB
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

// The Claude SDK is only loaded when Claude is used, so the free Gemini option needs no `npm install`.
let Anthropic = null;
let claude = null;
async function claudeClient() {
  if (!claude) {
    try { Anthropic = (await import('@anthropic-ai/sdk')).default; } catch {
      throw new SkillError('FitBite AI is not set up on this PC yet (run npm install in the FitBite folder).');
    }
    claude = new Anthropic(); // reads ANTHROPIC_API_KEY (or an `ant auth login` profile)
  }
  return claude;
}

const SYSTEM = [
  'You are the FitBite agent, a friendly, practical nutrition and hydration coach inside a fitness web app.',
  'You receive one task, its input, and the exact JSON shape to return.',
  'Reply with ONLY one JSON object in that shape: no markdown, no code fences, no extra text.',
  'Calorie numbers are estimates for typical portions; round to the nearest 5.',
  'Be encouraging and brief. Never give medical diagnoses. Never use emojis.',
  'If you mention yourself, you are FitBite AI; never name the underlying model or its company.'
].join(' ');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
};

function send(res, status, body, type = 'application/json') {
  if (res.headersSent) { res.end(); return; }
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function extractJson(text) {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('Model did not return JSON');
  return JSON.parse(text.slice(start, end + 1));
}

/** Pulls an attached photo out of the input so it is sent as an image, not as text. */
function takeImage(input) {
  const img = input && input.image;
  if (!img) return { input, image: null };
  const rest = Object.assign({}, input);
  delete rest.image;
  if (typeof img !== 'object' || !IMAGE_TYPES.has(img.mimeType) || typeof img.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(img.data)) {
    throw new SkillError('Photo must be a JPEG, PNG or WebP image.');
  }
  return { input: Object.assign(rest, { image: '(attached photo)' }), image: img };
}

function userPrompt(task, input, schema) {
  return `Task: ${task}\n${schema.description}\n\n` +
    `Input:\n${JSON.stringify(input)}\n\n` +
    `Return JSON shaped exactly like:\n${schema.output}`;
}

class SkillError extends Error {}

async function runClaude(task, rawInput, schema) {
  const client = await claudeClient();
  const { input, image } = takeImage(rawInput);
  const content = [{ type: 'text', text: userPrompt(task, input, schema) }];
  if (image) content.unshift({ type: 'image', source: { type: 'base64', media_type: image.mimeType, data: image.data } });
  try {
    const response = await client.beta.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 4000,
      // Low effort keeps replies fast; these are short, everyday tasks.
      output_config: { effort: 'low' },
      // If a request is declined by a safety check, let the API retry on a suitable fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SYSTEM,
      messages: [{ role: 'user', content }]
    });
    if (response.stop_reason === 'refusal') throw new SkillError('Request declined');
    return extractJson(response.content.filter((b) => b.type === 'text').map((b) => b.text).join(''));
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) throw new SkillError('The FitBite AI key is missing or not valid. Check the key in the .env file.');
    if (err instanceof Anthropic.RateLimitError) throw new SkillError('FitBite AI has reached its limit for now.');
    if (err instanceof Anthropic.APIError) throw new SkillError('FitBite AI had a problem (error ' + err.status + ').');
    throw err;
  }
}

/*
 * Structured output for the meal logger, so Gemini always returns kcal and macros as numbers.
 * (Without it, Gemini sometimes left kcal empty or wrote it as text for less common dishes.)
 */
const NUM = { type: 'NUMBER' };
const MEAL_ITEM_SCHEMA = {
  type: 'OBJECT',
  properties: {
    name: { type: 'STRING' }, qty: NUM, unit: { type: 'STRING' }, gramsPerUnit: NUM,
    units: { type: 'ARRAY', items: { type: 'OBJECT', properties: { unit: { type: 'STRING' }, grams: NUM }, required: ['unit', 'grams'] } },
    kcal: NUM, protein: NUM, carbs: NUM, fat: NUM, fibre: NUM, matched: { type: 'BOOLEAN' }
  },
  required: ['name', 'qty', 'unit', 'gramsPerUnit', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'matched']
};
const MEAL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: { type: 'ARRAY', items: MEAL_ITEM_SCHEMA },
    meal: { type: 'STRING', nullable: true },
    feedback: { type: 'OBJECT', nullable: true, properties: { rating: { type: 'STRING', enum: ['great', 'good', 'okay', 'heavy'] }, message: { type: 'STRING' } }, required: ['rating', 'message'] },
    note: { type: 'STRING' }
  },
  required: ['items', 'note']
};
const KCAL_SCHEMA = {
  type: 'OBJECT',
  properties: { foods: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, kcal: NUM, protein: NUM, carbs: NUM, fat: NUM, fibre: NUM }, required: ['name', 'kcal', 'protein', 'carbs', 'fat', 'fibre'] } } },
  required: ['foods']
};
const MEAL_TASKS = new Set(['parseMeal', 'photoMeal']);
// Foods that really have (almost) no calories, so 0 kcal is a valid answer for them.
const ZERO_KCAL = /\b(water|black coffee|black tea|green tea|soda water|sparkling water|diet (coke|soda|cola)|ice)\b/i;

/** Reads a number even when the model wrote it as text, like "120" or "about 120 kcal". */
function toNum(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  if (typeof v === 'string') { const m = v.replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; }
  return null;
}

/**
 * Makes sure every food in a meal result has calories. Numbers written as text are read, calories
 * missing but macros present are worked out (4/4/9 kcal per gram), and anything still missing is
 * sent back to Gemini in one short follow-up question.
 */
async function completeMeal(result, task, started) {
  if (!result || !Array.isArray(result.items)) return result;
  const items = result.items.filter((i) => i && typeof i === 'object');
  items.forEach((i) => {
    if (i.kcal == null) i.kcal = i.calories ?? i.kcalories ?? i.energy ?? i.cal;
    ['qty', 'gramsPerUnit', 'kcal', 'protein', 'carbs', 'fat', 'fibre'].forEach((k) => { if (i[k] != null) i[k] = toNum(i[k]); });
    if (i.fibre == null && i.fiber != null) i.fibre = toNum(i.fiber);
    if (!(i.kcal > 0) && (i.protein > 0 || i.carbs > 0 || i.fat > 0)) i.kcal = Math.round((4 * (i.protein || 0) + 4 * (i.carbs || 0) + 9 * (i.fat || 0)) / 5) * 5;
    if (i.kcal > 0 || (i.kcal === 0 && ZERO_KCAL.test(i.name || ''))) i.matched = true;
  });
  const missing = items.filter((i) => typeof i.name === 'string' && i.name.trim() && !(i.kcal > 0) && !(i.kcal === 0 && ZERO_KCAL.test(i.name)));
  result.items = items;
  if (!missing.length) return result;
  // Leave the browser enough time: only ask again if the first answer came back reasonably fast.
  if (Date.now() - started > 35000) { console.log('[FitBite] ' + task + ': no time left to ask again about missing calories.'); return result; }
  console.log(`[FitBite] ${task}: no calories for ${missing.map((i) => '"' + i.name + '"').join(', ')}; asking Gemini again.`);
  try {
    const answer = await runGemini('estimateCalories', {
      foods: missing.map((i) => ({ name: i.name, qty: i.qty || 1, unit: i.unit || 'serving', grams: i.qty && i.gramsPerUnit ? Math.round(i.qty * i.gramsPerUnit) : null }))
    }, {
      description: 'Give your best calorie and macro estimate for each food at the given quantity, as typically cooked and served in India (count oil and ghee). For unfamiliar or regional dishes, estimate from similar dishes and their likely ingredients. kcal must be greater than 0 for every food. Never return null or leave a food out.',
      output: '{ foods: { name: string, kcal: number, protein: number, carbs: number, fat: number, fibre: number }[] }'
    }, KCAL_SCHEMA, Math.max(8000, 75000 - (Date.now() - started)));
    const found = Array.isArray(answer && answer.foods) ? answer.foods : [];
    missing.forEach((item, n) => {
      const f = found.find((x) => x && typeof x.name === 'string' && x.name.toLowerCase() === item.name.toLowerCase()) || (found.length === missing.length ? found[n] : null);
      const kcal = f && toNum(f.kcal);
      if (!(kcal > 0)) return;
      item.kcal = Math.round(kcal);
      ['protein', 'carbs', 'fat', 'fibre'].forEach((k) => { const v = toNum(f[k]); if (v != null && v >= 0) item[k] = v; });
      item.matched = true;
    });
  } catch (err) {
    console.error('[FitBite] follow-up calorie estimate failed:', err instanceof SkillError ? err.message : err);
  }
  const still = missing.filter((i) => !(i.kcal > 0));
  if (still.length) console.log(`[FitBite] still no calories for ${still.map((i) => '"' + i.name + '"').join(', ')}; the app will try its built-in list.`);
  return result;
}


const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** An error from one Gemini model, kept separate so we can decide whether to try another model. */
class GeminiHttpError extends SkillError {
  constructor(status, message, model) { super(message); this.status = status; this.model = model; }
}

/*
 * Backup models: when the main model is busy (503) or out of free quota (429), FitBite tries other
 * Flash models on the same key. GEMINI_FALLBACK_MODELS (comma separated) sets them by hand;
 * otherwise they are picked from the models your key can use, newest Flash first, then Flash-Lite.
 */
let modelCache = null;
async function backupModels(key) {
  if (process.env.GEMINI_FALLBACK_MODELS) return process.env.GEMINI_FALLBACK_MODELS.split(',').map((m) => m.trim()).filter(Boolean);
  if (modelCache && Date.now() - modelCache.at < 6 * 3600 * 1000) return modelCache.list;
  try {
    const res = await fetch(`${GEMINI_BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const ver = (n) => Number((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1]) || 0;
    const list = (data.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((n) => /^gemini-.*flash/.test(n) && !/image|tts|audio|live|embed|native|exp|computer|robotics/.test(n) && n !== GEMINI_MODEL)
      .sort((x, y) => (/lite/.test(x) - /lite/.test(y)) || (ver(y) - ver(x)) || (/preview/.test(x) - /preview/.test(y)));
    modelCache = { at: Date.now(), list };
    console.log('[FitBite] backup Gemini models: ' + (list.slice(0, 3).join(', ') || 'none found'));
    return list;
  } catch (err) {
    console.log('[FitBite] could not list Gemini models (' + err.message + '); no backup model for now.');
    modelCache = { at: Date.now() - 5.5 * 3600 * 1000, list: [] }; // try again in 30 minutes
    return [];
  }
}

function friendlyGeminiError(status, detail, model) {
  if (status === 400 && /API key/i.test(detail)) return 'The FitBite AI key is not valid. Check the key in the .env file.';
  if (status === 403) return 'The FitBite AI key was refused. Check the key in the .env file.';
  if (status === 404) return 'The FitBite AI model setting was not found. Check the model name in the .env file.';
  if (status === 429) return 'The free FitBite AI limit is used up for now.';
  if (status === 503 || status === 500 || status === 504) return 'FitBite AI is busy right now. Try again in a minute.';
  return 'FitBite AI had a problem (error ' + status + ').';
}

async function callGemini(model, task, parts, responseSchema, timeoutMs) {
  const key = process.env.GEMINI_API_KEY;
  const res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts }],
      generationConfig: Object.assign(
        { responseMimeType: 'application/json', temperature: MEAL_TASKS.has(task) || responseSchema ? 0.2 : 0.4 },
        responseSchema ? { responseSchema } : {})
    }),
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    // The full error is printed in this window; the app shows a short, friendly line.
    console.error(`[FitBite] ${model} answered ${res.status}: ${detail.replace(/\s+/g, ' ').slice(0, 200)}`);
    throw new GeminiHttpError(res.status, friendlyGeminiError(res.status, detail, model), model);
  }
  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  if (!text) throw new SkillError('FitBite AI sent an empty answer' + (data.promptFeedback?.blockReason ? ' (blocked: ' + data.promptFeedback.blockReason + ')' : '') + '.');
  return extractJson(text);
}

let schemaRejected = false; // set once a model turns down structured output, so we stop sending it

/**
 * Asks Gemini with retries: a busy model (503) is retried once after a short wait, then FitBite
 * moves on to a backup model; a used-up free limit (429) moves on straight away. It stops when the
 * time budget for this request runs out, so the page never waits forever.
 */
async function runGemini(task, rawInput, schema, responseSchema, budgetMs) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new SkillError('FitBite AI has no key yet. Add it to the .env file.');
  const { input, image } = takeImage(rawInput);
  const parts = [{ text: userPrompt(task, input, schema) }];
  if (image) parts.unshift({ inlineData: { mimeType: image.mimeType, data: image.data } });
  const deadline = Date.now() + (budgetMs || (image ? 85000 : MEAL_TASKS.has(task) ? 70000 : 18000));
  const models = [GEMINI_MODEL];
  let lastErr = null;
  for (let m = 0; m < models.length && m < 3; m++) {
    const model = models[m];
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = deadline - Date.now();
      if (left < 4000) throw lastErr || new SkillError('FitBite AI took too long to answer.');
      try {
        const out = await callGemini(model, task, parts, schemaRejected ? null : responseSchema, Math.min(left, image ? 60000 : 40000));
        if (model !== GEMINI_MODEL) console.log(`[FitBite] ${task} answered by backup model ${model}.`);
        return out;
      } catch (err) {
        lastErr = err instanceof SkillError ? err : err && err.name === 'TimeoutError' ? new SkillError('FitBite AI took too long to answer.') : err;
        const status = err instanceof GeminiHttpError ? err.status : 0;
        if (status === 400 && responseSchema && !schemaRejected && !/key/i.test(err.message)) {
          schemaRejected = true; // some models reject structured output; ask again without it
          console.log('[FitBite] Gemini did not accept the response schema; retrying without it.');
          attempt--; continue;
        }
        const busy = status === 503 || status === 500 || status === 504 || status === 429;
        if (!busy && status !== 404) throw lastErr;
        if (busy && status !== 429 && attempt === 0) { await sleep(1500); continue; }
        break; // free limit used up, model missing, or still busy: try the next model
      }
    }
    if (m === models.length - 1 && models.length === 1) models.push(...(await backupModels(key)).slice(0, 2));
  }
  throw lastErr || new SkillError('FitBite AI is busy right now.');
}

async function runGeminiTask(task, input, schema) {
  const started = Date.now();
  const result = await runGemini(task, input, schema, MEAL_TASKS.has(task) ? MEAL_SCHEMA : null);
  return MEAL_TASKS.has(task) ? completeMeal(result, task, started) : result;
}

const runSkill = PROVIDER === 'gemini' ? runGeminiTask : runClaude;

async function handleSkill(req, res, limiter) {
  // Only JSON is accepted. A plain form or text/plain post from another website is refused, and the
  // browser will not send application/json across sites without a CORS check this server never passes.
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'Send JSON', reason: 'The request must be JSON.' });
  let raw;
  try { raw = await readBody(req, MAX_PHOTO_BODY); } catch (err) {
    if (err instanceof BodyTooLarge) return send(res, 413, { error: 'Request too large', reason: 'That photo is too large. Try a smaller one.' });
    throw err;
  }
  let body;
  try { body = JSON.parse(raw); } catch { return send(res, 400, { error: 'Invalid JSON' }); }
  const { task, input } = body || {};
  if (!TASKS.has(task)) return send(res, 400, { error: 'Unknown task' });
  // Only photo requests may be large; everything else stays small.
  if (task !== 'photoMeal' && Buffer.byteLength(raw) > MAX_BODY) return send(res, 413, { error: 'Request too large' });
  if (input != null && (typeof input !== 'object' || Array.isArray(input))) return send(res, 400, { error: 'Invalid input' });
  const wait = limiter.take();
  if (wait) {
    res.setHeader('Retry-After', String(wait));
    return send(res, 429, { error: 'Too many requests', reason: 'FitBite is pausing AI requests for ' + wait + ' s so the free limit is not used up.' });
  }
  const schema = SCHEMAS[task];
  const t0 = Date.now();
  try {
    const out = await runSkill(task, input || {}, schema);
    lastResult = { task, ok: true, ms: Date.now() - t0, at: new Date().toISOString() };
    send(res, 200, out);
  } catch (err) {
    const reason = err instanceof SkillError ? err.message
      : err && err.name === 'TimeoutError' ? 'FitBite AI took too long to answer.'
      : err && /JSON/.test(String(err.message)) ? 'FitBite AI sent an answer the app could not read.'
      : 'Could not reach FitBite AI. Check the internet connection.';
    console.error('[FitBite]', task, '->', reason);
    lastResult = { task, ok: false, reason, ms: Date.now() - t0, at: new Date().toISOString() };
    // The browser falls back to built-in suggestions and shows this reason.
    send(res, 502, { error: 'AI unavailable', reason });
  }
}

async function serveFile(req, res) {
  const url = new URL(req.url, 'http://localhost');
  // Only the app's public files are served (see server/security.mjs): never .env, server/ or node_modules/.
  const hit = resolveStatic(url.pathname, ROOT);
  if (!hit.file) return send(res, hit.status, hit.status === 400 ? 'Bad request' : 'Not found', 'text/plain');
  // Pages opened through this server use the AI provider.
  if (hit.rel === '/js/config.js') {
    return send(res, 200,
      "window.FitBite = window.FitBite || {};\nwindow.FitBite.config = { provider: 'ai', ai: { endpoint: '/api/skill', timeoutMs: 20000 } };\n",
      TYPES['.js']);
  }
  let data;
  try { data = await readFile(hit.file); } catch { return send(res, 404, 'Not found', 'text/plain'); }
  res.writeHead(200, { 'Content-Type': hit.type, 'Cache-Control': 'no-cache' });
  res.end(req.method === 'HEAD' ? undefined : data);
}

let lastResult = null;
/** Health check, handy for troubleshooting. Never includes the key itself. */
function status(res) {
  send(res, 200, {
    provider: PROVIDER, model: MODEL,
    keySet: PROVIDER === 'gemini' ? !!process.env.GEMINI_API_KEY : !!process.env.ANTHROPIC_API_KEY,
    mealLogger: true, foodSources: sourcesStatus(), last: lastResult
  });
}

/**
 * Builds the FitBite HTTP server. Exported so the tests can start it on a spare port.
 * Every request must name this PC in its Host header (blocks DNS-rebinding pages), API calls from
 * other websites are refused, and any unexpected error answers 500 instead of stopping the server.
 */
// What other devices on the Wi-Fi may load over plain http: the phone setup page and the step sync page.
const LAN_HTTP_FILES = new Set(['/phone.html', '/sync.html', '/css/style.css', '/js/theme.js', '/js/phone.js', '/js/sync-phone.js',
  '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/fitbite-ca.crt']);
const LAN_HTTP_API = new Set(['/api/sync/hello', '/api/sync/push', '/api/phone']);

export function createFitBiteServer(opts = {}) {
  return http.createServer(createHandler(opts));
}

/**
 * Builds the request handler shared by the http and https servers. Exported pieces let the tests
 * start it on a spare port and pretend to be a phone (opts.isLocal).
 * Every request must name this PC in its Host header (blocks DNS-rebinding pages), API calls from
 * other websites are refused, and any unexpected error answers 500 instead of stopping the server.
 */
export function createHandler(opts = {}) {
  const hosts = opts.hosts || allowedHosts();
  const aiLimit = new RateLimiter(opts.aiPerMin || AI_PER_MIN);
  const foodLimit = new RateLimiter(opts.foodsPerMin || FOODS_PER_MIN);
  const isLocal = opts.isLocal || isLocalReq;
  const phone = opts.phone || { httpsPort: HTTPS_PORT, ca: null, ips: () => [] };
  const handleSync = createSync({ dataDir: opts.dataDir || DATA_DIR, phoneUrls: () => phone.ips().map((ip) => `http://${ip}:${PORT}`) });
  async function route(req, res) {
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
    if (!hostAllowed(req.headers.host, hosts)) {
      return send(res, 403, 'This FitBite server only answers on this PC\'s own addresses. Add a name to FITBITE_ALLOWED_HOSTS in .env to allow it.', 'text/plain');
    }
    const url = new URL(req.url, 'http://localhost');
    let pathname = url.pathname;
    if (pathname.startsWith('/api/') && !originAllowed(req.headers.origin, hosts)) return send(res, 403, { error: 'Forbidden' });
    // Other devices over plain http (no encryption) only get the phone setup and step sync pages.
    if (!isLocal(req) && !req.socket.encrypted) {
      if (pathname === '/') { res.writeHead(302, { Location: '/phone.html' }); return res.end(); }
      if (!LAN_HTTP_FILES.has(pathname) && !LAN_HTTP_API.has(pathname)) {
        if (req.method === 'GET' && !pathname.startsWith('/api/') && phone.ca) {
          const host = String(req.headers.host || '').replace(/:\d+$/, '');
          res.writeHead(302, { Location: `https://${host}:${phone.httpsPort}${req.url}` });
          return res.end();
        }
        return send(res, 403, { error: 'Open FitBite on your phone through the secure address on the phone setup page.' });
      }
    }
    if (pathname === '/fitbite-ca.crt' && (req.method === 'GET' || req.method === 'HEAD')) {
      if (!phone.ca) return send(res, 404, 'Not found', 'text/plain');
      res.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="FitBite-local-CA.crt"', 'Cache-Control': 'no-cache' });
      return res.end(req.method === 'HEAD' ? undefined : phone.ca.caDer);
    }
    if (req.method === 'GET' && pathname === '/api/phone') {
      // Phone setup details. The PC also gets the addresses to show in its QR code.
      return send(res, 200, {
        lan: LAN && !!phone.ca, httpsPort: phone.httpsPort, caName: phone.ca ? phone.ca.caName : null,
        fingerprint: phone.ca ? phone.ca.fingerprint : null,
        setupUrls: isLocal(req) ? phone.ips().map((ip) => `http://${ip}:${PORT}/phone.html`) : undefined
      });
    }
    if (pathname.startsWith('/api/sync/')) return handleSync(req, res, url, send);
    if (req.method === 'GET' && pathname === '/api/status') return status(res);
    if (req.method === 'POST' && pathname === '/api/skill') return handleSkill(req, res, aiLimit);
    if (req.method === 'GET' && pathname.startsWith('/api/foods/')) {
      const wait = foodLimit.take();
      if (wait) { res.setHeader('Retry-After', String(wait)); return send(res, 429, { error: 'Too many food searches. Try again in ' + wait + ' s.' }); }
      return handleFoods(req, send, res);
    }
    if (pathname.startsWith('/api/')) return send(res, 404, { error: 'Not found' });
    if (req.method === 'GET' || req.method === 'HEAD') return serveFile(req, res);
    send(res, 405, { error: 'Method not allowed' });
  }
  return (req, res) => {
    route(req, res).catch((err) => {
      console.error('[FitBite] request failed:', req.method, req.url, err);
      send(res, 500, { error: 'Server error' });
    });
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
// Phone access: certificates for this PC's Wi-Fi addresses (made once, refreshed when the address changes).
const phone = { httpsPort: HTTPS_PORT, ca: null, ips: () => (phone.ca ? lanAddresses() : []) };
if (isMain && LAN) {
  try { phone.ca = ensureCerts(DATA_DIR); } catch (err) { console.log('[FitBite] phone access is off: could not make a certificate (' + err.message + ').'); }
}
const handler = isMain ? createHandler({ phone }) : null;
const server = isMain ? http.createServer(handler) : null;
if (server) server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.log(`FitBite is already running at http://127.0.0.1:${PORT}. You can close this window.`);
    if (process.env.FITBITE_OPEN === '1') openBrowser(`http://127.0.0.1:${PORT}`);
    process.exit(0);
  }
  throw err;
});
// Open the app in the default browser (used by Start-FitBite.bat).
function openBrowser(url) {
  const cmd = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try {
    const child = spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' });
    child.on('error', () => console.log(`Open ${url} in your browser.`));
    child.unref();
  } catch { console.log(`Open ${url} in your browser.`); }
}

if (server) server.listen(PORT, HOST, () => {
  const appUrl = `http://${HOST === '0.0.0.0' ? '127.0.0.1' : HOST}:${PORT}`;
  if (process.env.FITBITE_OPEN === '1') openBrowser(appUrl);
  console.log(`FitBite running at ${appUrl}  (AI: ${PROVIDER}, model ${MODEL})`);
  if (PROVIDER === 'gemini' && !process.env.GEMINI_API_KEY) console.log('Note: GEMINI_API_KEY is not set, so the app will use built-in suggestions.');
  if (PROVIDER === 'claude' && !process.env.ANTHROPIC_API_KEY) console.log('Note: no AI key set. For the free option, set GEMINI_API_KEY. Until then the app uses built-in suggestions.');
  if (phone.ca && HOST === '0.0.0.0') {
    const secure = https.createServer({ key: phone.ca.key, cert: phone.ca.cert }, handler);
    secure.on('error', (err) => console.log('[FitBite] phone access (https port ' + HTTPS_PORT + ') is off: ' + err.message));
    secure.listen(HTTPS_PORT, HOST, () => {
      const ips = lanAddresses();
      console.log(ips.length
        ? `Phone access is on: open Settings > Use FitBite on your phone, or go to http://${ips[0]}:${PORT} on your phone (same Wi-Fi).`
        : 'Phone access: this PC has no Wi-Fi address right now.');
    });
  }
});
