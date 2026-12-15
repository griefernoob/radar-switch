// Utilitários compartilhados do coletor (Node 20+, sem dependências).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const stamp = () => new Date().toISOString().slice(11, 19);
export const log = (...a) => console.log(stamp(), ...a);

// Diagnóstico gravado em state/diagnostico.json: amostras das respostas e avisos,
// para conferir o formato real das fontes sem precisar abrir os logs.
export const diag = { samples: {}, warnings: [] };
function trim(v, depth = 0) {
  if (v === null || typeof v !== 'object') return typeof v === 'string' && v.length > 240 ? v.slice(0, 240) + '…' : v;
  if (depth > 5) return '…';
  if (Array.isArray(v)) return v.slice(0, 3).map((x) => trim(x, depth + 1)).concat(v.length > 3 ? [`… +${v.length - 3}`] : []);
  const o = {};
  for (const [k, x] of Object.entries(v).slice(0, 60)) o[k] = trim(x, depth + 1);
  return o;
}
export function sample(name, value) {
  if (value === undefined || name in diag.samples) return;
  try {
    diag.samples[name] = trim(value);
  } catch {
    /* ignora */
  }
}
export const warn = (...a) => {
  console.warn(stamp(), 'AVISO:', ...a);
  if (diag.warnings.length < 40) diag.warnings.push(`${stamp()} ${a.map(String).join(' ').slice(0, 300)}`);
};

export class HttpError extends Error {
  constructor(status, url, body) {
    super(`HTTP ${status} em ${String(url).replace(/apiKey=[^&]+/, 'apiKey=…')}`);
    this.status = status;
    this.url = url;
    this.body = body;
  }
}

export const UA =
  'Mozilla/5.0 (Linux; Android 15; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

/** GET/POST com JSON, tempo limite, novas tentativas e backoff exponencial. */
export async function fetchJSON(url, opts = {}) {
  const {
    method = 'GET',
    headers = {},
    body,
    timeout = 30000,
    retries = 3,
    backoff = 1500,
    accept404 = false,
    retryOn = [408, 425, 429, 500, 502, 503, 504, 520, 522, 524],
  } = opts;
  for (let attempt = 1; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, {
        method,
        body,
        signal: ctrl.signal,
        headers: { 'user-agent': UA, accept: 'application/json', 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.8', ...headers },
      });
      if (res.ok) {
        const text = await res.text();
        try {
          return JSON.parse(text);
        } catch {
          throw new HttpError(res.status, url, 'Resposta não é JSON: ' + text.slice(0, 160));
        }
      }
      if (res.status === 404 && accept404) return null;
      const text = await res.text().catch(() => '');
      if (attempt <= retries && retryOn.includes(res.status)) {
        const ra = Number(res.headers.get('retry-after'));
        await sleep(ra > 0 && ra < 120 ? ra * 1000 : backoff * 2 ** (attempt - 1));
        continue;
      }
      throw new HttpError(res.status, url, text.slice(0, 300));
    } catch (e) {
      if (e instanceof HttpError) throw e;
      if (attempt <= retries) {
        await sleep(backoff * 2 ** (attempt - 1));
        continue;
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Executa `worker` sobre `items` com concorrência limitada. Erros viram {error}. */
export async function pool(items, concurrency, worker, { delay = 0, shouldStop } = {}) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      if (shouldStop && shouldStop()) return;
      const i = next++;
      try {
        results[i] = await worker(items[i], i);
      } catch (error) {
        results[i] = { error };
      }
      if (delay) await sleep(delay);
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, run));
  return results;
}

export const chunk = (arr, n) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

export function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
export const int = (v) => {
  const n = num(v);
  return n === null ? null : Math.round(n);
};
export const round2 = (n) => Math.round(n * 100) / 100;

export function readJSON(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function writeJSON(file, data, { pretty = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
  fs.writeFileSync(file, text);
  return text.length;
}

export const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);

export const dateOnly = (v) => {
  if (!v) return '';
  const s = String(v);
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
};

export const yearOf = (d) => (d && /^\d{4}/.test(d) ? Number(d.slice(0, 4)) : null);

export function deadlineIn(minutes) {
  const end = Date.now() + minutes * 60_000;
  return { left: () => end - Date.now(), over: () => Date.now() >= end };
}
