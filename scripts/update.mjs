#!/usr/bin/env node
// Coleta eShop Brasil + Metacritic e gera os arquivos que o app lê (site/data).
// Roda no GitHub Actions a cada 2 horas. Não precisa de dependências.
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { log, warn, readJSON, writeJSON, hash, pool, deadlineIn, diag } from './lib/util.mjs';
import * as eshop from './lib/eshop.mjs';
import * as mc from './lib/metacritic.mjs';
import { buildMatcher, guessSlug, norm, urlTitle, editionCuts } from './lib/match.mjs';
import { parsePushConfig } from './lib/webpush.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'site', 'data');
const STATE = path.join(ROOT, 'state');
const OUTBOX = process.env.OUTBOX || path.join(process.env.RUNNER_TEMP || os.tmpdir(), 'radar-outbox.json');

const MODE = (process.env.MODE || 'auto').toLowerCase(); // auto | completo
const FULL = MODE === 'completo' || MODE === 'full';
const now = new Date();
const nowISO = now.toISOString();
const today = nowISO.slice(0, 10);
const HOUR = 3600e3;
const DAY = 24 * HOUR;

const state = readJSON(path.join(STATE, 'state.json'), {});
const cache = readJSON(path.join(STATE, 'mc-cache.json'), {});
const hist = readJSON(path.join(STATE, 'hist.json'), {}); // nsuid → [[data, preço], ...]
const prevCatalog = readJSON(path.join(DATA, 'catalog.json'), null);
const prevPrices = readJSON(path.join(DATA, 'prices.json'), {})?.p || {};
const prevMeta = readJSON(path.join(DATA, 'meta.json'), {});
for (const k of ['prev', 'seen', 'low', 'pending', 'tried']) state[k] ||= {};
state.runs = (state.runs || 0) + 1;
state.since ||= nowISO.slice(0, 10); // início do histórico de preços
const firstRun = !Object.keys(state.prev).length;
const sources = {};

// Orçamento de tempo para detalhes do Metacritic (primeira execução é curta
// para o app ficar no ar rápido; as seguintes completam o restante).
const hasCache = Object.keys(cache).length > 0;
const MC_BUDGET = Number(process.env.MC_BUDGET_MIN) || (hasCache ? 25 : 6);

// ------------------------------------------------------------------ eShop
let items = [];
let dlcItems = [];
try {
  const hits = await eshop.crawlCatalog();
  if (hits[0]) log('Amostra de campos (Algolia):', Object.keys(hits[0]).sort().join(', '));
  items = hits.map(eshop.normalizeHit).filter((x) => x.title);
  const byKind = items.reduce((a, x) => ((a[x.kind] = (a[x.kind] || 0) + 1), a), {});
  log(`eShop: tipos → jogos ${byKind.g || 0}, pacotes ${byKind.b || 0}, melhorias ${byKind.u || 0}, DLC ${byKind.d || 0}`);
  log('Amostra normalizada:', JSON.stringify(items.find((x) => x.kind === 'g') || items[0]));
  // DLC fica de fora do catálogo; só entra se for o próprio "jogo" de uma página do Metacritic (ex.: expansões).
  dlcItems = items.filter((x) => x.kind === 'd' && x.reg !== null && x.buy !== false);
  items = items.filter((x) => x.kind !== 'd');
  // Remove duplicatas pelo nsuid (o índice às vezes repete o mesmo produto).
  const byId = new Map();
  for (const it of items) {
    const id = it.nsuid || it.oid;
    if (!byId.has(id)) byId.set(id, it);
  }
  items = [...byId.values()];
  sources.eshop = items.length ? 'ok' : 'vazio';
  if (!items.length) throw new Error('nenhum item');
} catch (e) {
  warn(`eShop indisponível: ${e.message}. Usando o catálogo anterior.`);
  sources.eshop = 'erro: ' + e.message.slice(0, 120);
  items = (prevCatalog?.games || []).map((g) => ({
    oid: g.n,
    nsuid: /^\d{14}$/.test(g.n) ? g.n : null,
    title: g.t,
    url: g.u,
    plat: g.p,
    img: g.i,
    rd: g.r,
    kind: g.k || 'g',
    reg: prevPrices[g.n]?.[0] ?? null,
    sale: prevPrices[g.n]?.length > 3 ? prevPrices[g.n][3] : null,
    dealFlag: !!state.seen[g.n],
  }));
}

// ------------------------------------------------------------------ Loja dos EUA
// O índice da loja brasileira não lista todos os jogos à venda no Brasil (ex.: Big Walk) e traduz muitos nomes
// ("Indiana Jones e o Grande Círculo"). A loja dos EUA usa os mesmos códigos (nsuid) das Américas: dá o nome em
// inglês dos itens brasileiros e revela jogos que faltam no índice brasileiro, conferidos depois na API oficial
// de preços do Brasil. A varredura dos EUA roda uma vez por dia; o resultado fica em state.
state.usAlt ||= {};
state.usOnly ||= {};
let usCandidates = null; // itens dos EUA fora do índice brasileiro (só nas execuções com varredura dos EUA)
const usDue = sources.eshop === 'ok' && (FULL || !state.usAt || !state.foraBR || now - Date.parse(state.usAt) > 20 * HOUR);
if (usDue) {
  try {
    const usHits = await eshop.crawlCatalog({ index: eshop.US_INDEX, label: 'eShop EUA' });
    const us = usHits.map(eshop.normalizeHit).filter((x) => x.title && x.nsuid);
    const brIds = new Set([...items, ...dlcItems].map((x) => x.nsuid).filter(Boolean));
    const byId = new Map(us.map((x) => [x.nsuid, x]));
    const alt = {};
    for (const it of items) {
      const u = it.nsuid && byId.get(it.nsuid);
      if (u && norm(u.title) !== norm(it.title) && norm(u.title) !== urlTitle(it.url)) alt[it.nsuid] = u.title;
    }
    state.usAlt = alt;
    usCandidates = us.filter((u) => !brIds.has(u.nsuid) && (u.kind === 'g' || u.kind === 'b'));
    state.usAt = nowISO;
    sources.eua = 'ok';
    log(`eShop EUA: ${us.length} itens; ${Object.keys(alt).length} nomes em inglês diferentes; ${usCandidates.length} jogos fora do índice brasileiro`);
  } catch (e) {
    warn(`eShop EUA indisponível: ${e.message}`);
    sources.eua = 'erro';
  }
}
for (const it of items) if (it.nsuid && state.usAlt[it.nsuid]) it.alt = state.usAlt[it.nsuid];
// Jogos achados pela loja dos EUA e confirmados à venda no Brasil em execuções anteriores.
const brIdsNow = new Set(items.map((x) => x.nsuid).filter(Boolean));
for (const [n, o] of Object.entries(state.usOnly)) {
  if (brIdsNow.has(n)) {
    delete state.usOnly[n]; // passou a aparecer no índice brasileiro
    continue;
  }
  items.push({ oid: n, nsuid: n, title: o.t, url: o.u, plat: o.p, img: o.i, rd: o.r, kind: o.k || 'g', reg: null, sale: null, dealFlag: false, buy: true, pre: !!o.v, src: 'us' });
}

// ------------------------------------------------------------------ Preços oficiais
const fullPriceSync = FULL || !state.priceSyncAt || now - Date.parse(state.priceSyncAt) > 20 * HOUR;
const needApi = items.filter(
  (x) => x.nsuid && (fullPriceSync || x.dealFlag || x.reg === null || state.seen[x.nsuid])
);
let api = new Map();
try {
  api = await eshop.fetchPrices(needApi.map((x) => x.nsuid));
  sources.precos = api.size ? 'ok' : 'vazio';
  if (fullPriceSync && api.size > needApi.length * 0.5) state.priceSyncAt = nowISO;
} catch (e) {
  warn(`API de preços falhou: ${e.message}`);
  sources.precos = 'erro';
}

const prices = {};
const events = [];
/** Calcula o preço do item (API oficial > catálogo > execução anterior) e registra promoção e histórico. */
function applyPrice(it, apiMap) {
  const id = it.nsuid || it.oid;
  let a = it.nsuid ? apiMap.get(it.nsuid) : null;
  if (a && a.reg === null && a.status === 'sales_termination') {
    it.buy = false; // a loja encerrou a venda: nada de preço antigo
    return false;
  }
  if (a && a.reg === null) a = null; // produto sem preço na API: usa o do catálogo
  const pe = prevPrices[id];
  let reg = a?.reg ?? it.reg ?? pe?.[0] ?? null;
  let sale = a ? a.sale : it.sale;
  let end = a?.end || (sale !== null && pe?.length > 3 && pe[3] === sale ? pe[4] : '');
  if (reg === null || reg === undefined) return false;
  if (sale !== null && (sale >= reg || (end && Date.parse(end) < now))) {
    sale = null;
    end = '';
  }
  const fin = sale ?? reg;
  const prevFin = state.prev[id];
  if (sale !== null) {
    if (!state.seen[id]) {
      state.seen[id] = a?.start || nowISO;
      if (!firstRun && prevFin !== undefined) events.push([id, 'n', prevFin, fin, reg]);
    } else if (prevFin !== undefined && fin < prevFin - 0.001) {
      events.push([id, 'd', prevFin, fin, reg]);
    }
  } else {
    delete state.seen[id];
    if (!firstRun && prevFin !== undefined && fin < prevFin - 0.001) events.push([id, 'd', prevFin, fin, reg]);
  }
  const low = state.low[id];
  if (!low || fin < low[0] - 0.001) state.low[id] = [fin, today];
  state.prev[id] = fin;
  // Histórico: um ponto por mudança de preço (no máximo um por dia).
  const h = (hist[id] ||= []);
  const last = h[h.length - 1];
  if (!last || Math.abs(last[1] - fin) > 0.001) {
    if (last && last[0] === today) {
      last[1] = fin;
      const before = h[h.length - 2];
      if (before && Math.abs(before[1] - fin) < 0.001) h.pop();
    } else h.push([today, fin]);
    if (h.length > 400) h.splice(0, h.length - 400);
  }
  // [preço normal, menor preço visto, data do menor preço, (preço promocional, fim da promoção, início)]
  const entry = [reg, state.low[id][0], state.low[id][1]];
  if (sale !== null) entry.push(sale, end || '', state.seen[id]);
  prices[id] = entry;
  return true;
}
for (const it of items) applyPrice(it, api);
// Jogos vindos da loja dos EUA que deixaram de ser vendidos no Brasil saem do catálogo.
items = items.filter((it) => {
  if (it.src !== 'us') return true;
  const ok = !!prices[it.nsuid] && api.has(it.nsuid);
  if (!ok && sources.precos === 'ok') delete state.usOnly[it.nsuid];
  return ok || sources.precos !== 'ok';
});
const onSale = (id) => (prices[id]?.length || 0) > 3;
log(`Preços: ${Object.keys(prices).length} itens, ${Object.keys(prices).filter(onSale).length} em promoção, ${events.length} novidades`);

// ------------------------------------------------------------------ Metacritic
const blockedMsg = () => (mc.isBlocked() ? ' (Metacritic bloqueou ou está fora do ar; tentará de novo na próxima execução)' : '');
const finderDue = FULL || !state.finderAt || now - Date.parse(state.finderAt) > 20 * HOUR || !hasCache;
let finderErrors = 0;
try {
  if (!state.mcIds || !state.mcIds[2] || now - Date.parse(state.mcIdsAt || 0) > 7 * DAY) {
    state.mcIds = await mc.discoverPlatformIds(state.mcIds || {});
    state.mcIdsAt = nowISO;
  }
  if (finderDue) {
    let n = 0;
    const upsert = (bit, fromUserList) => (x) => {
      if (!x.slug) return;
      const c = (cache[x.slug] ||= {});
      c.t = x.t || c.t;
      if (fromUserList) c.us = 1; // apareceu na lista por nota de usuários
      if (x.r) c.r = x.r;
      if (x.i) c.i = x.i;
      c.on = (c.on || 0) | bit;
      if (x.fm !== null && x.fm !== undefined) [c[`f${bit}m`], c[`f${bit}mc`]] = [x.fm, x.fmc ?? c[`f${bit}mc`]];
      if (x.fu !== null && x.fu !== undefined) [c[`f${bit}u`], c[`f${bit}uc`]] = [x.fu, x.fuc ?? c[`f${bit}uc`]];
      n++;
    };
    let first = true;
    for (const bit of [2, 1]) {
      const id = state.mcIds?.[bit];
      if (!id) {
        warn(`Sem ID da plataforma ${mc.PNAME[bit]} no Metacritic; pulando a lista dessa plataforma.`);
        continue;
      }
      for (const [sortBy, maxPages] of [['-metaScore', 400], ['-userScore', bit === 2 ? 20 : 40]]) {
        try {
          const r = await mc.finderAll({
            platformId: id,
            sortBy,
            maxPages,
            onItem: (x) => {
              if (first) {
                first = false;
                log('Amostra (finder):', JSON.stringify(x));
              }
              upsert(bit, sortBy === '-userScore')(x);
            },
          });
          log(`Metacritic ${mc.PNAME[bit]} ${sortBy}: ${r.pages} páginas, total ${r.total ?? '?'}`);
        } catch (e) {
          finderErrors++;
          warn(`finder ${mc.PNAME[bit]} ${sortBy}: ${e.message}`);
        }
        if (mc.isBlocked()) break;
      }
    }
    if (n) state.finderAt = nowISO;
    log(`Metacritic: ${Object.keys(cache).length} jogos conhecidos`);
  }
  sources.metacritic = mc.isBlocked() ? 'indisponível' : finderErrors ? `parcial (${finderErrors} listas falharam)` : 'ok';
} catch (e) {
  warn(`Metacritic (listas): ${e.message}`);
  sources.metacritic = 'erro: ' + e.message.slice(0, 120);
}

// Cruzamento inicial eShop ↔ Metacritic
const hasScore = (c) =>
  [c.f1m, c.f2m, c.f1u, c.f2u].some((v) => v !== null && v !== undefined) ||
  (c.us && !c.d) ||
  (c.d && [c.d.gm, c.d.gu, c.d.s1m, c.d.s2m, c.d.s1u, c.d.s2u].some((v) => v !== null && v !== undefined));
const entriesFor = () =>
  Object.entries(cache)
    .filter(([, c]) => c.t && !c.miss)
    .map(([slug, c]) => ({ slug, t: c.d?.t || c.t, r: c.d?.s2r || c.d?.s1r || c.r, on: c.d?.on ?? c.on ?? 0, weight: c.d?.gmc ?? c.f1mc ?? c.f2mc ?? 0 }));
let matcher = buildMatcher(entriesFor());
const matchAll = () => {
  let m = 0;
  for (const it of items) {
    it.slug = matcher(it);
    if (it.slug) m++;
  }
  return m;
};
let matched = matchAll();
log(`Cruzamento: ${matched}/${items.length} itens da eShop ligados ao Metacritic`);

// Detalhes por jogo (notas por plataforma e de usuários), dentro do orçamento de tempo.
const budget = deadlineIn(MC_BUDGET);
const onSaleSlugs = new Set(items.filter((x) => x.slug && onSale(x.nsuid || x.oid)).map((x) => x.slug));
const matchedSlugs = new Set(items.filter((x) => x.slug).map((x) => x.slug));
function ttlFor(c) {
  const rd = c.d?.s2r || c.d?.s1r || c.d?.r || c.r;
  const age = rd && /^\d{4}/.test(rd) ? now - Date.parse(rd.length === 4 ? `${rd}-01-01` : rd) : Infinity;
  if (age < 45 * DAY) return 1 * DAY;
  if (age < 365 * DAY) return 7 * DAY;
  return onSaleSlugs.has(c._slug) ? 10 * DAY : 30 * DAY;
}
const queue = Object.entries(cache)
  .filter(([slug, c]) => {
    c._slug = slug;
    if (c.miss && now - Date.parse(c.f || 0) < 14 * DAY) return false;
    if (!hasScore(c) && !matchedSlugs.has(slug)) return false;
    if (c.d && c.d.dv !== mc.DETAIL_VERSION) return true; // faltam campos novos (distribuição das notas)
    return !c.f || now - Date.parse(c.f) > ttlFor(c);
  })
  .map(([slug, c]) => ({
    slug,
    pri: (!c.f ? 4 : c.d && c.d.dv !== mc.DETAIL_VERSION ? 3 : 0) + (onSaleSlugs.has(slug) ? 2 : 0) + (matchedSlugs.has(slug) ? 1 : 0),
    pop: c.d?.gmc ?? Math.max(c.f1mc || 0, c.f2mc || 0),
  }))
  .sort((a, b) => b.pri - a.pri || b.pop - a.pop);
log(`Metacritic: ${queue.length} jogos precisam de detalhes; orçamento ${MC_BUDGET} min`);
let done = 0;
let firstDetail = true;
await pool(
  queue,
  3,
  async ({ slug }) => {
    try {
      const d = await mc.gameDetail(slug);
      const c = cache[slug];
      c.f = nowISO;
      if (!d) {
        c.miss = true;
        return;
      }
      delete c.miss;
      c.d = d;
      c.on = (c.on || 0) | d.on;
      done++;
      if (firstDetail) {
        firstDetail = false;
        log('Amostra (detalhe):', JSON.stringify(d).slice(0, 600));
      }
    } catch (e) {
      if (!mc.isBlocked()) warn(`detalhe ${slug}: ${e.message}`);
    }
  },
  { delay: 250, shouldStop: () => budget.over() || mc.isBlocked() }
);
log(`Metacritic: ${done} detalhes atualizados nesta execução${blockedMsg()}`);

// Itens em promoção sem correspondência: tenta o slug provável (limitado por execução).
// Sem a lista de Switch 2 do Metacritic, os jogos de Switch 2 da eShop também entram nos palpites.
const s2ListMissing = !state.mcIds?.[2];
const guessList = items
  .filter((x) => !x.slug && x.kind !== 'u' && (onSale(x.nsuid || x.oid) || (s2ListMissing && x.plat & 2)))
  .sort((a, b) => Number(onSale(b.nsuid || b.oid)) - Number(onSale(a.nsuid || a.oid)) || (b.plat & 2) - (a.plat & 2))
  .map((x) => ({ it: x, slug: guessSlug(x.title) }))
  .filter(({ slug }) => slug && !cache[slug] && (!state.tried[slug] || now - Date.parse(state.tried[slug]) > 30 * DAY))
  .slice(0, budget.over() || mc.isBlocked() ? 0 : s2ListMissing ? 100 : 60);
let guessed = 0;
await pool(
  guessList,
  3,
  async ({ slug }) => {
    let d;
    try {
      d = await mc.gameDetail(slug);
    } catch {
      return; // falha de rede: tenta de novo numa próxima execução
    }
    if (d && d.on) {
      cache[slug] = { t: d.t, r: d.r, i: d.i, on: d.on, d, f: nowISO };
      delete state.tried[slug];
      guessed++;
    } else state.tried[slug] = nowISO;
  },
  { delay: 250, shouldStop: () => budget.left() < -5 * 60e3 || mc.isBlocked() }
);
if (guessed) {
  matcher = buildMatcher(entriesFor());
  matched = matchAll();
  log(`Palpites de slug: +${guessed} jogos; cruzamento agora ${matched}/${items.length}`);
}
// ------------------------------------------------------------------ Jogos do Metacritic sem produto na eShop BR
// 1) jogos que faltam no índice brasileiro: procura na loja dos EUA e confirma o preço do Brasil na API oficial;
// 2) expansões que o Metacritic lista como jogo: liga ao DLC da loja brasileira (só com nome idêntico).
{
  const scoredSlugs = new Set(Object.entries(cache).filter(([, c]) => c.t && !c.miss && hasScore(c)).map(([slug]) => slug));
  const linkedSlugs = () => new Set(items.filter((x) => x.slug && x.kind !== 'u').map((x) => x.slug));
  let linked = linkedSlugs();
  const before = [...scoredSlugs].filter((s) => !linked.has(s)).length;
  const check = [];
  if (usCandidates?.length) {
    for (const u of usCandidates) {
      const slug = matcher(u);
      if (slug && scoredSlugs.has(slug) && !linked.has(slug)) check.push(Object.assign(u, { slug, src: 'us' }));
    }
  }
  const dlcCands = [];
  for (const d of dlcItems) {
    const slug = matcher(d, { exact: true });
    if (slug && scoredSlugs.has(slug) && !linked.has(slug)) dlcCands.push(Object.assign(d, { slug }));
  }
  let addedUs = 0;
  let addedDlc = 0;
  let api2 = new Map();
  const api2Status = new Map();
  if (check.length || dlcCands.length) {
    try {
      api2 = await eshop.fetchPrices([...check, ...dlcCands].map((x) => x.nsuid));
    } catch (e) {
      warn(`conferência de preços falhou: ${e.message}`);
    }
    for (const [id, a] of api2) api2Status.set(id, a.status || '');
    for (const u of check) {
      const a = api2.get(u.nsuid);
      if (!a || a.reg === null) continue; // não é vendido no Brasil
      u.reg = null;
      u.sale = null;
      u.buy = true;
      if (applyPrice(u, api2)) {
        items.push(u);
        state.usOnly[u.nsuid] = { t: u.title, u: u.url, i: u.img, r: u.rd, p: u.plat, k: u.kind, v: u.pre ? 1 : undefined };
        addedUs++;
      }
    }
    linked = linkedSlugs();
    for (const d of dlcCands) {
      if (linked.has(d.slug)) continue;
      if (applyPrice(d, api2)) {
        items.push(d);
        linked.add(d.slug);
        addedDlc++;
      }
    }
  }
  linked = linkedSlugs();
  // Jogos que existem na loja dos EUA, mas que a tabela oficial do Brasil diz não vender aqui (refeito 1×/dia).
  if (usCandidates) {
    const fora = {};
    for (const u of check) {
      if (linked.has(u.slug) || fora[u.slug] || !api2Status.has(u.nsuid)) continue; // sem resposta: não afirma nada
      fora[u.slug] = { eua: u.title, status: api2Status.get(u.nsuid) || '?' };
    }
    state.foraBR = fora;
    const byStatus = Object.values(fora).reduce((a, f) => ((a[f.status] = (a[f.status] || 0) + 1), a), {});
    log(`Na loja dos EUA, mas não vendidos no Brasil: ${Object.keys(fora).length} ${JSON.stringify(byStatus)}`);
  }
  const after = [...scoredSlugs].filter((s) => !linked.has(s)).length;
  log(
    `Jogos com nota sem produto na eShop BR: ${before} → ${after}` +
      ` (+${addedUs} achados pela loja dos EUA de ${check.length} conferidos, +${addedDlc} expansões)`
  );
  diag.semProduto = { antes: before, depois: after, eua: { conferidos: check.length, aVenda: addedUs }, dlc: addedDlc };
}

// Limpa tentativas antigas para o estado não crescer sem limite.
for (const [k, v] of Object.entries(state.tried)) if (now - Date.parse(v) > 45 * DAY) delete state.tried[k];

// ------------------------------------------------------------------ Saída
const prune = (o) => {
  for (const k of Object.keys(o)) if (o[k] === null || o[k] === undefined || o[k] === '' || (Array.isArray(o[k]) && !o[k].length)) delete o[k];
  return o;
};
function mcOut(c) {
  const d = c.d;
  if (d) {
    // Com detalhes, vale a lista real de plataformas do jogo.
    const o = { t: d.t || c.t, l: d.l, gm: d.gm, gmc: d.gmc, gu: d.gu, guc: d.guc, r: d.r || c.r, i: d.i || c.i, on: d.on || 0 };
    if (d.gmd) o.gmd = d.gmd;
    if (d.gud) o.gud = d.gud;
    for (const b of [1, 2]) {
      if (!(d.on & b)) continue;
      for (const f of ['m', 'mc', 'md', 'u', 'uc', 'ud', 'r']) if (d[`s${b}${f}`] !== undefined) o[`s${b}${f}`] = d[`s${b}${f}`];
    }
    if (d.pl?.length > 1) o.pl = d.pl;
    if (d.g?.length) o.g = d.g;
    // Nota sem nenhuma avaliação (o Metacritic manda 0) não é nota.
    for (const [sk, ck] of [['gm', 'gmc'], ['gu', 'guc'], ['s1m', 's1mc'], ['s1u', 's1uc'], ['s2m', 's2mc'], ['s2u', 's2uc']]) if (o[ck] === 0) delete o[sk];
    return prune(o);
  }
  const o = { t: c.t, r: c.r, i: c.i, on: c.on, x: 1 };
  for (const b of [1, 2]) {
    if (!(c.on & b)) continue;
    o[`s${b}m`] = c[`f${b}m`];
    o[`s${b}mc`] = c[`f${b}mc`];
    o[`s${b}u`] = c[`f${b}u`];
    o[`s${b}uc`] = c[`f${b}uc`];
  }
  const best = [2, 1].find((b) => o[`s${b}m`] !== undefined && o[`s${b}m`] !== null);
  if (best) [o.gm, o.gmc] = [o[`s${best}m`], o[`s${best}mc`]];
  const bestU = [2, 1].find((b) => o[`s${b}u`] !== undefined && o[`s${b}u`] !== null);
  if (bestU) [o.gu, o.guc] = [o[`s${bestU}u`], o[`s${bestU}uc`]];
  return prune(o);
}
const mcData = {};
for (const [slug, c] of Object.entries(cache)) {
  if (c.miss || !c.t) continue;
  const o = mcOut(c);
  if (!o.on) continue; // não está em Switch/Switch 2
  if (['gm', 'gu', 's1m', 's2m', 's1u', 's2u'].some((k) => o[k] !== undefined)) mcData[slug] = o;
}
// Páginas duplicadas no Metacritic: "The Witcher 3: Wild Hunt" e "The Witcher 3: Wild Hunt – Complete Edition".
// A loja vende só a edição; a página do jogo-base passa a apontar para o mesmo produto (campo "a" do item).
{
  const linkedOut = new Set(items.filter((x) => x.slug && x.kind !== 'u').map((x) => x.slug));
  const baseKey = (t) => {
    const n = norm(t);
    return [n, ...editionCuts(t), n.replace(/\s(complete|definitive|ultimate|deluxe|special|game of the year|goty|enhanced|hd|remastered)( edition)?$/, '')];
  };
  const byBase = new Map();
  for (const it of items) {
    if (!it.slug || it.kind === 'u' || !mcData[it.slug]) continue;
    for (const k of baseKey(mcData[it.slug].t)) if (k) (byBase.get(k) || byBase.set(k, []).get(k)).push(it);
  }
  let aliases = 0;
  for (const [slug, m] of Object.entries(mcData)) {
    if (linkedOut.has(slug)) continue;
    const cands = byBase.get(norm(m.t));
    if (!cands?.length) continue;
    for (const it of cands) if (it.slug !== slug && it.plat & (m.on || 3)) (it.alias ||= new Set()).add(slug);
    aliases++;
  }
  if (aliases) log(`Páginas do Metacritic ligadas a produtos de outra edição: ${aliases}`);
}
// "ne": existe na eShop dos EUA, mas não é vendido no Brasil (o app explica isso nos detalhes).
{
  const linkedOut = new Set(items.filter((x) => x.slug && x.kind !== 'u').flatMap((x) => [x.slug, ...(x.alias || [])]));
  for (const slug of Object.keys(state.foraBR || {})) if (mcData[slug] && !linkedOut.has(slug)) mcData[slug].ne = 1;
}
const games = items
  .map((it) =>
    prune({
      n: it.nsuid || it.oid,
      t: it.title,
      p: it.plat,
      u: it.url,
      i: it.img,
      r: it.rd,
      k: it.kind === 'g' ? undefined : it.kind,
      s: it.slug && mcData[it.slug] ? it.slug : undefined,
      x: it.buy === false && !prices[it.nsuid || it.oid] ? 1 : undefined, // na loja, mas fora de venda
      a: it.alias?.size ? [...it.alias] : undefined, // outras páginas do Metacritic do mesmo jogo
      pv: it.pre && (!it.rd || it.rd >= today) ? 1 : undefined, // em pré-venda
    })
  )
  .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));

if (!Object.keys(prices).length && Object.keys(prevPrices).length) {
  warn('Nenhum preço obtido; mantendo o arquivo de preços anterior.');
  Object.assign(prices, prevPrices);
}
const catalogBody = { games, mc: mcData };
const pricesBody = { p: prices };
const cv = hash(JSON.stringify(catalogBody));
const pv = hash(JSON.stringify(pricesBody));
if (cv !== prevMeta.cv || !fs.existsSync(path.join(DATA, 'catalog.json'))) {
  const size = writeJSON(path.join(DATA, 'catalog.json'), { v: cv, gen: nowISO, ...catalogBody });
  log(`catalog.json: ${(size / 1024).toFixed(0)} KB (${games.length} itens eShop, ${Object.keys(mcData).length} jogos com nota)`);
}
if (pv !== prevMeta.pv || !fs.existsSync(path.join(DATA, 'prices.json'))) {
  const size = writeJSON(path.join(DATA, 'prices.json'), { v: pv, gen: nowISO, ...pricesBody });
  log(`prices.json: ${(size / 1024).toFixed(0)} KB`);
}

if (mc.isBlocked()) sources.metacritic = 'indisponível (mantidos os dados anteriores)';
// Histórico em 100 fatias (pelos 2 últimos dígitos do nsuid): o app baixa só a fatia do jogo aberto.
if (sources.eshop === 'ok') {
  // Mantém o histórico de jogos que continuam na loja (mesmo sem preço hoje); descarta os que saíram.
  const inCatalog = new Set(items.map((it) => it.nsuid).filter(Boolean));
  for (const id of Object.keys(hist)) if (!prices[id] && !inCatalog.has(id)) delete hist[id];
}
const shards = {};
for (const [id, h] of Object.entries(hist)) {
  const key = /\d\d$/.test(id) ? id.slice(-2) : hash(id).slice(0, 2);
  (shards[key] ||= {})[id] = h;
}
for (const [key, data] of Object.entries(shards)) writeJSON(path.join(DATA, 'hist', `${key}.json`), data);
const hv = hash(JSON.stringify(hist));
const withDetail = Object.values(cache).filter((c) => c.d && !c.miss).length;
const scored = Object.keys(mcData).length;
const meta = {
  status: 'ok',
  cv,
  pv,
  hv,
  updatedAt: nowISO,
  pricesAt: sources.eshop === 'ok' || sources.precos === 'ok' ? nowISO : prevMeta.pricesAt || null,
  catalogAt: cv !== prevMeta.cv ? nowISO : prevMeta.catalogAt || nowISO,
  mcListsAt: state.finderAt || null,
  counts: {
    eshop: games.length,
    deals: Object.keys(prices).filter(onSale).length,
    scored,
    matched: games.filter((g) => g.s).length,
    detailed: withDetail,
    detailedV2: Object.values(cache).filter((c) => c.d && !c.miss && c.d.dv === mc.DETAIL_VERSION).length,
  },
  sources,
  since: state.since,
  run: state.runs,
};
writeJSON(path.join(DATA, 'meta.json'), meta, { pretty: true });

// ------------------------------------------------------------------ Notificações push
const pushCfgs = parsePushConfig(process.env.PUSH_CONFIG);
const titleOf = new Map(items.map((x) => [x.nsuid || x.oid, x]));
const bestScore = (it) => {
  const m = it?.slug && mcData[it.slug];
  if (!m) return null;
  const b = it.plat & 2 && m.s2m != null ? 2 : 1;
  return m[`s${b}m`] ?? m.gm ?? null;
};
for (const [id, type, from, to, reg] of events) state.pending[id] = [type, from, to, reg, nowISO];
for (const [id, p] of Object.entries(state.pending)) if (now - Date.parse(p[4]) > 3 * DAY) delete state.pending[id];
let pendingIds = Object.keys(state.pending);
if (pendingIds.length > 400) {
  pendingIds.sort((a, b) => (bestScore(titleOf.get(b)) || 0) - (bestScore(titleOf.get(a)) || 0));
  for (const id of pendingIds.slice(400)) delete state.pending[id];
  pendingIds = pendingIds.slice(0, 400);
}
let outbox = null;
if (process.env.TEST_PUSH === 'true') {
  outbox = { type: 'test', at: nowISO };
} else if (pushCfgs.length && pendingIds.length) {
  const minHours = Math.min(...pushCfgs.map((c) => Number(c.prefs?.minHours) || 4));
  if (!state.lastPushAt || now - Date.parse(state.lastPushAt) >= minHours * HOUR - 10 * 60e3) {
    const top = pendingIds
      .map((id) => {
        const [, , to, reg] = state.pending[id];
        const it = titleOf.get(id);
        const pct = reg ? Math.round((1 - to / reg) * 100) : 0;
        const sc = bestScore(it);
        return { id, t: it?.title || id, to, pct, sc, rel: (sc ?? 60) * (pct || 1) };
      })
      .sort((a, b) => b.rel - a.rel)
      .slice(0, 5)
      .map((x) => [x.id, x.t.slice(0, 60), x.to, x.pct, x.sc]);
    outbox = { type: 'deals', at: nowISO, pv, cv, n: pendingIds.length, ids: pendingIds.slice(0, 80), top };
    state.lastPushAt = nowISO;
    state.pending = {};
  }
}
if (outbox) {
  writeJSON(OUTBOX, outbox);
  log(`Notificação preparada (${outbox.type}) em ${OUTBOX}`);
} else if (fs.existsSync(OUTBOX)) fs.rmSync(OUTBOX);

// ------------------------------------------------------------------ Estado
for (const c of Object.values(cache)) delete c._slug;
const ids = new Set(Object.keys(prices));
for (const k of ['prev', 'low']) for (const id of Object.keys(state[k])) if (!ids.has(id) && sources.eshop === 'ok') delete state[k][id];
writeJSON(path.join(STATE, 'state.json'), state);
writeJSON(path.join(STATE, 'hist.json'), hist);
writeJSON(path.join(STATE, 'mc-cache.json'), sortKeys(cache));
writeJSON(
  path.join(STATE, 'diagnostico.json'),
  { at: nowISO, segundos: Math.round((Date.now() - now) / 1000), contagens: meta.counts, fontes: sources, ...eshop.stats(), ...mc.stats(), ...diag },
  { pretty: true }
);
log('Resumo:', JSON.stringify({ ...meta.counts, ...eshop.stats(), ...mc.stats(), fontes: sources }));

function sortKeys(o) {
  const out = {};
  for (const k of Object.keys(o).sort()) out[k] = o[k];
  return out;
}
