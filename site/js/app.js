/* Radar Switch — app (ES module). Depende de js/shared.js (window.RS). */
const RS = window.RS;
const APP_VERSION = '1.2.0';

// ------------------------------------------------------------------ utilidades
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const view = $('#view');
const yearOf = (d) => (d && /^\d{4}/.test(d) ? d.slice(0, 4) : '');
const fmtN = (n) => (n === null || n === undefined ? '0' : Number(n).toLocaleString('pt-BR'));
const debounce = (fn, ms) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const ICON = {
  heart:
    '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-9.2-9.3C1.6 7.4 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.4 0 5.6 3.4 4.4 6.7C19.5 15.4 12 20 12 20Z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.6 2.6L16 9.6"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.8a1 1 0 0 0 1-.8L21 7H6"/></svg>',
  share: '<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
  upload: '<svg viewBox="0 0 24 24"><path d="M12 21V9M7 14l5-5 5 5M5 3h14"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
};

const fmtDate = (iso, time = false) => {
  const only = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (only) return `${only[3]}/${only[2]}/${only[1]}`;
  const d = new Date(iso);
  if (isNaN(d)) return '';
  return d.toLocaleString('pt-BR', time ? { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' });
};
function timeAgo(iso) {
  const ms = Date.now() - Date.parse(iso);
  if (!(ms >= 0)) return '';
  const m = Math.round(ms / 60000);
  if (m < 1) return 'agora mesmo';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} dia${d > 1 ? 's' : ''}`;
}
function endsLabel(iso) {
  const ms = Date.parse(iso) - Date.now();
  if (!(ms > 0)) return '';
  const h = ms / 3600e3;
  if (h < 24) return `acaba em ${Math.max(1, Math.round(h))} h`;
  return `até ${new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}`;
}
const metaCls = (v) => (v === null || v === undefined ? 'none' : v >= 75 ? 'good' : v >= 50 ? 'mixed' : 'bad');
const userCls = (v) => (v === null || v === undefined ? 'none' : v >= 7.5 ? 'good' : v >= 5 ? 'mixed' : 'bad');

// ------------------------------------------------------------------ estado
const TABS = ['metascore', 'userscore', 'promocoes', 'desejos', 'carrinho', 'adquiridos', 'ajustes', 'buscar'];
const ALIAS = { criticos: 'metascore', usuarios: 'userscore' };
const DEFAULT_FILTERS = {
  metascore: { plat: 'ambos', min: 10, ajuste: false, eshop: false, promo: false, q: '' },
  userscore: { plat: 'ambos', min: 50, ajuste: false, eshop: false, promo: false, q: '' },
  promocoes: { modo: 'ofertas', plat: 'ambos', ordem: 'desconto', ordemPre: 'lancamento', minMeta: 0, max: 0, nota: true, melhoria: true, q: '' },
  desejos: { ordem: 'promo', escopo: 'tudo', q: '' },
  carrinho: { q: '' },
  adquiridos: { ordem: 'nome', q: '' },
  buscar: { q: '' },
};
const DEFAULT_PREFS = { base: 'versao', ownedMode: 'dim' };

function readLS(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) || 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
}
function writeLS(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* sem espaço */
  }
}
function loadFilters() {
  const saved = readLS('rs-filters', {});
  const old = { metascore: saved.criticos, userscore: saved.usuarios };
  const out = {};
  for (const k of Object.keys(DEFAULT_FILTERS)) out[k] = { ...DEFAULT_FILTERS[k], ...(old[k] || {}), ...(saved[k] || {}), q: '' };
  return out;
}
function saveFilters() {
  const copy = {};
  for (const [k, v] of Object.entries(state.filters)) copy[k] = { ...v, q: '' };
  writeLS('rs-filters', copy);
}

const state = {
  meta: null,
  catalog: null,
  prices: null,
  idx: null,
  settings: { ...RS.DEFAULT_SETTINGS },
  prefs: { ...DEFAULT_PREFS, ...readLS('rs-prefs', {}) },
  wishlist: {},
  cart: {},
  owned: {},
  ownN: new Set(),
  ownS: new Set(),
  budget: null,
  notified: {},
  localHist: {},
  histCache: new Map(),
  chartCache: new Map(),
  tab: 'metascore',
  filters: loadFilters(),
  rows: [],
  toVM: null,
  shown: 0,
  installEvt: null,
  swReg: null,
  sheetOpen: false,
  sheetKey: null,
  loading: false,
  pushCfg: null,
};
const savePrefs = () => writeLS('rs-prefs', state.prefs);

// ------------------------------------------------------------------ índices de dados
function buildIndex() {
  const games = state.catalog.games || [];
  const mc = state.catalog.mc || {};
  const prices = state.prices.p || {};
  const now = Date.now();
  const byN = new Map();
  const bySlug = new Map();
  for (const g of games) {
    g.pr = RS.priceInfo(prices[g.n], now);
    g._n = RS.norm(g.t);
    byN.set(g.n, g);
    // "a": outras páginas do Metacritic do mesmo jogo (ex.: jogo-base vendido só como Complete Edition)
    for (const sl of g.s ? [g.s, ...(g.a || [])] : g.a || []) {
      if (!bySlug.has(sl)) bySlug.set(sl, []);
      bySlug.get(sl).push(g);
    }
  }
  const mcList = [];
  for (const [slug, m] of Object.entries(mc)) {
    m.slug = slug;
    m._n = RS.norm(m.t);
    mcList.push(m);
  }
  state.idx = { games, mc, byN, bySlug, mcList };
}

/** Escolhe o produto da eShop para um jogo do Metacritic (versão pedida, mais barato). */
function productFor(m, bit, preferSale = false) {
  const ps = (state.idx.bySlug.get(m.slug) || []).filter((g) => g.k !== 'u');
  if (!ps.length) return null;
  const same = ps.filter((g) => g.p & bit);
  const pool = same.length ? same : ps;
  return [...pool].sort((a, b) => {
    if (preferSale) {
      const sa = a.pr && a.pr.sale !== null ? 0 : 1;
      const sb = b.pr && b.pr.sale !== null ? 0 : 1;
      if (sa !== sb) return sa - sb;
    }
    return (a.pr ? a.pr.final : 1e9) - (b.pr ? b.pr.final : 1e9);
  })[0];
}

/** Resolve uma chave "n:<nsuid>" ou "m:<slug>" para produto e jogo do Metacritic. */
function resolve(key) {
  if (!state.idx || !key) return { g: null, m: null };
  if (key.startsWith('n:')) {
    const g = state.idx.byN.get(key.slice(2)) || null;
    return { g, m: g && g.s ? state.idx.mc[g.s] || null : null };
  }
  const m = state.idx.mc[key.slice(2)] || null;
  return { g: m ? productFor(m, m.on & 2 ? 2 : 1) : null, m };
}

// ---------- pré-venda: tem preço e ainda não foi lançado (a loja marca "pv"; a data futura também vale)
function isPre(g) {
  if (!g || !g.pr) return false;
  const today = localDate();
  if (g.r && g.r <= today) return false;
  return g.pv === 1 || !!(g.r && g.r > today);
}
const preLabel = (g) => `Pré-venda${g.r ? ` · lança ${fmtDate(g.r).slice(0, 6)}${fmtDate(g.r).slice(8)}` : ''}`;

// ---------- "já possuo"
function refreshOwnedSets() {
  state.ownN = new Set();
  state.ownS = new Set();
  for (const o of Object.values(state.owned)) {
    if (o.n) state.ownN.add(o.n);
    if (o.s) state.ownS.add(o.s);
  }
}
function isOwned(g, m) {
  if (g && state.ownN.has(g.n)) return true;
  if (g && g.k === 'u') return false; // pacote de melhoria: só conta se o próprio pacote foi marcado
  const slug = (m && m.slug) || (g && g.s);
  return !!(slug && state.ownS.has(slug));
}
const hideOwned = () => state.prefs.ownedMode === 'hide';

// ------------------------------------------------------------------ notas conforme a base escolhida
function baseScore(m, bit, kind, strict = false) {
  if (!m) return { score: null, n: 0 };
  if (state.prefs.base === 'global') return kind === 'm' ? { score: m.gm ?? null, n: m.gmc || 0 } : { score: m.gu ?? null, n: m.guc || 0 };
  const v = RS.versionScores(m, bit);
  if (strict && v.bit !== bit) return { score: null, n: 0 }; // "Só Switch 2" + versão: sem cair na nota do Switch
  return kind === 'm' ? { score: v.meta, n: v.metaN } : { score: v.user, n: v.userN };
}

// ------------------------------------------------------------------ listas
function scoreRows(tab) {
  const kind = tab === 'metascore' ? 'm' : 'u';
  const f = state.filters[tab];
  const q = RS.norm(f.q);
  const rows = [];
  for (const m of state.idx.mcList) {
    let bit;
    if (f.plat === 's2') bit = 2;
    else if (f.plat === 's1') bit = 1;
    else bit = m.on & 2 && (m.s2m !== undefined || m.s2u !== undefined) ? 2 : m.on & 1 ? 1 : 2;
    if (f.plat !== 'ambos' && !(m.on & bit)) continue;
    const { score, n } = baseScore(m, bit, kind, f.plat !== 'ambos');
    if (score === undefined || score === null) continue;
    if (n < f.min) continue;
    const prod = productFor(m, bit, f.promo);
    if (f.eshop && !prod) continue;
    if (f.promo && !(prod && prod.pr && prod.pr.sale !== null)) continue;
    if (hideOwned() && isOwned(prod, m)) continue;
    if (q && !m._n.includes(q) && !(prod && prod._n.includes(q))) continue;
    rows.push({ m, bit, score, n, prod });
  }
  const mean = rows.reduce((a, r) => a + r.score, 0) / (rows.length || 1);
  const M = kind === 'm' ? 10 : 50;
  for (const r of rows) r.key = f.ajuste ? RS.bayes(r.score, r.n, mean, M) : r.score;
  rows.sort((a, b) => b.key - a.key || b.n - a.n);
  return rows;
}

function preorderRows() {
  const f = state.filters.promocoes;
  const q = RS.norm(f.q);
  const rows = [];
  for (const g of state.idx.games) {
    if (!isPre(g) || g.k === 'u' || g.k === 'd') continue;
    if (f.plat === 's2' && !(g.p & 2)) continue;
    if (f.plat === 's1' && !(g.p & 1)) continue;
    if (f.max && g.pr.final > f.max) continue;
    const m = g.s ? state.idx.mc[g.s] : null;
    if (hideOwned() && isOwned(g, m)) continue;
    if (q && !g._n.includes(q)) continue;
    rows.push({ g, p: g.pr, rd: g.r || '9999' });
  }
  const sorters = {
    lancamento: (a, b) => a.rd.localeCompare(b.rd) || a.p.final - b.p.final,
    preco: (a, b) => a.p.final - b.p.final || a.rd.localeCompare(b.rd),
    desconto: (a, b) => (b.p.sale !== null ? b.p.pct : 0) - (a.p.sale !== null ? a.p.pct : 0) || a.rd.localeCompare(b.rd),
  };
  rows.sort(sorters[f.ordemPre] || sorters.lancamento);
  return rows;
}

function dealRows() {
  const f = state.filters.promocoes;
  if (f.modo === 'prevenda') return preorderRows();
  const q = RS.norm(f.q);
  const rows = [];
  for (const g of state.idx.games) {
    const p = g.pr;
    if (!p || p.sale === null) continue;
    if (g.k === 'u' && !f.melhoria) continue;
    if (f.plat === 's2' && !(g.p & 2)) continue;
    if (f.plat === 's1' && !(g.p & 1)) continue;
    if (f.max && p.final > f.max) continue;
    const m = g.s ? state.idx.mc[g.s] : null;
    const bit = g.p & 2 ? 2 : 1;
    const meta = baseScore(m, bit, 'm').score;
    const user = baseScore(m, bit, 'u').score;
    if (f.nota && meta === null && user === null) continue;
    if (f.minMeta && !(meta !== null && meta >= f.minMeta)) continue;
    if (hideOwned() && isOwned(g, m)) continue;
    if (q && !g._n.includes(q)) continue;
    rows.push({ g, meta, user, p });
  }
  const sorters = {
    desconto: (a, b) => b.p.pct - a.p.pct || (b.meta ?? -1) - (a.meta ?? -1) || a.p.final - b.p.final,
    preco: (a, b) => a.p.final - b.p.final || b.p.pct - a.p.pct || (b.meta ?? -1) - (a.meta ?? -1),
    nota: (a, b) => (b.meta ?? -1) - (a.meta ?? -1) || b.p.pct - a.p.pct,
    usuarios: (a, b) => (b.user ?? -1) - (a.user ?? -1) || b.p.pct - a.p.pct,
    fim: (a, b) => (Date.parse(a.p.end) || 9e15) - (Date.parse(b.p.end) || 9e15) || b.p.pct - a.p.pct,
  };
  rows.sort(sorters[f.ordem] || sorters.desconto);
  return rows;
}

function entryRows(store, f) {
  const q = RS.norm(f.q);
  const rows = [];
  for (const w of Object.values(store)) {
    let g = w.n ? state.idx.byN.get(w.n) : null;
    const m = (g && g.s && state.idx.mc[g.s]) || (w.s && state.idx.mc[w.s]) || null;
    if (!g && m) g = productFor(m, m.on & 2 ? 2 : 1, true);
    if (q && !RS.norm(w.t).includes(q)) continue;
    rows.push({ w, g, m });
  }
  return rows;
}
const ENTRY_SORTERS = {
  promo: (a, b) => (b.g?.pr?.sale != null ? b.g.pr.pct : -1) - (a.g?.pr?.sale != null ? a.g.pr.pct : -1) || a.w.t.localeCompare(b.w.t, 'pt-BR'),
  nome: (a, b) => a.w.t.localeCompare(b.w.t, 'pt-BR'),
  preco: (a, b) => (a.g?.pr?.final ?? 1e9) - (b.g?.pr?.final ?? 1e9),
  valor: (a, b) => (b.g?.pr?.reg ?? -1) - (a.g?.pr?.reg ?? -1) || a.w.t.localeCompare(b.w.t, 'pt-BR'),
  lancamento: (a, b) => (a.g?.r || '9999').localeCompare(b.g?.r || '9999') || a.w.t.localeCompare(b.w.t, 'pt-BR'),
  recente: (a, b) => (b.w.at || '').localeCompare(a.w.at || ''),
};
/** Lista de desejos inteira (para as somas) e a parte visível conforme o escopo escolhido. */
function wishRows() {
  const f = state.filters.desejos;
  const all = entryRows(state.wishlist, f).sort(ENTRY_SORTERS[f.ordem] || ENTRY_SORTERS.promo);
  for (const r of all) r.pre = isPre(r.g);
  const shown = f.escopo === 'sem' ? all.filter((r) => !r.pre) : f.escopo === 'so' ? all.filter((r) => r.pre) : all;
  return Object.assign(shown, { all });
}
function ownedRows() {
  const f = state.filters.adquiridos;
  return entryRows(state.owned, f).sort(ENTRY_SORTERS[f.ordem] || ENTRY_SORTERS.nome);
}
const cartRows = () => entryRows(state.cart, state.filters.carrinho).sort((a, b) => (a.w.at || '').localeCompare(b.w.at || ''));

function searchRows() {
  const q = RS.norm(state.filters.buscar.q);
  if (q.length < 2) return [];
  const out = [];
  const seen = new Set();
  for (const g of state.idx.games) {
    if (!g._n.includes(q)) continue;
    out.push({ g });
    if (g.s) seen.add(g.s);
  }
  for (const m of state.idx.mcList) if (!seen.has(m.slug) && m._n.includes(q)) out.push({ m });
  const rank = (r) => {
    const n = r.g ? r.g._n : r.m._n;
    return (n === q ? 0 : n.startsWith(q) ? 1 : 2) * 1e6 - (r.g && r.g.s ? state.idx.mc[r.g.s]?.gmc || 0 : r.m?.gmc || 0);
  };
  out.sort((a, b) => rank(a) - rank(b));
  return out.slice(0, 150);
}

// ------------------------------------------------------------------ cartões
const keyOf = (g, m) => (g ? `n:${g.n}` : `m:${m.slug}`);

function platBadges(bits) {
  let s = '';
  if (bits & 2) s += '<span class="plat s2">Switch 2</span>';
  if (bits & 1) s += '<span class="plat">Switch</span>';
  return s;
}

function sealHTML(c) {
  return c ? `<i class="seal ${c.level}" title="${esc(c.label)}" aria-label="${esc(c.label)}"></i>` : '';
}

/** Comparação lado a lado: nota da versão (Switch 2 ou Switch) × nota global, com nº exato de avaliações. */
function compareBlock(v) {
  if (!v) return '<div class="cmp-empty">Sem nota no Metacritic</div>';
  const base = state.prefs.base;
  const verLabel = v.bit === 2 ? 'Switch 2' : v.bit === 1 ? 'Switch' : 'Versão';
  const lead = RS.shortPlat(v.lead);
  const cell = (kind, val, n, d) => {
    if (val === null || val === undefined) return '<div class="cc"><b class="sb none">—</b><span class="cn">sem nota</span></div>';
    const unit = kind === 'meta' ? (n === 1 ? 'crítica' : 'críticas') : n === 1 ? 'nota' : 'notas';
    return `<div class="cc"><b class="sb ${kind === 'meta' ? metaCls(val) : userCls(val) + ' u'}">${kind === 'meta' ? val : RS.user(val)}</b><span class="cn">${
      v.approx ? '≈' : ''
    }${fmtN(n)} ${unit}</span>${sealHTML(RS.consistency(kind, n, d))}</div>`;
  };
  return `<div class="cmp">
<span></span><span class="ch${base === 'versao' ? ' on' : ''}">${verLabel}</span><span class="ch${base === 'global' ? ' on' : ''}">Global${lead ? ` · ${esc(lead)}` : ''}</span>
<span class="cl">Meta</span>${cell('meta', v.meta, v.metaN, v.metaD)}${cell('meta', v.gMeta, v.gMetaN, v.gMetaD)}
<span class="cl">User</span>${cell('user', v.user, v.userN, v.userD)}${cell('user', v.gUser, v.gUserN, v.gUserD)}
</div>`;
}

function priceLine(g, m) {
  if (!g) return m ? '<div class="pline"><span class="na">Fora da eShop Brasil</span></div>' : '';
  const p = g.pr;
  if (!p) {
    const future = g.r && Date.parse(g.r) > Date.now();
    return `<div class="pline"><span class="na">${g.x ? 'Fora de venda na eShop BR' : future ? 'Em breve na eShop' : 'Sem preço na eShop'}</span></div>`;
  }
  const tracked = state.meta && state.meta.since && Date.now() - Date.parse(state.meta.since) > 30 * 864e5;
  if (p.sale !== null) {
    return `<div class="pline sale"><span class="pct">−${p.pct}%</span><b>${RS.money(p.final)}</b><s>${RS.money(p.reg)}</s>${
      tracked && p.isLowest ? '<span class="lowest">↓ menor preço</span>' : ''
    }</div>`;
  }
  return `<div class="pline"><b>${RS.money(p.reg)}</b>${p.low < p.reg - 0.001 ? `<span class="na">já foi ${RS.money(p.low)}</span>` : ''}</div>`;
}

function actionButtons(vm) {
  const k = esc(vm.key);
  const wish = `<button class="act wish${state.wishlist[vm.key] ? ' on' : ''}" type="button" data-wish="${k}" aria-label="Lista de desejos">${ICON.heart}</button>`;
  const own = `<button class="act own${vm.owned ? ' on' : ''}" type="button" data-own="${k}" aria-label="Já possuo">${ICON.check}</button>`;
  const ck = vm.cartKey || (vm.g ? `n:${vm.g.n}` : null);
  const cart = ck ? `<button class="act cartb${state.cart[ck] ? ' on' : ''}" type="button" data-cart="${esc(ck)}" aria-label="${state.tab === 'carrinho' ? 'Tirar do carrinho' : 'Carrinho'}">${ICON.cart}</button>` : '';
  if (state.tab === 'carrinho') return cart + wish;
  if (state.tab === 'adquiridos') return own; // tirar da coleção
  return wish + own; // inclusive na lista de desejos: coração (tirar da lista) e ✓ (já comprei)
}

function card(vm) {
  const extra = [];
  if (vm.owned && state.tab !== 'adquiridos') extra.push('<span class="tag ownt">Já possuo</span>');
  if (vm.pre) extra.push(`<span class="tag pre">${esc(preLabel(vm.g))}</span>`);
  if (vm.kind === 'u') extra.push('<span class="tag">Pacote de melhoria</span>');
  else if (vm.kind === 'b') extra.push('<span class="tag">Pacote</span>');
  else if (vm.kind === 'd') extra.push('<span class="tag">Conteúdo extra</span>');
  if (vm.endTxt) extra.push(`<span class="tag">${esc(vm.endTxt)}</span>`);
  const dim = vm.owned && state.prefs.ownedMode === 'dim' && state.tab !== 'carrinho' && state.tab !== 'adquiridos';
  return `<article class="card${dim ? ' owned' : ''}" data-open="${esc(vm.key)}">
<div class="cover">${vm.img ? `<img src="${esc(vm.img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${vm.rank ? `<span class="rank">${vm.rank}</span>` : ''}</div>
<div class="main"><h3 class="title">${esc(vm.title)}</h3><div class="sub">${platBadges(vm.bits)}${vm.year ? `<span>${vm.year}</span>` : ''}${extra.join('')}</div>${priceLine(vm.g, vm.m)}</div>
<div class="acts">${actionButtons(vm)}</div>
<div class="row">${compareBlock(vm.v)}</div>
</article>`;
}

function vmFromScoreRow(r, rank) {
  const { m, bit, prod } = r;
  return {
    key: keyOf(prod, m),
    title: m.t,
    img: prod ? RS.eshopImg(prod) : RS.mcImg(m),
    bits: m.on,
    year: yearOf(m[`s${bit}r`] || m.r),
    rank,
    v: RS.versionScores(m, bit),
    g: prod,
    m,
    kind: prod && prod.k,
    owned: isOwned(prod, m),
    pre: isPre(prod),
    endTxt: prod && prod.pr && prod.pr.sale !== null ? endsLabel(prod.pr.end) : '',
  };
}
function vmFromGame(g) {
  const m = g.s ? state.idx.mc[g.s] : null;
  return {
    key: `n:${g.n}`,
    title: g.t,
    img: RS.eshopImg(g),
    bits: g.p,
    year: yearOf(g.r),
    v: m ? RS.versionScores(m, g.p & 2 ? 2 : 1) : null,
    g,
    m,
    kind: g.k,
    owned: isOwned(g, m),
    pre: isPre(g),
    endTxt: g.pr && g.pr.sale !== null ? endsLabel(g.pr.end) : '',
  };
}
function vmFromMc(m) {
  const bit = m.on & 2 ? 2 : 1;
  return vmFromScoreRow({ m, bit, prod: productFor(m, bit) });
}
function vmFromEntry(r) {
  const vm = r.g ? vmFromGame(r.g) : r.m ? vmFromMc(r.m) : { key: r.w.k, title: r.w.t, bits: 0, v: null };
  if (state.tab === 'carrinho') vm.cartKey = r.w.k;
  else vm.key = r.w.k;
  if (r.w.target) vm.endTxt = `alvo ${RS.money(r.w.target)}${vm.endTxt ? ' · ' + vm.endTxt : ''}`;
  return vm;
}

// ------------------------------------------------------------------ rolagem infinita
const io = new IntersectionObserver((ents) => ents.some((e) => e.isIntersecting) && appendMore(), { rootMargin: '900px 0px' });
function mountList(rows, toVM) {
  const list = $('#list');
  if (!list) return;
  io.disconnect();
  state.rows = rows;
  state.toVM = toVM;
  state.shown = 0;
  list.innerHTML = '';
  $('#sentinel')?.remove();
  appendMore();
}
function appendMore() {
  const list = $('#list');
  if (!list) return;
  const start = state.shown;
  const batch = state.rows.slice(start, start + 30);
  state.shown += batch.length;
  list.insertAdjacentHTML('beforeend', batch.map((r, i) => card(state.toVM(r, start + i + 1))).join(''));
  $('#sentinel')?.remove();
  if (state.shown < state.rows.length) {
    list.insertAdjacentHTML('afterend', '<div id="sentinel" class="sentinel"></div>');
    io.observe($('#sentinel'));
  }
}

// ------------------------------------------------------------------ telas
const FILTER_LABEL = { plat: 'Plataforma', min: 'Mínimo de avaliações', ordem: 'Ordenar por', ordemPre: 'Ordenar por', minMeta: 'Metascore mínimo', max: 'Preço máximo', ownedMode: 'Jogos que já possuo' };
function sel(name, value, options, attr = 'data-f') {
  return `<label class="chip sel"><select ${attr}="${name}" aria-label="${FILTER_LABEL[name] || name}">${options
    .map(([v, l]) => `<option value="${v}"${String(v) === String(value) ? ' selected' : ''}>${esc(l)}</option>`)
    .join('')}</select></label>`;
}
const tog = (name, on, label) => `<button type="button" class="chip${on ? ' on' : ''}" data-toggle="${name}">${label}</button>`;
const searchBox = (value, ph, autofocus = false) =>
  `<label class="search">${ICON.search}<input type="search" data-f="q" placeholder="${esc(ph)}" value="${esc(value)}" enterkeyhint="search" autocomplete="off"${autofocus ? ' autofocus' : ''}></label>`;
const baseBar = () =>
  `<div class="seg seg-base" role="group" aria-label="Qual nota usar"><button type="button" data-base="versao" class="${state.prefs.base === 'versao' ? 'on' : ''}">Versão Switch 2</button><button type="button" data-base="global" class="${
    state.prefs.base === 'global' ? 'on' : ''
  }">Nota global</button></div>`;
const modeBar = (modo) =>
  `<div class="seg seg-base" role="group" aria-label="O que mostrar"><button type="button" data-modo="ofertas" class="${modo !== 'prevenda' ? 'on' : ''}">Promoções</button><button type="button" data-modo="prevenda" class="${
    modo === 'prevenda' ? 'on' : ''
  }">Pré-venda</button></div>`;
const ownedSel = () => sel('ownedMode', state.prefs.ownedMode, [['dim', 'Já possuo: esmaecer'], ['hide', 'Já possuo: ocultar'], ['show', 'Já possuo: mostrar']], 'data-pref');

function filtersFor(tab) {
  const f = state.filters[tab];
  if (tab === 'metascore' || tab === 'userscore') {
    const isMeta = tab === 'metascore';
    const mins = isMeta ? [4, 7, 10, 15, 20, 30, 50] : [10, 25, 50, 100, 250, 500, 1000];
    return `<div class="filters">${baseBar()}${searchBox(f.q, 'Filtrar por nome')}
<div class="chips">
${sel('plat', f.plat, [['ambos', 'Switch 2 + Switch'], ['s2', 'Só Switch 2'], ['s1', 'Só Switch']])}
${sel('min', f.min, mins.map((n) => [n, `Mín. ${n} ${isMeta ? 'críticas' : 'notas'}`]))}
${tog('ajuste', f.ajuste, 'Ajustar pela quantidade')}
${tog('eshop', f.eshop, 'Na eShop BR')}
${tog('promo', f.promo, 'Em promoção')}
${ownedSel()}
</div></div>`;
  }
  if (tab === 'promocoes' && f.modo === 'prevenda') {
    return `<div class="filters">${modeBar(f.modo)}${searchBox(f.q, 'Filtrar pré-vendas por nome')}
<div class="chips">
${sel('ordemPre', f.ordemPre, [['lancamento', 'Lançamento mais próximo'], ['preco', 'Menor preço R$'], ['desconto', 'Com desconto primeiro']])}
${sel('plat', f.plat, [['ambos', 'Switch 2 + Switch'], ['s2', 'Só Switch 2'], ['s1', 'Só Switch']])}
${sel('max', f.max, [[0, 'Qualquer preço'], [50, 'Até R$ 50'], [100, 'Até R$ 100'], [200, 'Até R$ 200'], [300, 'Até R$ 300']])}
${ownedSel()}
</div></div>`;
  }
  if (tab === 'promocoes') {
    return `<div class="filters">${modeBar(f.modo)}${baseBar()}${searchBox(f.q, 'Filtrar promoções por nome')}
<div class="chips">
${sel('ordem', f.ordem, [['desconto', 'Maior desconto %'], ['preco', 'Menor preço R$'], ['nota', 'Maior Metascore'], ['usuarios', 'Maior User Score'], ['fim', 'Terminando antes']])}
${sel('plat', f.plat, [['ambos', 'Switch 2 + Switch'], ['s2', 'Só Switch 2'], ['s1', 'Só Switch']])}
${sel('minMeta', f.minMeta, [[0, 'Qualquer Metascore'], [60, 'Metascore 60+'], [70, 'Metascore 70+'], [75, 'Metascore 75+'], [80, 'Metascore 80+'], [85, 'Metascore 85+'], [90, 'Metascore 90+']])}
${sel('max', f.max, [[0, 'Qualquer preço'], [10, 'Até R$ 10'], [25, 'Até R$ 25'], [50, 'Até R$ 50'], [100, 'Até R$ 100'], [200, 'Até R$ 200']])}
${tog('nota', f.nota, 'Só com nota')}
${tog('melhoria', f.melhoria, 'Pacotes de melhoria')}
${ownedSel()}
</div></div>`;
  }
  if (tab === 'desejos') {
    return `<div class="filters">${baseBar()}${searchBox(f.q, 'Filtrar sua lista')}
<div class="chips">${sel('ordem', f.ordem, [['promo', 'Promoções primeiro'], ['preco', 'Menor preço'], ['nome', 'Nome'], ['lancamento', 'Lançamento'], ['recente', 'Adicionados por último']])}</div></div>`;
  }
  if (tab === 'adquiridos') {
    return `<div class="filters">${searchBox(f.q, 'Filtrar sua coleção')}
<div class="chips">${sel('ordem', f.ordem, [['nome', 'Nome'], ['valor', 'Maior valor'], ['preco', 'Menor preço hoje'], ['recente', 'Adicionados por último']])}</div></div>`;
  }
  if (tab === 'buscar') return `<div class="filters">${searchBox(f.q, 'Buscar qualquer jogo da eShop ou do Metacritic', true)}</div>`;
  return '';
}

function skeleton(n = 6) {
  const one =
    '<div class="card skeleton"><div class="cover"></div><div class="main"><div class="bar" style="width:80%"></div><div class="bar" style="width:45%"></div></div><div></div><div class="row"><div class="bar" style="flex:1;height:64px"></div></div></div>';
  return `<div class="list">${one.repeat(n)}</div>`;
}

function pendingScreen() {
  const repo = repoInfo();
  return `<div class="empty"><div class="big">📡</div><h2>Coletando os dados pela primeira vez</h2>
<p>O servidor está lendo a eShop brasileira e o Metacritic. A primeira coleta leva uns 10 a 15 minutos depois de publicar; o app atualiza sozinho.</p>
${repo ? `<p><a class="btn" href="${repo.base}/actions" target="_blank" rel="noopener">Acompanhar no GitHub ${ICON.ext}</a></p>` : ''}</div>`;
}

function renderView() {
  const tab = state.tab;
  $$('.tabbar a').forEach((a) => a.classList.toggle('on', a.dataset.tab === tab));
  $('#btnSettings')?.classList.toggle('on', tab === 'ajustes');
  if (tab === 'ajustes') {
    view.innerHTML = settingsView();
    afterSettings();
    return;
  }
  if (!state.idx) {
    view.innerHTML = state.meta && state.meta.status === 'pending' ? pendingScreen() : filtersFor(tab) + skeleton();
    return;
  }
  const top = tab === 'desejos' ? `${wishBanner()}<div id="sumBox"></div>` : tab === 'carrinho' || tab === 'adquiridos' ? '<div id="sumBox"></div>' : '';
  view.innerHTML = `${filtersFor(tab)}${top}<div class="count-line" id="countLine"></div><div class="list" id="list"></div>`;
  refreshList();
  if (tab === 'buscar') setTimeout(() => $('.filters input')?.focus(), 50);
}

function detailProgress() {
  const c = state.meta && state.meta.counts;
  if (!c || !c.scored) return '';
  const pct = Math.min(100, Math.round((100 * (c.detailed || 0)) / c.scored));
  return pct < 95 ? ` · coletando notas por plataforma (${pct}%)` : '';
}
const baseTxt = () => (state.prefs.base === 'global' ? 'nota global' : 'nota da versão Switch 2 (ou Switch)');

function refreshList() {
  const tab = state.tab;
  const cl = $('#countLine');
  if (!cl) return;
  const f = state.filters[tab];
  if (tab === 'metascore' || tab === 'userscore') {
    const rows = scoreRows(tab);
    const what = tab === 'metascore' ? 'Metascore' : 'User Score';
    cl.textContent = `${fmtN(rows.length)} jogos · ${f.ajuste ? `${what} ajustado pela quantidade` : `maior ${what}`} · ${baseTxt()}${detailProgress()}`;
    mountList(rows, (r, i) => vmFromScoreRow(r, i));
    if (!rows.length)
      $('#list').innerHTML = detailProgress()
        ? emptyMsg('As notas ainda estão chegando', 'O servidor está coletando as notas de cada plataforma. Enquanto isso, tente diminuir o mínimo de avaliações.')
        : emptyMsg('Nenhum jogo com esses filtros', 'Tente diminuir o mínimo de avaliações, trocar a plataforma ou a nota (versão/global).');
  } else if (tab === 'promocoes') {
    const rows = dealRows();
    if (f.modo === 'prevenda') cl.textContent = `${fmtN(rows.length)} jogos em pré-venda na eShop Brasil`;
    else cl.textContent = `${fmtN(rows.length)} promoções na eShop Brasil${f.ordem === 'nota' || f.ordem === 'usuarios' ? ` · ${baseTxt()}` : ''}`;
    mountList(rows, (r) => vmFromGame(r.g));
    if (!rows.length)
      $('#list').innerHTML =
        f.modo === 'prevenda' ? emptyMsg('Nenhuma pré-venda com esses filtros', 'Ajuste os filtros acima.') : emptyMsg('Nenhuma promoção com esses filtros', 'Ajuste os filtros acima.');
  } else if (tab === 'desejos') {
    const rows = wishRows();
    renderWishSummary(rows.all);
    const sale = rows.filter((r) => r.g && r.g.pr && r.g.pr.sale !== null).length;
    const pre = rows.filter((r) => r.pre).length;
    cl.textContent = rows.length ? `${rows.length} jogo${rows.length > 1 ? 's' : ''} · ${sale} em promoção agora${pre ? ` · ${pre} em pré-venda` : ''}` : '';
    mountList(rows, vmFromEntry);
    if (!rows.length)
      $('#list').innerHTML = rows.all.length
        ? emptyMsg(f.escopo === 'so' ? 'Nenhuma pré-venda na sua lista' : 'Nada encontrado', f.escopo === 'so' ? 'Os jogos em pré-venda que você adicionar aparecem aqui.' : 'Tente outro filtro.')
        : emptyMsg('Sua lista de desejos está vazia', 'Toque no ♡ de qualquer jogo para acompanhar o preço e ser avisado quando entrar em promoção.');
  } else if (tab === 'adquiridos') {
    const rows = ownedRows();
    renderOwnedSummary(rows);
    cl.textContent = rows.length ? `${rows.length} jogo${rows.length > 1 ? 's' : ''} na sua coleção` : '';
    mountList(rows, vmFromEntry);
    if (!rows.length)
      $('#list').innerHTML = emptyMsg(
        Object.keys(state.owned).length ? 'Nada encontrado' : 'Nenhum jogo adquirido ainda',
        'Toque no ✓ de qualquer jogo (ou em "Já possuo" nos detalhes) para montar sua coleção e ver quanto ela vale.'
      );
  } else if (tab === 'carrinho') {
    const rows = cartRows();
    renderCartSummary(rows);
    cl.textContent = rows.length ? `${rows.length} jogo${rows.length > 1 ? 's' : ''} no carrinho` : '';
    mountList(rows, vmFromEntry);
    if (!rows.length)
      $('#list').innerHTML = emptyMsg('Seu carrinho está vazio', 'Abra um jogo e toque em "Carrinho" para simular quanto custaria comprar agora.');
  } else if (tab === 'buscar') {
    const rows = searchRows();
    cl.textContent = RS.norm(f.q).length < 2 ? 'Digite pelo menos 2 letras' : `${rows.length} resultado${rows.length === 1 ? '' : 's'}`;
    mountList(rows, (r) => (r.g ? vmFromGame(r.g) : vmFromMc(r.m)));
  }
}
const emptyMsg = (t, s) => `<div class="empty"><h2>${esc(t)}</h2><p>${esc(s)}</p></div>`;

function wishBanner() {
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  if (perm === 'granted' || perm === 'unsupported' || !Object.keys(state.wishlist).length) return '';
  return `<div class="banner">${ICON.bell}<div class="grow"><b>Receba alertas de preço</b><br>Avisamos quando um jogo da lista entrar em promoção.</div><button class="btn small primary" data-action="enable-notif">Ativar</button></div>`;
}

// ------------------------------------------------------------------ somas (carrinho, desejos e coleção)
function sums(rows) {
  const s = { n: 0, total: 0, regular: 0, onSale: 0, missing: [], soonest: null };
  for (const r of rows) {
    const p = r.g && r.g.pr;
    if (!p) {
      s.missing.push(r.w.t);
      continue;
    }
    s.n++;
    s.total += p.final;
    s.regular += p.reg;
    if (p.sale !== null) {
      s.onSale++;
      if (p.end && (!s.soonest || Date.parse(p.end) < Date.parse(s.soonest.end))) s.soonest = { t: r.g.t, end: p.end };
    }
  }
  s.total = Math.round(s.total * 100) / 100;
  s.regular = Math.round(s.regular * 100) / 100;
  s.save = Math.round((s.regular - s.total) * 100) / 100;
  return s;
}
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = (v) => BRL.format(v || 0); // somas: "R$ 0,00", nunca "Grátis"
const pctOf = (part, whole) => (whole > 0 ? ` (${Math.round((100 * part) / whole)}%)` : '');
const gamesTxt = (n) => `${n} jogo${n === 1 ? '' : 's'}`;
const missingNote = (s, what = 'Fora da soma') =>
  s.missing.length ? `<p class="note">${what} (sem preço na eShop BR): ${s.missing.map(esc).join(', ')}.</p>` : '';

function renderCartSummary(rows) {
  const box = $('#sumBox');
  if (!box) return;
  if (!rows.length) {
    box.innerHTML = '';
    return;
  }
  const s = sums(rows);
  const budget = state.budget;
  let budgetHTML = '';
  if (budget) {
    const used = Math.min(100, Math.round((100 * s.total) / budget));
    const diff = budget - s.total;
    budgetHTML = `<div class="budget-bar"><i style="width:${used}%" class="${diff < 0 ? 'over' : ''}"></i></div><p class="note">${
      diff >= 0 ? `Sobram <b>${brl(diff)}</b> do orçamento.` : `Passa <b>${brl(-diff)}</b> do orçamento.`
    }</p>`;
  }
  box.innerHTML = `<div class="section cart-sum">
<div class="cart-total"><span>Total se comprar agora</span><b>${brl(s.total)}</b></div>
<dl class="kv"><dt>Preço normal somado</dt><dd>${brl(s.regular)}</dd>
<dt>Você economiza</dt><dd class="save">${brl(s.save)}${pctOf(s.save, s.regular)}</dd>
<dt>Em promoção</dt><dd>${s.onSale} de ${s.n}</dd>
${s.soonest ? `<dt>Promoção que acaba antes</dt><dd>${esc(s.soonest.t)} · ${fmtDate(s.soonest.end, true)}</dd>` : ''}</dl>
${missingNote(s)}
<div class="target-row"><input type="number" inputmode="decimal" min="0" step="1" placeholder="Orçamento (opcional), ex.: 300" value="${budget ?? ''}" id="budgetInput"><button class="btn small" data-action="save-budget">Salvar</button></div>
${budgetHTML}
<div class="actions"><button class="btn" data-action="share-cart">${ICON.share} Compartilhar</button><button class="btn" data-action="clear-cart">${ICON.trash} Esvaziar</button></div>
</div>`;
}

/** Soma da lista de desejos: tudo, sem as pré-vendas ou só as pré-vendas (escolha no topo da caixa). */
function renderWishSummary(all) {
  const box = $('#sumBox');
  if (!box) return;
  if (!all.length) {
    box.innerHTML = '';
    return;
  }
  const f = state.filters.desejos;
  const pre = all.filter((r) => r.pre);
  const out = all.filter((r) => !r.pre);
  const sAll = sums(all);
  const sPre = sums(pre);
  const sOut = sums(out);
  const escopo = pre.length ? f.escopo : 'tudo';
  const cur = escopo === 'sem' ? sOut : escopo === 'so' ? sPre : sAll;
  const head = { tudo: 'Para comprar tudo agora', sem: 'Sem as pré-vendas', so: 'Só as pré-vendas' }[escopo];
  const seg = pre.length
    ? `<div class="seg seg-sum" role="group" aria-label="O que somar">${[
        ['tudo', 'Tudo'],
        ['sem', 'Sem pré-venda'],
        ['so', 'Só pré-venda'],
      ]
        .map(([v, l]) => `<button type="button" data-escopo="${v}" class="${escopo === v ? 'on' : ''}">${l}</button>`)
        .join('')}</div>`
    : '';
  box.innerHTML = `<div class="section cart-sum wish-sum">
${seg}
<div class="cart-total"><span>${head}</span><b>${brl(cur.total)}</b></div>
<dl class="kv"><dt>Preço normal somado</dt><dd>${brl(cur.regular)}</dd>
${cur.save > 0 ? `<dt>Você economiza</dt><dd class="save">${brl(cur.save)}${pctOf(cur.save, cur.regular)}</dd>` : ''}
<dt>Em promoção</dt><dd>${cur.onSale} de ${cur.n}</dd>
${
  pre.length
    ? `<span class="kv-sep"></span><dt>Já lançados · ${gamesTxt(sOut.n)}</dt><dd>${brl(sOut.total)}</dd>
<dt>Pré-venda · ${gamesTxt(sPre.n)}</dt><dd>${brl(sPre.total)}</dd>
<dt><b>Total geral · ${gamesTxt(sAll.n)}</b></dt><dd><b>${brl(sAll.total)}</b></dd>`
    : ''
}
${cur.soonest ? `<dt>Promoção que acaba antes</dt><dd>${esc(cur.soonest.t)} · ${fmtDate(cur.soonest.end, true)}</dd>` : ''}</dl>
${missingNote(sAll)}
<div class="actions"><button class="btn wide" data-action="share-wish">${ICON.share} Compartilhar a lista</button></div>
</div>`;
}

/** Valor da coleção: preços de hoje (com as promoções em vigor) e sem descontos (preço normal). */
function renderOwnedSummary(rows) {
  const box = $('#sumBox');
  if (!box) return;
  if (!rows.length) {
    box.innerHTML = '';
    return;
  }
  const s = sums(rows);
  const when = state.meta && state.meta.updatedAt ? ` (preços de ${fmtDate(state.meta.updatedAt, true)})` : '';
  box.innerHTML = `<div class="section cart-sum owned-sum">
<div class="sum-duo">
<div><span>Coleção hoje</span><b>${brl(s.total)}</b><small>com as promoções em vigor</small></div>
<div><span>Sem descontos</span><b>${brl(s.regular)}</b><small>preço normal da eShop</small></div>
</div>
<dl class="kv"><dt>Jogos somados</dt><dd>${s.n} de ${rows.length}</dd>
<dt>Em promoção agora</dt><dd>${s.onSale}${s.save > 0 ? ` · ${brl(s.save)} a menos` : ''}</dd></dl>
<p class="note">Quanto custaria comprar hoje, na eShop Brasil, todos os jogos que você marcou como adquiridos${esc(when)}.</p>
${missingNote(s)}
<div class="actions"><button class="btn wide" data-action="share-owned">${ICON.share} Compartilhar a coleção</button></div>
</div>`;
}

// ------------------------------------------------------------------ detalhes
function sealShort(c) {
  if (!c) return '';
  const pm = (c.label.match(/\(([^)]+)\)/) || [])[1] || '';
  return `<small class="sealtxt ${c.level}" title="${esc(c.label)}">${sealHTML(c)}${{ alta: 'Alta', media: 'Média', baixa: 'Baixa' }[c.level]} ${esc(pm)}</small>`;
}

function compareTable(m, g) {
  const selBit = RS.versionScores(m, g ? (g.p & 2 ? 2 : 1) : m.on & 2 ? 2 : 1).bit;
  const cols = [];
  for (const bit of [2, 1]) {
    if (!(m.on & bit)) continue;
    const v = RS.versionScores(m, bit);
    if (v.bit !== bit) continue;
    cols.push({ h: bit === 2 ? 'Switch 2' : 'Switch', sub: 'versão', ...v, on: state.prefs.base === 'versao' && bit === selBit });
  }
  const gv = RS.versionScores(m, selBit || 2);
  cols.push({ h: 'Global', sub: m.l ? `líder: ${RS.shortPlat(m.l)}` : 'nota principal', meta: gv.gMeta, metaN: gv.gMetaN, metaD: gv.gMetaD, user: gv.gUser, userN: gv.gUserN, userD: gv.gUserD, on: state.prefs.base === 'global' });
  const cell = (kind, val, n, d) => {
    if (val === null || val === undefined) return '<td><b class="sb none">—</b><small>sem nota</small></td>';
    const unit = kind === 'meta' ? (n === 1 ? 'crítica' : 'críticas') : n === 1 ? 'nota' : 'notas';
    return `<td><b class="sb ${kind === 'meta' ? metaCls(val) : userCls(val) + ' u'}">${kind === 'meta' ? val : RS.user(val)}</b><small>${fmtN(n)} ${unit}</small>${sealShort(RS.consistency(kind, n, d))}</td>`;
  };
  return `<div class="scroll"><table class="cmp-table"><thead><tr><th></th>${cols.map((c) => `<th class="${c.on ? 'on' : ''}">${esc(c.h)}<small>${esc(c.sub)}</small></th>`).join('')}</tr></thead><tbody>
<tr><th>Metascore</th>${cols.map((c) => cell('meta', c.meta, c.metaN, c.metaD)).join('')}</tr>
<tr><th>User Score</th>${cols.map((c) => cell('user', c.user, c.userN, c.userD)).join('')}</tr>
</tbody></table></div>`;
}

function distBar(title, d) {
  if (!d) return '';
  const t = d[0] + d[1] + d[2];
  if (!t) return '';
  const pct = d.map((x) => (100 * x) / t);
  const lbl = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: x < 10 ? 1 : 0 });
  return `<div class="dist"><div class="dist-h"><span>${esc(title)}</span><span>${fmtN(t)}</span></div>
<div class="bar3" role="img" aria-label="${esc(`${title}: ${d[0]} positivas, ${d[1]} mistas, ${d[2]} negativas`)}"><i class="pos" style="width:${pct[0]}%"></i><i class="mix" style="width:${pct[1]}%"></i><i class="neg" style="width:${pct[2]}%"></i></div>
<div class="dist-l"><span><b class="dot pos"></b>Positivas ${fmtN(d[0])} (${lbl(pct[0])}%)</span><span><b class="dot mix"></b>Mistas ${fmtN(d[1])} (${lbl(pct[1])}%)</span><span><b class="dot neg"></b>Negativas ${fmtN(d[2])} (${lbl(pct[2])}%)</span></div></div>`;
}

function distributions(m, g) {
  const bit = g ? (g.p & 2 ? 2 : 1) : m.on & 2 ? 2 : 1;
  const v = RS.versionScores(m, bit);
  const ver = v.bit === 2 ? 'Switch 2' : 'Switch';
  const sameAsGlobal = v.metaN === v.gMetaN && v.meta === v.gMeta;
  const parts = [distBar(`Críticas · versão ${ver}`, v.metaD)];
  if (!sameAsGlobal) parts.push(distBar('Críticas · global', v.gMetaD));
  parts.push(distBar(`Usuários · versão ${ver}`, v.userD));
  if (!(v.userN === v.gUserN && v.user === v.gUser)) parts.push(distBar('Usuários · global', v.gUserD));
  const html = parts.join('');
  return html || '<p class="note">A distribuição das avaliações (positivas, mistas e negativas) chega na próxima atualização dos dados.</p>';
}

// ---------- histórico de preços
async function loadHistory(nsuid) {
  if (!/^\d+$/.test(nsuid || '')) return [];
  const key = nsuid.slice(-2);
  let shard = state.histCache.get(key);
  if (!shard && !(state.meta && state.meta.hv)) shard = {}; // dados antigos, ainda sem histórico publicado
  if (!shard) {
    try {
      const r = await fetch(`data/hist/${key}.json?v=${(state.meta && state.meta.hv) || ''}`);
      shard = r.ok ? await r.json() : {};
    } catch {
      shard = {};
    }
    state.histCache.set(key, shard);
  }
  const byDate = new Map();
  for (const [d, p] of state.localHist[nsuid] || []) byDate.set(d, p);
  for (const [d, p] of shard[nsuid] || []) byDate.set(d, p);
  return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function priceChart(points, p) {
  const today = localDate();
  const pts = points.filter((x) => typeof x[1] === 'number');
  if (!pts.length || pts[pts.length - 1][0] < today) pts.push([today, p.final]);
  const lab = (v) => RS.money(v).replace(/\s/g, ' ');
  const W = 340;
  const H = 168;
  const L = 6;
  const R = Math.max(58, Math.round(14 + 6.4 * Math.max(lab(p.reg).length, lab(p.final).length)));
  const T = 14;
  const B = 24;
  const day = 864e5;
  const t0 = Date.parse(pts[0][0]);
  const t1 = Math.max(Date.parse(pts[pts.length - 1][0]), t0 + 14 * day);
  const maxP = Math.max(p.reg, ...pts.map((x) => x[1])) * 1.12 || 1;
  const x = (d) => L + ((Date.parse(d) - t0) / (t1 - t0)) * (W - L - R);
  const y = (v) => T + (1 - v / maxP) * (H - T - B);
  let path = `M${x(pts[0][0]).toFixed(1)},${y(pts[0][1]).toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) path += ` H${x(pts[i][0]).toFixed(1)} V${y(pts[i][1]).toFixed(1)}`;
  const endX = (W - R).toFixed(1);
  path += ` H${endX}`;
  const area = `${path} V${(H - B).toFixed(1)} H${L} Z`;
  const low = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
  const yr = y(p.reg).toFixed(1);
  const yf = y(p.final).toFixed(1);
  const yLow = y(low[1]).toFixed(1);
  const showLow = low[1] < p.final - 0.001;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolução do preço desde ${fmtDate(pts[0][0])}">
<line x1="${L}" x2="${endX}" y1="${yr}" y2="${yr}" class="c-reg"/>
<text x="${W - R + 6}" y="${Math.max(10, +yr - 3)}" class="c-lbl">${lab(p.reg)}</text>
<text x="${W - R + 6}" y="${Math.max(10, +yr - 3) + 11}" class="c-sub">normal</text>
<path d="${area}" class="c-area"/>
<path d="${path}" class="c-line"/>
<circle cx="${endX}" cy="${yf}" r="4" class="c-now"/>
${Math.abs(+yf - +yr) > 22 ? `<text x="${W - R + 6}" y="${+yf + 4}" class="c-lbl now">${lab(p.final)}</text>` : ''}
${showLow ? `<circle cx="${x(low[0]).toFixed(1)}" cy="${yLow}" r="3.5" class="c-low"/><text x="${Math.min(W - R - 70, Math.max(L, x(low[0]) - 20)).toFixed(1)}" y="${Math.min(H - B - 4, +yLow + 15)}" class="c-sub">mín. ${lab(low[1])}</text>` : ''}
<line x1="${L}" x2="${endX}" y1="${H - B}" y2="${H - B}" class="c-axis"/>
<text x="${L}" y="${H - 6}" class="c-sub">${fmtDate(pts[0][0]).slice(0, 5)}</text>
<text x="${endX}" y="${H - 6}" class="c-sub" text-anchor="end">hoje</text>
</svg>`;
}

async function fillPriceChart(g) {
  const box = $('#priceChart');
  if (!box || !g || !g.pr) return;
  const pts = await loadHistory(g.n);
  if (!$('#priceChart') || state.sheetKey !== `n:${g.n}`) return;
  const first = pts[0] ? pts[0][0] : localDate();
  const few = pts.length < 3;
  const html = `${priceChart(pts, g.pr)}<p class="note">${
    few
      ? `O histórico começa em ${fmtDate(first)} e ganha forma a cada mudança de preço. A eShop não divulga preços anteriores.`
      : `Desde ${fmtDate(first)} · ${pts.length} mudanças de preço registradas.`
  }</p>`;
  state.chartCache.set(g.n, html);
  box.innerHTML = html;
}

function openDetails(key) {
  if (!state.idx) return;
  let { g, m } = resolve(key);
  if (!g && !m) return;
  const slug = (m && m.slug) || (g && g.s);
  const k = keyOf(g, m);
  const title = g ? g.t : m.t;
  const hero = g ? RS.eshopImg(g, 900, 506) : RS.mcImg(m);
  const others = slug ? (state.idx.bySlug.get(slug) || []).filter((x) => x !== g) : [];
  const owned = isOwned(g, m);
  const inWish = !!state.wishlist[k];
  const inCart = g ? !!state.cart[`n:${g.n}`] : false;
  state.sheetKey = k;

  const acts = `<div class="dact">
<button class="dbtn${inWish ? ' on' : ''}" data-wish="${esc(k)}" data-in-sheet="1">${ICON.heart}<span>${inWish ? 'Na lista' : 'Desejos'}</span></button>
<button class="dbtn${inCart ? ' on' : ''}" ${g ? `data-cart="n:${esc(g.n)}"` : 'disabled'} data-in-sheet="1">${ICON.cart}<span>${inCart ? 'No carrinho' : 'Carrinho'}</span></button>
<button class="dbtn${owned ? ' on' : ''}" data-own="${esc(k)}" data-in-sheet="1">${ICON.check}<span>${owned ? 'Já possuo' : 'Já possuo?'}</span></button>
<button class="dbtn" data-action="share" data-key="${esc(k)}">${ICON.share}<span>Compartilhar</span></button>
</div>`;

  let price = '';
  if (g) {
    const p = g.pr;
    if (p) {
      price = `<div class="section"><h3>Preço na eShop Brasil</h3>
<div class="big-price${p.sale !== null ? ' sale' : ''}"><b>${RS.money(p.final)}</b>${p.sale !== null ? `<span class="pct">−${p.pct}%</span><s>${RS.money(p.reg)}</s>` : ''}</div>
${isPre(g) ? `<p class="pre-note">Pré-venda${g.r ? ` · lançamento em ${fmtDate(g.r)}` : ''}. Na lista de desejos dá para somar com ou sem as pré-vendas.</p>` : ''}
<dl class="kv">${p.sale !== null && p.end ? `<dt>Promoção termina</dt><dd>${fmtDate(p.end, true)}</dd>` : ''}
<dt>Preço normal</dt><dd>${RS.money(p.reg)}</dd>
<dt>Menor preço registrado</dt><dd>${RS.money(p.low)}${p.lowD ? ` · ${fmtDate(p.lowD)}` : ''}</dd>
${g.r ? `<dt>Lançamento</dt><dd>${fmtDate(g.r)}</dd>` : ''}</dl>
<h4>Evolução do preço</h4><div id="priceChart" class="chart-box">${state.chartCache.get(g.n) || '<p class="note">Carregando histórico…</p>'}</div></div>`;
    } else {
      price = `<div class="section"><h3>Preço na eShop Brasil</h3><p class="note">${
        g.x ? 'O jogo aparece na loja brasileira, mas não está à venda no momento.' : 'Sem preço no momento (pré-venda ainda não aberta ou fora de venda).'
      }</p></div>`;
    }
  } else if (m) {
    price = `<div class="section"><h3>Preço na eShop Brasil</h3><p class="note">${
      m.ne
        ? 'Este jogo existe na eShop dos EUA, mas não é vendido na eShop Brasil (conferido pelo código do jogo na tabela oficial de preços do Brasil).'
        : 'Não encontrado à venda na eShop Brasil nem na loja dos EUA. Pode estar só em mídia física ou ter saído de venda.'
    }</p></div>`;
  }

  let scores = '';
  if (m) {
    let table = '';
    if (m.pl && m.pl.length > 1) {
      const rowsPl = m.pl
        .filter((p) => p[1] !== null && p[1] !== undefined)
        .sort((a, b) => (b[2] || 0) - (a[2] || 0))
        .map((p) => `<tr><td><span class="mini ${metaCls(p[1])}">${p[1]}</span>${esc(p[0])}</td><td>${fmtN(p[2])} críticas</td></tr>`)
        .join('');
      let tot = 0;
      let sum = 0;
      for (const p of m.pl) if (p[1] !== null && p[1] !== undefined && p[2]) [tot, sum] = [tot + p[2], sum + p[1] * p[2]];
      table = `<h4>Metascore por plataforma</h4><table class="plat-table"><tbody>${rowsPl}</tbody></table>${
        tot ? `<p class="note">Média de todas as plataformas (ponderada pelo nº de críticas): <b>${(sum / tot).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</b> com ${fmtN(tot)} críticas.</p>` : ''
      }`;
    }
    scores = `<div class="section"><h3>Notas no Metacritic</h3>${compareTable(m, g)}
<p class="note">O selo mostra a margem de erro (95%) da média: quanto mais avaliações e menos divergência entre elas, mais consistente é a nota.</p>
<h4>Distribuição das avaliações</h4>${distributions(m, g)}
${table}${m.x ? '<p class="note">Dados preliminares: as notas por plataforma chegam nas próximas atualizações.</p>' : ''}
<p class="note">${(m.g || []).map(esc).join(' · ')}${m.r ? `${m.g && m.g.length ? ' · ' : ''}lançado em ${fmtDate(m.r)}` : ''}</p></div>`;
  }

  const otherList = others.length
    ? `<div class="section"><h3>Outras versões na eShop</h3><table class="plat-table"><tbody>${others
        .map(
          (o) =>
            `<tr data-open="n:${esc(o.n)}"><td>${platBadges(o.p)} ${esc(o.t)}${o.k === 'u' ? ' <span class="tag">melhoria</span>' : ''}</td><td>${
              o.pr ? `${o.pr.sale !== null ? `<b style="color:var(--sale)">−${o.pr.pct}%</b> ` : ''}${RS.money(o.pr.final)}` : '—'
            }</td></tr>`
        )
        .join('')}</tbody></table></div>`
    : '';

  const w = state.wishlist[k];
  const target =
    w && g
      ? `<div class="section"><h3>Preço-alvo</h3><div class="target-row"><input type="number" inputmode="decimal" min="0" step="0.01" placeholder="Ex.: 99,90" value="${w.target ?? ''}" data-target="${esc(k)}"><button class="btn small" data-action="save-target" data-key="${esc(k)}">Salvar</button></div><p class="note">Você recebe um alerta quando entrar em promoção ou quando o preço chegar ao alvo.</p></div>`
      : '';

  const links = `<div class="actions">${
    g ? `<a class="btn primary ${slug ? '' : 'wide'}" href="${esc(RS.eshopUrl(g))}" target="_blank" rel="noopener">${ICON.cart} Nintendo eShop BR</a>` : ''
  }${slug ? `<a class="btn ${g ? '' : 'wide'}" href="${esc(RS.mcUrl(slug))}" target="_blank" rel="noopener">Metacritic ${ICON.ext}</a>` : ''}</div>`;

  showSheet(`<div class="grab"><button class="icon-btn" data-action="close-sheet" aria-label="Fechar">${ICON.close}</button></div>
${hero ? `<img class="hero${g ? '' : ' square'}" src="${esc(hero)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
<div class="sheet-body"><h2>${esc(title)}</h2><div class="sub">${platBadges(g ? g.p : m.on)}${g && g.k === 'u' ? '<span class="tag">Pacote de melhoria</span>' : ''}${g && g.k === 'd' ? '<span class="tag">Conteúdo extra</span>' : ''}${owned ? '<span class="tag ownt">Já possuo</span>' : ''}</div>
${acts}${links}${price}${scores}${otherList}${target}</div>`);
  if (g && g.pr && !state.chartCache.has(g.n)) fillPriceChart(g);
}

function showSheet(html) {
  const existing = $('.sheet');
  if (existing) {
    existing.innerHTML = html;
    return;
  }
  const bd = document.createElement('div');
  bd.className = 'sheet-backdrop';
  bd.dataset.action = 'close-sheet';
  const sh = document.createElement('div');
  sh.className = 'sheet';
  sh.setAttribute('role', 'dialog');
  sh.setAttribute('aria-modal', 'true');
  sh.innerHTML = html;
  document.body.append(bd, sh);
  requestAnimationFrame(() => {
    bd.classList.add('show');
    sh.classList.add('show');
  });
  if (!state.sheetOpen) history.pushState({ sheet: 1 }, '');
  state.sheetOpen = true;
}
function closeSheet(immediate = false, fromPop = false) {
  const sh = $('.sheet');
  const bd = $('.sheet-backdrop');
  state.sheetKey = null;
  if (!sh) return;
  if (immediate) {
    sh.remove();
    bd?.remove();
    return;
  }
  sh.classList.remove('show');
  bd?.classList.remove('show');
  setTimeout(() => {
    sh.remove();
    bd?.remove();
  }, 260);
  if (state.sheetOpen && !fromPop) {
    state.sheetOpen = false;
    history.back();
  }
  state.sheetOpen = false;
}
window.addEventListener('popstate', () => {
  if (state.sheetOpen) closeSheet(false, true);
});

// ------------------------------------------------------------------ compartilhar
function shareText(g, m) {
  const lines = [];
  const plat = g ? (g.p & 2 ? 'Nintendo Switch 2' : 'Nintendo Switch') : m.on & 2 ? 'Nintendo Switch 2' : 'Nintendo Switch';
  lines.push(`🎮 ${g ? g.t : m.t} (${plat})`);
  const p = g && g.pr;
  if (p && p.sale !== null) lines.push(`💰 ${RS.money(p.final)} na eShop Brasil (−${p.pct}%, antes ${RS.money(p.reg)})${p.end ? ` até ${fmtDate(p.end, true)}` : ''}`);
  else if (p) lines.push(`💰 ${RS.money(p.final)} na eShop Brasil`);
  else lines.push('💰 Fora da eShop Brasil no momento');
  if (m) {
    const v = RS.versionScores(m, g ? (g.p & 2 ? 2 : 1) : m.on & 2 ? 2 : 1);
    const ver = v.bit === 2 ? 'Switch 2' : 'Switch';
    const part = (s, n, u, user) => (s === null || s === undefined ? 'sem nota' : `${user ? RS.user(s) : s} (${fmtN(n)} ${u})`);
    lines.push(`⭐ Metascore ${part(v.meta, v.metaN, 'críticas')} · User Score ${part(v.user, v.userN, 'notas', true)} — versão ${ver}`);
    if (!(v.meta === v.gMeta && v.metaN === v.gMetaN)) lines.push(`🌐 Global: Metascore ${part(v.gMeta, v.gMetaN, 'críticas')} · User Score ${part(v.gUser, v.gUserN, 'notas', true)}`);
  }
  const url = g ? RS.eshopUrl(g) : RS.mcUrl(m.slug);
  if (url) lines.push(url);
  return lines.join('\n');
}

async function shareTextOut(text) {
  if (navigator.share) {
    try {
      await navigator.share({ text });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const a = document.createElement('a');
  a.href = `https://wa.me/?text=${encodeURIComponent(text)}`;
  a.target = '_blank';
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
}

// ------------------------------------------------------------------ desejos, carrinho, já possuo
function entryFor(key) {
  const { g, m } = resolve(key);
  if (key.startsWith('n:') && g) return { k: key, n: g.n, s: g.s, t: g.t, at: new Date().toISOString() };
  if (m) return { k: key, s: m.slug, t: m.t, at: new Date().toISOString() };
  return null;
}
function rerenderAfterChange(key) {
  updateBadges();
  if ($('.sheet') && state.sheetKey) openDetails(state.sheetKey);
  if (['desejos', 'carrinho'].includes(state.tab) || (hideOwned() && state.tab !== 'ajustes')) refreshList();
  else {
    // atualiza só os botões dos cartões visíveis
    $$(`[data-wish="${CSS.escape(key)}"]`).forEach((b) => b.classList.toggle('on', !!state.wishlist[key]));
    $$(`[data-cart="${CSS.escape(key)}"]`).forEach((b) => b.classList.toggle('on', !!state.cart[key]));
  }
}

async function toggleWish(key) {
  if (!state.idx) return;
  let added = false;
  if (state.wishlist[key]) {
    delete state.wishlist[key];
    toast('Removido da lista de desejos');
  } else {
    const e = entryFor(key);
    if (!e) return;
    state.wishlist[key] = e;
    added = true;
    const g = e.n ? state.idx.byN.get(e.n) : null;
    if (g && g.pr) state.notified[g.n] = g.pr.final;
    navigator.vibrate?.(12);
    await RS.kv.set('notified', state.notified);
  }
  await RS.kv.set('wishlist', state.wishlist);
  $$(`.act.wish[data-wish="${CSS.escape(key)}"]`).forEach((b) => {
    b.classList.toggle('on', added);
    b.classList.remove('pop');
    void b.offsetWidth;
    if (added) b.classList.add('pop');
  });
  rerenderAfterChange(key);
  if (added && 'Notification' in window && Notification.permission === 'default') {
    toast('Quer ser avisado quando entrar em promoção?', 'Ativar alertas', enableNotifications, 7000);
  } else if (added) toast('Adicionado à lista de desejos ❤️');
}

async function toggleCart(key) {
  if (state.cart[key]) {
    delete state.cart[key];
    toast('Removido do carrinho');
  } else {
    if (!state.idx || !key.startsWith('n:')) return;
    const e = entryFor(key);
    if (!e) return;
    state.cart[key] = e;
    navigator.vibrate?.(12);
    toast('Adicionado ao carrinho 🛒', 'Ver', () => (location.hash = '#carrinho'), 4000);
  }
  await RS.kv.set('cart', state.cart);
  rerenderAfterChange(key);
}

async function toggleOwned(key) {
  if (!state.idx) return;
  const { g, m } = resolve(key);
  const slug = (m && m.slug) || (g && g.s);
  const was = isOwned(g, m);
  if (was) {
    const pack = g && g.k === 'u';
    for (const [k, o] of Object.entries(state.owned)) if ((g && o.n === g.n) || (!pack && slug && o.s === slug) || k === key) delete state.owned[k];
    toast('Tirado dos adquiridos');
  } else {
    const e = entryFor(key);
    if (!e) return;
    state.owned[key] = e;
    // Se você já tem o jogo, ele sai da lista de desejos e do carrinho.
    let moved = 0;
    for (const store of [state.wishlist, state.cart]) {
      for (const [k, o] of Object.entries(store)) {
        if ((g && o.n === g.n) || (slug && o.s === slug && (!o.n || !g || o.n === g.n))) {
          delete store[k];
          moved++;
        }
      }
    }
    if (moved) await Promise.all([RS.kv.set('wishlist', state.wishlist), RS.kv.set('cart', state.cart)]);
    navigator.vibrate?.(12);
    toast(`Adicionado aos adquiridos${moved ? ' e tirado das suas listas' : ''}`, state.tab === 'adquiridos' ? null : 'Ver', () => (location.hash = '#adquiridos'), 4500);
  }
  refreshOwnedSets();
  await RS.kv.set('owned', state.owned);
  if ($('.sheet') && state.sheetKey) openDetails(state.sheetKey);
  if (state.tab !== 'ajustes') {
    const y = window.scrollY;
    refreshList();
    window.scrollTo(0, y);
  }
  updateBadges();
}

function updateBadges() {
  for (const tab of ['desejos', 'carrinho']) {
    const a = $(`.tabbar a[data-tab="${tab}"]`);
    if (!a) continue;
    a.querySelector('.dot')?.remove();
    let n = 0;
    if (tab === 'desejos' && state.idx) n = entryRows(state.wishlist, { q: '' }).filter((r) => r.g && r.g.pr && r.g.pr.sale !== null).length;
    if (tab === 'carrinho') n = Object.keys(state.cart).length;
    if (n) a.insertAdjacentHTML('beforeend', `<span class="dot">${n}</span>`);
  }
}

// ------------------------------------------------------------------ notificações
async function enableNotifications() {
  if (!('Notification' in window)) return toast('Este navegador não suporta notificações');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') {
    toast('Permissão negada. Você pode liberar nas configurações do Chrome para este site.');
    return false;
  }
  state.settings.notifications = true;
  await RS.kv.set('settings', state.settings);
  const ps = await setupPeriodicSync();
  toast(ps === 'ok' ? 'Alertas ativados ✅' : 'Alertas ativados. Para avisos mesmo com o app fechado, configure o push em Ajustes.', null, null, 4500);
  if (state.tab === 'ajustes' || state.tab === 'desejos') renderView();
  return true;
}

async function setupPeriodicSync() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return 'unsupported';
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state !== 'granted') return 'denied';
    await reg.periodicSync.register('radar-check', { minInterval: 4 * 3600e3 });
    return 'ok';
  } catch {
    return 'unsupported';
  }
}
async function periodicStatus() {
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!('periodicSync' in reg)) return 'unsupported';
    const tags = await reg.periodicSync.getTags();
    if (tags.includes('radar-check')) return 'ok';
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    return st.state === 'granted' ? 'off' : 'needs-install';
  } catch {
    return 'unsupported';
  }
}

function checkInAppAlerts() {
  if (!state.idx || !Object.keys(state.wishlist).length) return updateBadges();
  const res = RS.computeAlerts({
    wishlist: state.wishlist,
    catalog: state.catalog,
    prices: state.prices.p,
    settings: { ...state.settings, dealsAlerts: false },
    notified: state.notified,
    owned: state.owned,
  });
  state.notified = res.notified;
  RS.kv.set('notified', state.notified);
  updateBadges();
  if (res.wish.length) {
    const t = res.wish.length === 1 ? `❤️ ${res.wish[0].t} está por ${RS.money(res.wish[0].final)}` : `❤️ ${res.wish.length} jogos da sua lista baixaram de preço`;
    toast(t, 'Ver', () => (location.hash = '#desejos'), 8000);
  }
}

// ---------- push do servidor
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function repoInfo() {
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (!m) return null;
  const seg = location.pathname.split('/').filter(Boolean)[0];
  const repo = seg && !seg.includes('.') ? seg : `${m[1]}.github.io`;
  return { owner: m[1], repo, base: `https://github.com/${m[1]}/${repo}` };
}
function deviceName() {
  const ua = navigator.userAgent;
  const model = (ua.match(/Android [\d.]+; ([^;)]+)/) || [])[1];
  return model ? model.trim() : /Android/.test(ua) ? 'Android' : 'navegador';
}
async function generatePushConfig(minHours) {
  if (!('PushManager' in window) || !('serviceWorker' in navigator)) throw new Error('Este navegador não suporta notificações push.');
  if (Notification.permission !== 'granted' && (await Notification.requestPermission()) !== 'granted') throw new Error('Permissão de notificação negada.');
  const reg = await navigator.serviceWorker.ready;
  const old = await reg.pushManager.getSubscription();
  if (old) await old.unsubscribe();
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pubRaw = await crypto.subtle.exportKey('raw', kp.publicKey);
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: new Uint8Array(pubRaw) });
  const cfg = {
    v: 1,
    sub: sub.toJSON(),
    vapid: { pub: b64u(pubRaw), priv: jwk.d },
    subject: new URL('./', location.href).href,
    prefs: { minHours: Number(minHours) || 8 },
    device: deviceName(),
    created: new Date().toISOString(),
  };
  state.pushCfg = cfg;
  await RS.kv.set('pushcfg', cfg);
  state.settings.notifications = true;
  await RS.kv.set('settings', state.settings);
  await setupPeriodicSync();
  return cfg;
}
async function pushStatus() {
  try {
    if (!('PushManager' in window)) return 'unsupported';
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return 'none';
    const cfg = state.pushCfg || (await RS.kv.get('pushcfg'));
    return cfg && cfg.sub && cfg.sub.endpoint === sub.endpoint ? 'ok' : 'none';
  } catch {
    return 'unsupported';
  }
}

// ------------------------------------------------------------------ ajustes
function settingsView() {
  const s = state.settings;
  const theme = readTheme();
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const repo = repoInfo();
  const m = state.meta;
  const c = (m && m.counts) || {};
  const src = (m && m.sources) || {};
  const okTxt = (v) => (v === 'ok' ? '<span class="status-ok">ok</span>' : `<span class="status-warn">${esc(v || '—')}</span>`);
  const cfg = state.pushCfg;
  const opt = (val, cur, label) => `<option value="${val}"${String(val) === String(cur) ? ' selected' : ''}>${label}</option>`;
  const seg = (attr, cur, items) =>
    `<div class="seg" role="group">${items.map(([v, l]) => `<button type="button" ${attr}="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  return `<div class="settings">
<div class="section"><h3>Aparência</h3>
${seg('data-theme-btn', theme, [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro'], ['oled', 'OLED']])}
<p class="note">O tema <b>OLED</b> deixa tudo em preto absoluto, inclusive cartões e menus, com texto um pouco mais suave: os pixels da tela AMOLED do S23 Ultra ficam apagados e a bateria rende mais.</p></div>

<div class="section"><h3>Notas</h3>
<div class="setting"><div class="txt"><b>Nota usada nas listas</b><small>Ordena e destaca pela nota da versão Switch 2 (ou Switch, quando não há versão de Switch 2) ou pela nota global do jogo.</small></div></div>
${seg('data-base', state.prefs.base, [['versao', 'Versão Switch 2'], ['global', 'Global']])}
<div class="setting"><div class="txt"><b>Jogos que já possuo</b><small>Marque com ✓ nos cartões ou nos detalhes do jogo. Eles vão para a aba Adquiridos, que mostra o valor da coleção. Nas outras listas eles podem ficar:</small></div></div>
${seg('data-owned-mode', state.prefs.ownedMode, [['dim', 'Esmaecer'], ['hide', 'Ocultar'], ['show', 'Mostrar']])}
<p class="note">${Object.keys(state.owned).length} jogo(s) marcados como "já possuo".</p></div>

<div class="section"><h3>Alertas</h3>
<div class="setting"><div class="txt"><b>Permissão de notificações</b><small>${
    perm === 'granted' ? 'Liberada' : perm === 'denied' ? 'Bloqueada — libere em Chrome › Configurações do site › Notificações' : perm === 'unsupported' ? 'Navegador sem suporte' : 'Ainda não liberada'
  }</small></div>${perm === 'default' ? `<button class="btn small primary" data-action="enable-notif">Permitir</button>` : perm === 'granted' ? '<span class="status-ok">✓</span>' : ''}</div>
<div class="setting"><div class="txt"><b>Lista de desejos</b><small>Quando um jogo da lista entrar em promoção, baixar de preço ou atingir o preço-alvo.</small></div><label class="switch"><input type="checkbox" data-setting="wishAlerts"${s.wishAlerts ? ' checked' : ''}><span></span></label></div>
<div class="setting"><div class="txt"><b>Promoções novas bem avaliadas</b><small>Jogos que acabaram de entrar em promoção com pelo menos este desconto e esta nota:</small></div>
<label class="switch"><input type="checkbox" data-setting="dealsAlerts"${s.dealsAlerts ? ' checked' : ''}><span></span></label></div>
<div class="limits">
<label>Desconto<select class="inline-select" data-setting-num="minDiscount">${[30, 40, 50, 60, 70, 80].map((v) => opt(v, s.minDiscount, v + '%')).join('')}</select></label>
<label>Metascore<select class="inline-select" data-setting-num="minMeta">${[70, 75, 80, 85, 90].map((v) => opt(v, s.minMeta, v)).join('')}</select></label>
<label>ou usuários<select class="inline-select" data-setting-num="minUser">${[7.5, 8, 8.5, 9].map((v) => opt(v, s.minUser, RS.user(v))).join('')}</select></label>
</div>
<div class="setting"><div class="txt"><b>Verificação em segundo plano</b><small id="psStatus">Verificando…</small></div><span id="psAction"></span></div>
<div class="setting"><div class="txt"><b>Testar</b><small>Mostra uma notificação agora com o que estiver valendo.</small></div><button class="btn small" data-action="test-notif">Testar</button></div>
</div>

<div class="section"><h3>Push do servidor (recomendado)</h3>
<p class="note" style="margin-top:0">Com o push, o servidor avisa o celular assim que encontra promoções novas — mesmo com o app fechado. É configurado uma vez por aparelho.</p>
<div class="setting"><div class="txt"><b>Status neste aparelho</b><small id="pushStatus">Verificando…</small></div></div>
<div class="setting"><div class="txt"><b>Frequência máxima de avisos</b><small>Para não lotar suas notificações.</small></div>
<select class="inline-select" id="pushHours">${[4, 8, 12, 24].map((h) => opt(h, (cfg && cfg.prefs && cfg.prefs.minHours) || 8, `a cada ${h} h`)).join('')}</select></div>
<button class="btn primary" style="width:100%;margin-top:6px" data-action="gen-push">${ICON.bell} ${cfg ? 'Gerar novo código' : 'Gerar código de ativação'}</button>
<div id="pushOut">${cfg ? pushInstructions(cfg) : ''}</div></div>

<div class="section"><h3>Backup (JSON)</h3>
<p class="note" style="margin-top:0">Lista de desejos, carrinho, jogos que você já possui, preferências e o histórico de preços desses jogos, num arquivo .json. Use para levar tudo a outro aparelho.</p>
<div class="actions"><button class="btn primary" data-action="export-json">${ICON.download} Exportar JSON</button><button class="btn" data-action="import-json">${ICON.upload} Importar JSON</button>
<button class="btn wide" data-action="copy-json">${ICON.copy} Copiar JSON</button></div>
<input type="file" id="importFile" accept="application/json,.json" hidden></div>

<div class="section"><h3>Dados</h3>
${
  m && m.status === 'ok'
    ? `<dl class="kv"><dt>Última atualização</dt><dd>${fmtDate(m.updatedAt, true)} (${timeAgo(m.updatedAt)})</dd>
<dt>Jogos na eShop Brasil</dt><dd>${fmtN(c.eshop || 0)}</dd>
<dt>Em promoção agora</dt><dd>${fmtN(c.deals || 0)}</dd>
<dt>Jogos com nota no Metacritic</dt><dd>${fmtN(c.scored || 0)}</dd>
<dt>Notas por plataforma prontas</dt><dd>${fmtN(c.detailed || 0)}</dd>
<dt>Histórico de preços desde</dt><dd>${m.since ? fmtDate(m.since) : '—'}</dd>
<dt>eShop · preços · Metacritic</dt><dd>${okTxt(src.eshop)} · ${okTxt(src.precos)} · ${okTxt(src.metacritic)}</dd></dl>
<p class="note">O servidor atualiza a cada 2 horas. O app verifica sozinho quando você abre e em segundo plano.</p>`
    : '<p class="note">Ainda sem dados publicados.</p>'
}
<div class="actions"><button class="btn" data-action="refresh">Verificar agora</button>${
    repo ? `<a class="btn" href="${repo.base}/actions/workflows/atualizar.yml" target="_blank" rel="noopener">Coleta ${ICON.ext}</a>` : ''
  }</div></div>

${state.installEvt ? `<div class="section"><h3>Instalar</h3><button class="btn primary" style="width:100%" data-action="install">${ICON.download} Instalar como app</button></div>` : ''}

<div class="section"><h3>Como ler as notas</h3>
<p class="note" style="margin-top:0"><b>Metascore</b>: média das críticas profissionais, de 0 a 100. Verde a partir de 75, amarelo de 50 a 74, vermelho abaixo de 50.</p>
<p class="note"><b>User Score</b>: média das notas dos jogadores, de 0 a 10. Verde a partir de 7,5.</p>
<p class="note"><b>Versão Switch 2 × Global</b>: cada cartão mostra lado a lado a nota da versão de Nintendo Switch 2 (ou de Switch, quando não existe versão de Switch 2) e a nota principal que o Metacritic mostra na página do jogo, que vem da plataforma com mais críticas (a "plataforma líder").</p>
<p class="note"><b>Selo de consistência</b> <i class="seal alta"></i> alta <i class="seal media"></i> média <i class="seal baixa"></i> baixa: margem de erro de 95% da média, calculada pelo número de avaliações e pela divergência entre elas (positivas, mistas e negativas). Alta = até ±3 pontos no Metascore ou ±0,3 no User Score; média = até ±6 ou ±0,6.</p>
<p class="note"><b>Ajustar pela quantidade</b>: ordena por uma média bayesiana, que puxa notas com poucas avaliações para perto da média da lista: (n × nota + k × média) ÷ (n + k), com k = 10 críticas ou 50 notas de usuários.</p></div>

<p class="legal">Radar Switch ${APP_VERSION} · app pessoal e não oficial. Dados públicos de nintendo.com/pt-br e metacritic.com; preços podem mudar a qualquer momento — confira na eShop antes de comprar.</p>
</div>`;
}

function pushInstructions(cfg) {
  const repo = repoInfo();
  const secretUrl = repo ? `${repo.base}/settings/secrets/actions/new` : null;
  const runUrl = repo ? `${repo.base}/actions/workflows/atualizar.yml` : null;
  return `<p class="note">Código deste aparelho (${esc(cfg.device || 'aparelho')}, ${fmtDate(cfg.created)}):</p>
<textarea class="code" readonly id="pushCode">${esc(JSON.stringify(cfg))}</textarea>
<div class="actions"><button class="btn primary wide" data-action="copy-push">${ICON.copy} Copiar código</button></div>
<ol class="steps">
<li>Toque em <b>Copiar código</b>.</li>
<li>Abra ${secretUrl ? `<a href="${secretUrl}" target="_blank" rel="noopener">o cofre de segredos do seu repositório</a>` : 'no GitHub: seu repositório › Settings › Secrets and variables › Actions › New repository secret'}.</li>
<li>Em <b>Name</b> escreva <code>PUSH_CONFIG</code> e em <b>Secret</b> cole o código. Toque em <b>Add secret</b>.</li>
<li>Para testar: ${runUrl ? `<a href="${runUrl}" target="_blank" rel="noopener">abra a coleta</a>` : 'abra Actions › Atualizar dados e publicar'}, toque em <b>Run workflow</b>, marque <b>Enviar uma notificação push de teste</b> e confirme.</li>
</ol>
<p class="note">Tem mais de um aparelho? Gere o código em cada um e cole todos no mesmo segredo, um por linha. Se reinstalar o app ou limpar os dados do Chrome, gere um código novo.</p>`;
}

async function afterSettings() {
  const ps = await periodicStatus();
  const psEl = $('#psStatus');
  const psAct = $('#psAction');
  if (psEl) {
    const perm = 'Notification' in window ? Notification.permission : 'denied';
    psEl.textContent = {
      ok: 'Ativa: o Android verifica os preços algumas vezes por dia, mesmo com o app fechado.',
      off: 'Disponível, mas desligada.',
      'needs-install': 'Instale o app na tela inicial (menu ⋮ do Chrome › Instalar app) para liberar.',
      unsupported: 'Este navegador não oferece. Use o push do servidor abaixo.',
    }[ps];
    if (ps === 'off' && perm === 'granted') psAct.innerHTML = '<button class="btn small" data-action="enable-ps">Ativar</button>';
    else if (ps === 'ok') psAct.innerHTML = '<span class="status-ok">✓</span>';
  }
  const st = await pushStatus();
  const pEl = $('#pushStatus');
  if (pEl) {
    const cfg = state.pushCfg;
    pEl.innerHTML =
      st === 'ok'
        ? `<span class="status-ok">Código gerado em ${fmtDate(cfg.created)}</span> — se já colou no GitHub, está tudo pronto.`
        : st === 'unsupported'
          ? 'Este navegador não suporta push.'
          : 'Não configurado.';
  }
}

// ------------------------------------------------------------------ backup JSON
async function buildBackup() {
  const ids = new Set(
    [...Object.values(state.wishlist), ...Object.values(state.cart), ...Object.values(state.owned)].map((e) => e.n).filter(Boolean)
  );
  const history = {};
  await Promise.all(
    [...ids].map(async (n) => {
      const h = await loadHistory(n);
      if (h.length) history[n] = { titulo: state.idx?.byN.get(n)?.t || '', precos: h };
    })
  );
  return {
    app: 'radar-switch',
    formato: 2,
    versao: APP_VERSION,
    exportadoEm: new Date().toISOString(),
    desejos: state.wishlist,
    carrinho: state.cart,
    possuo: state.owned,
    orcamento: state.budget,
    preferencias: { ...state.prefs, tema: readTheme(), alertas: state.settings },
    historicoDePrecos: history,
  };
}

async function exportJSON() {
  const data = await buildBackup();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `radar-switch-backup-${localDate()}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('Backup salvo (pasta Downloads)');
}

async function importJSON(text) {
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    return toast('Arquivo inválido: não é um JSON');
  }
  if (!j || (j.app && j.app !== 'radar-switch')) return toast('Este arquivo não é um backup do Radar Switch');
  const lists = [
    ['wishlist', j.desejos || j.wishlist || {}],
    ['cart', j.carrinho || {}],
    ['owned', j.possuo || {}],
  ];
  let added = 0;
  for (const [name, src] of lists) {
    const dst = state[name];
    for (const [k, v] of Object.entries(src)) {
      if (v && v.k && v.t && !dst[k]) {
        dst[k] = v;
        added++;
      }
    }
    await RS.kv.set(name, dst);
  }
  if (j.orcamento && !state.budget) {
    state.budget = Number(j.orcamento) || null;
    await RS.kv.set('budget', state.budget);
  }
  let pts = 0;
  for (const [n, h] of Object.entries(j.historicoDePrecos || {})) {
    const arr = Array.isArray(h) ? h : h.precos || [];
    const byDate = new Map((state.localHist[n] || []).map((x) => [x[0], x[1]]));
    for (const x of arr) if (Array.isArray(x) && /^\d{4}-\d{2}-\d{2}$/.test(x[0]) && typeof x[1] === 'number') byDate.set(x[0], x[1]);
    state.localHist[n] = [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    pts += arr.length;
  }
  await RS.kv.set('hist', state.localHist);
  refreshOwnedSets();
  updateBadges();
  toast(`Importado: ${added} item(ns)${pts ? ` e ${pts} pontos de histórico` : ''}`);
  if (state.tab !== 'ajustes') refreshList();
  else renderView();
}

// ------------------------------------------------------------------ tema
function readTheme() {
  try {
    return localStorage.getItem('rs-theme') || 'auto';
  } catch {
    return 'auto';
  }
}
function applyTheme(t) {
  try {
    localStorage.setItem('rs-theme', t);
  } catch {
    /* */
  }
  document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || t === 'oled' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name=theme-color]').content = dark ? '#000000' : '#f2f3f6';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(readTheme()));

// ------------------------------------------------------------------ avisos
let toastTimer;
function toast(msg, actionLabel, action, ms = 2800) {
  const el = $('#toast');
  el.querySelector('span').textContent = msg;
  const b = el.querySelector('button');
  if (actionLabel) {
    b.hidden = false;
    b.textContent = actionLabel;
    b.onclick = () => {
      el.classList.remove('show');
      action && action();
    };
  } else b.hidden = true;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ------------------------------------------------------------------ dados
function renderFresh() {
  const el = $('#fresh');
  const m = state.meta;
  if (!m) {
    el.textContent = navigator.onLine ? 'Sem dados ainda' : 'Sem conexão';
    return;
  }
  if (m.status === 'pending') {
    el.textContent = 'Aguardando a primeira coleta…';
    return;
  }
  const old = Date.now() - Date.parse(m.updatedAt) > 6 * 3600e3;
  el.classList.toggle('old', old);
  el.textContent = `Atualizado ${timeAgo(m.updatedAt)}${navigator.onLine ? '' : ' · offline'}`;
}

let pendingTimer = null;
async function loadData({ manual = false } = {}) {
  if (state.loading) return;
  state.loading = true;
  $('#btnRefresh').classList.add('spin');
  let changed = false;
  try {
    let meta = null;
    try {
      const r = await fetch('data/meta.json', { cache: 'no-store' });
      if (r.ok) meta = await r.json();
    } catch {
      /* offline */
    }
    if (!meta) meta = await RS.kv.get('meta');
    if (!meta) {
      state.meta = null;
      renderFresh();
      if (!state.idx) view.innerHTML = emptyMsg('Sem conexão', 'Conecte-se à internet para carregar os dados pela primeira vez.');
      return;
    }
    if (state.meta && state.meta.hv !== meta.hv) {
      state.histCache.clear();
      state.chartCache.clear();
    }
    state.meta = meta;
    if (meta.status !== 'ok' || !meta.cv) {
      renderFresh();
      renderView();
      clearTimeout(pendingTimer);
      pendingTimer = setTimeout(() => loadData(), 60_000);
      return;
    }
    await RS.kv.set('meta', meta);
    const needC = !state.catalog || state.catalog.v !== meta.cv;
    const needP = !state.prices || state.prices.v !== meta.pv;
    if (needC || needP) {
      const [c, p] = await Promise.all([
        needC ? fetch(`data/catalog.json?v=${meta.cv}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('catálogo')))) : state.catalog,
        needP ? fetch(`data/prices.json?v=${meta.pv}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error('preços')))) : state.prices,
      ]);
      state.catalog = c;
      state.prices = p;
      buildIndex();
      changed = true;
    }
    renderFresh();
    if (changed) {
      if (state.tab === 'ajustes' || !$('#list') || window.scrollY < 200 || !state.rows.length) renderView();
      else toast('Preços e notas atualizados', 'Mostrar', () => renderView(), 8000);
    } else if (state.tab === 'ajustes') renderView();
    checkInAppAlerts();
    if (manual) toast(changed ? 'Dados atualizados' : 'Você já tem os dados mais recentes');
  } catch (e) {
    console.error(e);
    toast('Não foi possível carregar os dados agora');
  } finally {
    state.loading = false;
    $('#btnRefresh').classList.remove('spin');
  }
}

// ------------------------------------------------------------------ navegação
function route() {
  let t = (location.hash || '#metascore').slice(1);
  if (ALIAS[t]) t = ALIAS[t];
  state.tab = TABS.includes(t) ? t : 'metascore';
  if (state.sheetOpen) closeSheet(true);
  state.sheetOpen = false;
  renderView();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

// ------------------------------------------------------------------ eventos
document.addEventListener('click', async (e) => {
  const t = e.target;
  const wishBtn = t.closest('[data-wish]');
  if (wishBtn) {
    e.preventDefault();
    e.stopPropagation();
    return toggleWish(wishBtn.dataset.wish);
  }
  const cartBtn = t.closest('[data-cart]');
  if (cartBtn) {
    e.preventDefault();
    e.stopPropagation();
    return toggleCart(cartBtn.dataset.cart);
  }
  const ownBtn = t.closest('[data-own]');
  if (ownBtn) {
    e.preventDefault();
    e.stopPropagation();
    return toggleOwned(ownBtn.dataset.own);
  }
  const baseBtn = t.closest('[data-base]');
  if (baseBtn) {
    state.prefs.base = baseBtn.dataset.base;
    savePrefs();
    $$('[data-base]').forEach((b) => b.classList.toggle('on', b.dataset.base === state.prefs.base));
    if (state.tab !== 'ajustes') refreshList();
    return;
  }
  const escBtn = t.closest('[data-escopo]');
  if (escBtn) {
    state.filters.desejos.escopo = escBtn.dataset.escopo;
    saveFilters();
    return refreshList();
  }
  const modoBtn = t.closest('[data-modo]');
  if (modoBtn) {
    state.filters.promocoes.modo = modoBtn.dataset.modo;
    saveFilters();
    renderView();
    return;
  }
  const omBtn = t.closest('[data-owned-mode]');
  if (omBtn) {
    state.prefs.ownedMode = omBtn.dataset.ownedMode;
    savePrefs();
    $$('[data-owned-mode]').forEach((b) => b.classList.toggle('on', b === omBtn));
    return;
  }
  const tg = t.closest('[data-toggle]');
  if (tg) {
    const f = state.filters[state.tab];
    f[tg.dataset.toggle] = !f[tg.dataset.toggle];
    tg.classList.toggle('on', f[tg.dataset.toggle]);
    saveFilters();
    refreshList();
    return;
  }
  const th = t.closest('[data-theme-btn]');
  if (th) {
    applyTheme(th.dataset.themeBtn);
    $$('[data-theme-btn]').forEach((b) => b.classList.toggle('on', b === th));
    return;
  }
  const act = t.closest('[data-action]');
  if (act) {
    const a = act.dataset.action;
    if (a === 'close-sheet') return closeSheet();
    if (a === 'enable-notif') return enableNotifications();
    if (a === 'refresh') return loadData({ manual: true });
    if (a === 'install' && state.installEvt) {
      state.installEvt.prompt();
      state.installEvt = null;
      return;
    }
    if (a === 'enable-ps') {
      const r = await setupPeriodicSync();
      toast(r === 'ok' ? 'Verificação em segundo plano ativada' : 'Não foi possível ativar neste navegador');
      return afterSettings();
    }
    if (a === 'test-notif') return testNotification();
    if (a === 'share') {
      const { g, m } = resolve(act.dataset.key);
      if (g || m) return shareTextOut(shareText(g, m));
      return;
    }
    if (a === 'share-cart') {
      const rows = cartRows();
      let total = 0;
      const lines = ['🛒 Meu carrinho no Radar Switch'];
      for (const r of rows) {
        const p = r.g && r.g.pr;
        if (p) total += p.final;
        lines.push(`• ${r.w.t}: ${p ? `${RS.money(p.final)}${p.sale !== null ? ` (−${p.pct}%)` : ''}` : 'sem preço'}`);
      }
      lines.push(`Total: ${brl(total)}`);
      return shareTextOut(lines.join('\n'));
    }
    if (a === 'share-wish' || a === 'share-owned') {
      const owned = a === 'share-owned';
      const rows = owned ? ownedRows() : wishRows().all;
      const s = sums(rows);
      const lines = [owned ? '🎮 Minha coleção de Nintendo Switch' : '❤️ Minha lista de desejos'];
      for (const r of rows) {
        const p = r.g && r.g.pr;
        lines.push(`• ${r.w.t}: ${p ? `${RS.money(p.final)}${p.sale !== null ? ` (−${p.pct}%)` : ''}${!owned && r.pre ? ' · pré-venda' : ''}` : 'sem preço na eShop BR'}`);
      }
      if (owned) lines.push(`Valor hoje: ${brl(s.total)} · sem descontos: ${brl(s.regular)}`);
      else {
        const pre = sums(rows.filter((r) => r.pre));
        lines.push(`Total agora: ${brl(s.total)}${pre.n ? ` (pré-vendas: ${brl(pre.total)})` : ''}`);
      }
      return shareTextOut(lines.join('\n'));
    }
    if (a === 'clear-cart') {
      if (!confirm('Esvaziar o carrinho?')) return;
      state.cart = {};
      await RS.kv.set('cart', state.cart);
      updateBadges();
      return refreshList();
    }
    if (a === 'save-budget') {
      const v = parseFloat(String($('#budgetInput').value).replace(',', '.'));
      state.budget = v > 0 ? Math.round(v * 100) / 100 : null;
      await RS.kv.set('budget', state.budget);
      toast(state.budget ? `Orçamento: ${RS.money(state.budget)}` : 'Orçamento removido');
      return refreshList();
    }
    if (a === 'gen-push') {
      act.disabled = true;
      try {
        const cfg = await generatePushConfig($('#pushHours')?.value);
        $('#pushOut').innerHTML = pushInstructions(cfg);
        afterSettings();
        toast('Código gerado. Agora copie e cole no GitHub.');
      } catch (err) {
        toast(err.message || 'Não foi possível gerar o código');
      } finally {
        act.disabled = false;
      }
      return;
    }
    if (a === 'copy-push') return copyText($('#pushCode').value, 'Código copiado');
    if (a === 'export-json') return exportJSON();
    if (a === 'copy-json') return copyText(JSON.stringify(await buildBackup(), null, 2), 'Backup copiado em JSON');
    if (a === 'import-json') return $('#importFile')?.click();
    if (a === 'save-target') {
      const key = act.dataset.key;
      const inp = $(`[data-target="${CSS.escape(key)}"]`);
      const v = parseFloat(String(inp.value).replace(',', '.'));
      if (state.wishlist[key]) {
        state.wishlist[key].target = v > 0 ? Math.round(v * 100) / 100 : null;
        await RS.kv.set('wishlist', state.wishlist);
        toast(v > 0 ? `Preço-alvo: ${RS.money(v)}` : 'Preço-alvo removido');
      }
      return;
    }
  }
  const open = t.closest('[data-open]');
  if (open) openDetails(open.dataset.open);
});

const refreshSoon = debounce(() => refreshList(), 160);
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.pref) {
    state.prefs[el.dataset.pref] = el.value;
    savePrefs();
    return refreshList();
  }
  const k = el.dataset.f;
  if (!k || !state.filters[state.tab]) return;
  state.filters[state.tab][k] = el.tagName === 'SELECT' && /^-?\d+(\.\d+)?$/.test(el.value) ? Number(el.value) : el.value;
  if (k === 'q') return refreshSoon();
  saveFilters();
  refreshList();
});
document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.id === 'importFile' && el.files && el.files[0]) {
    const text = await el.files[0].text();
    el.value = '';
    return importJSON(text);
  }
  if (el.dataset.setting) {
    state.settings[el.dataset.setting] = el.checked;
    await RS.kv.set('settings', state.settings);
  } else if (el.dataset.settingNum) {
    state.settings[el.dataset.settingNum] = Number(el.value);
    await RS.kv.set('settings', state.settings);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.sheetOpen) closeSheet();
});

$('#btnSearch').addEventListener('click', () => (location.hash = '#buscar'));
$('#btnRefresh').addEventListener('click', () => loadData({ manual: true }));
$('#btnSettings').addEventListener('click', () => (location.hash = '#ajustes'));
$('#fresh').addEventListener('click', () => (location.hash = '#ajustes'));

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    toast(ok ? okMsg : 'Não foi possível copiar');
  }
}

async function testNotification() {
  if (!('Notification' in window)) return toast('Este navegador não suporta notificações');
  if (Notification.permission !== 'granted' && !(await enableNotifications())) return;
  const reg = await navigator.serviceWorker.ready;
  const top = state.idx ? dealRows().filter((r) => r.meta !== null).sort((a, b) => b.meta - a.meta || b.p.pct - a.p.pct).slice(0, 3) : [];
  await reg.showNotification('Radar Switch — teste', {
    body: top.length ? top.map((r) => `${r.g.t} −${r.p.pct}% · ${RS.money(r.p.final)} · MC ${r.meta}`).join('\n') : 'As notificações estão funcionando ✅',
    icon: 'icons/icon-192.png',
    badge: 'icons/badge-96.png',
    tag: 'radar-teste',
    data: { url: new URL('#promocoes', location.href).href },
  });
}

// ------------------------------------------------------------------ instalação e service worker
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  state.installEvt = e;
  if (state.tab === 'ajustes') renderView();
  const shown = Number(readLS('rs-install-hint', 0)) || 0;
  writeLS('rs-install-hint', shown + 1);
  if (shown < 3) {
    setTimeout(
      () =>
        state.installEvt &&
        toast(
          'Instale o Radar Switch na tela inicial para usar como app',
          'Instalar',
          () => {
            state.installEvt?.prompt();
            state.installEvt = null;
          },
          10000
        ),
      2500
    );
  }
});
window.addEventListener('appinstalled', () => {
  state.installEvt = null;
  toast('App instalado! Procure o Radar Switch na tela inicial.');
  setupPeriodicSync();
});

async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    state.swReg = reg;
    const bootAt = Date.now();
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      // Nova versão ativa: recarrega na abertura; se você já está usando, pergunta antes.
      if (Date.now() - bootAt < 15000 && !state.sheetOpen) {
        reloading = true;
        location.reload();
      } else toast('O app foi atualizado', 'Recarregar', () => location.reload(), 20000);
    });
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'NAVIGATE') {
        const u = new URL(e.data.url);
        if (u.hash) location.hash = u.hash;
      }
    });
  } catch (e) {
    console.warn('SW', e);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  renderFresh();
  if (!state.meta || Date.now() - (state.lastCheck || 0) > 5 * 60e3) {
    state.lastCheck = Date.now();
    loadData();
    state.swReg?.update().catch(() => {});
  }
});
window.addEventListener('online', () => loadData());
setInterval(renderFresh, 60_000);

// ------------------------------------------------------------------ início
(async function start() {
  if (ALIAS[(location.hash || '').slice(1)]) history.replaceState(null, '', `#${ALIAS[location.hash.slice(1)]}`);
  route();
  registerSW();
  try {
    const [s, w, n, p, c, o, b, h] = await Promise.all([
      RS.kv.get('settings'),
      RS.kv.get('wishlist'),
      RS.kv.get('notified'),
      RS.kv.get('pushcfg'),
      RS.kv.get('cart'),
      RS.kv.get('owned'),
      RS.kv.get('budget'),
      RS.kv.get('hist'),
    ]);
    state.settings = { ...RS.DEFAULT_SETTINGS, ...(s || {}) };
    state.wishlist = w || {};
    state.notified = n || {};
    state.pushCfg = p || null;
    state.cart = c || {};
    state.owned = o || {};
    state.budget = b || null;
    state.localHist = h || {};
    refreshOwnedSets();
  } catch (e) {
    console.warn('IndexedDB indisponível', e);
  }
  state.lastCheck = Date.now();
  await loadData();
  if (state.idx) renderView();
  updateBadges();
})();
