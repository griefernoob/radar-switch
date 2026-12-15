/* Radar Switch — app (ES module). Depende de js/shared.js (window.RS). */
const RS = window.RS;
const APP_VERSION = '1.0.0';

// ------------------------------------------------------------------ utilidades
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const view = $('#view');
const yearOf = (d) => (d && /^\d{4}/.test(d) ? d.slice(0, 4) : '');
const debounce = (fn, ms) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};

const ICON = {
  heart:
    '<svg viewBox="0 0 24 24"><path d="M12 20s-7.5-4.6-9.2-9.3C1.6 7.4 3.8 4 7.2 4c2 0 3.6 1.1 4.8 2.8C13.2 5.1 14.8 4 16.8 4c3.4 0 5.6 3.4 4.4 6.7C19.5 15.4 12 20 12 20Z"/></svg>',
  search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  ext: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  bell: '<svg viewBox="0 0 24 24"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
  copy: '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>',
  cart: '<svg viewBox="0 0 24 24"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.8a1 1 0 0 0 1-.8L21 7H6"/></svg>',
  download: '<svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg>',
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
const DEFAULT_FILTERS = {
  criticos: { plat: 'ambos', base: 'versao', min: 10, ajuste: false, eshop: false, promo: false, q: '' },
  usuarios: { plat: 'ambos', base: 'versao', min: 50, ajuste: false, eshop: false, promo: false, q: '' },
  promocoes: { plat: 'ambos', ordem: 'desconto', minMeta: 0, max: 0, nota: false, melhoria: true, q: '' },
  desejos: { ordem: 'promo', q: '' },
  buscar: { q: '' },
};
function loadFilters() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('rs-filters') || '{}');
  } catch {
    saved = {};
  }
  const out = {};
  for (const k of Object.keys(DEFAULT_FILTERS)) out[k] = { ...DEFAULT_FILTERS[k], ...(saved[k] || {}), q: '' };
  return out;
}
function saveFilters() {
  const copy = {};
  for (const [k, v] of Object.entries(state.filters)) copy[k] = { ...v, q: '' };
  try {
    localStorage.setItem('rs-filters', JSON.stringify(copy));
  } catch {
    /* sem espaço */
  }
}

const state = {
  meta: null,
  catalog: null,
  prices: null,
  idx: null,
  settings: { ...RS.DEFAULT_SETTINGS },
  wishlist: {},
  notified: {},
  tab: 'criticos',
  filters: loadFilters(),
  rows: [],
  toVM: null,
  shown: 0,
  installEvt: null,
  swReg: null,
  sheetOpen: false,
  loading: false,
  pushCfg: null,
};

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
    if (g.s) {
      if (!bySlug.has(g.s)) bySlug.set(g.s, []);
      bySlug.get(g.s).push(g);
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

// ------------------------------------------------------------------ listas
function scoreRows(tab) {
  const kind = tab === 'criticos' ? 'm' : 'u';
  const f = state.filters[tab];
  const q = RS.norm(f.q);
  const rows = [];
  for (const m of state.idx.mcList) {
    let bit;
    if (f.plat === 's2') bit = 2;
    else if (f.plat === 's1') bit = 1;
    else bit = m.on & 2 && (m.s2m !== undefined || m.s2u !== undefined) ? 2 : m.on & 1 ? 1 : 2;
    if (f.plat !== 'ambos' && !(m.on & bit)) continue;
    let score;
    let n;
    if (f.base === 'global') {
      score = kind === 'm' ? m.gm : m.gu;
      n = kind === 'm' ? m.gmc : m.guc;
    } else {
      score = m[`s${bit}${kind}`];
      n = m[`s${bit}${kind}c`];
    }
    if (score === undefined || score === null) continue;
    n = n || 0;
    if (n < f.min) continue;
    const prod = productFor(m, bit, f.promo);
    if (f.eshop && !prod) continue;
    if (f.promo && !(prod && prod.pr && prod.pr.sale !== null)) continue;
    if (q && !m._n.includes(q) && !(prod && prod._n.includes(q))) continue;
    rows.push({ m, bit, score, n, prod });
  }
  const mean = rows.reduce((a, r) => a + r.score, 0) / (rows.length || 1);
  const M = kind === 'm' ? 10 : 50;
  for (const r of rows) r.key = f.ajuste ? RS.bayes(r.score, r.n, mean, M) : r.score;
  rows.sort((a, b) => b.key - a.key || b.n - a.n);
  return rows;
}

function dealRows() {
  const f = state.filters.promocoes;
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
    const v = m ? RS.versionScores(m, g.p & 2 ? 2 : 1) : null;
    const meta = v ? v.meta ?? v.gMeta : null;
    const user = v ? v.user ?? v.gUser : null;
    if (f.nota && meta === null && user === null) continue;
    if (f.minMeta && !(meta !== null && meta >= f.minMeta)) continue;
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

function wishRows() {
  const f = state.filters.desejos;
  const q = RS.norm(f.q);
  const rows = [];
  for (const w of Object.values(state.wishlist)) {
    let g = w.n ? state.idx.byN.get(w.n) : null;
    const m = (g && g.s && state.idx.mc[g.s]) || (w.s && state.idx.mc[w.s]) || null;
    if (!g && m) g = productFor(m, m.on & 2 ? 2 : 1, true);
    if (q && !RS.norm(w.t).includes(q)) continue;
    rows.push({ w, g, m });
  }
  const onSale = (r) => (r.g && r.g.pr && r.g.pr.sale !== null ? r.g.pr.pct : -1);
  const sorters = {
    promo: (a, b) => onSale(b) - onSale(a) || a.w.t.localeCompare(b.w.t, 'pt-BR'),
    nome: (a, b) => a.w.t.localeCompare(b.w.t, 'pt-BR'),
    preco: (a, b) => (a.g?.pr?.final ?? 1e9) - (b.g?.pr?.final ?? 1e9),
    recente: (a, b) => (b.w.at || '').localeCompare(a.w.at || ''),
  };
  rows.sort(sorters[f.ordem] || sorters.promo);
  return rows;
}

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
const wkeyOf = (g, m) => (g ? `n:${g.n}` : `m:${m.slug}`);
const inWish = (k) => !!state.wishlist[k];

function platBadges(bits) {
  let s = '';
  if (bits & 2) s += '<span class="plat s2">Switch 2</span>';
  if (bits & 1) s += '<span class="plat">Switch</span>';
  return s;
}

function scoreChip(kind, v, mode = 'versao') {
  const isMeta = kind === 'meta';
  const unit = (n) => (isMeta ? (n === 1 ? 'crítica' : 'críticas') : n === 1 ? 'nota' : 'notas');
  const fmt = (x) => (x === null || x === undefined ? null : isMeta ? String(x) : RS.user(x));
  let val, n, sv, sn, label;
  const vv = v ? (isMeta ? v.meta : v.user) : null;
  const vn = v ? (isMeta ? v.metaN : v.userN) : 0;
  const gv = v ? (isMeta ? v.gMeta : v.gUser) : null;
  const gn = v ? (isMeta ? v.gMetaN : v.gUserN) : 0;
  const platTag = v && v.bit === 2 ? 'S2' : v && v.bit === 1 ? 'S1' : '';
  if (mode === 'global') {
    [val, n, sv, sn] = [gv, gn, vv, vn];
    label = isMeta ? 'Crítica' : 'Usuários';
  } else {
    [val, n, sv, sn] = [vv, vn, gv, gn];
    label = `${isMeta ? 'Crítica' : 'Usuários'}${platTag ? ` · ${platTag}` : ''}`;
  }
  const cls = isMeta ? metaCls(val) : userCls(val);
  const low = val !== null && val !== undefined && n < (isMeta ? 7 : 30);
  const nTxt = val === null || val === undefined ? 'sem nota' : `${v && v.approx ? '≈ ' : ''}${RS.count(n)} ${unit(n)}`;
  let small = '';
  if (sv !== null && sv !== undefined) {
    if (sv === val && sn === n) small = mode === 'global' ? `= ${platTag || 'versão'}` : '= global';
    else small = `${mode === 'global' ? platTag || 'Versão' : 'Global'} ${fmt(sv)} · ${RS.count(sn)}`;
  }
  return `<div class="sc ${isMeta ? 'crit' : 'user'} ${cls}${low ? ' low' : ''}"><b>${fmt(val) ?? 'tbd'}</b><span><i>${label}</i><em>${nTxt}</em>${small ? `<small>${small}</small>` : ''}</span></div>`;
}

function priceLine(g, m) {
  if (!g) return m ? '<div class="pline"><span class="na">Fora da eShop Brasil</span></div>' : '';
  const p = g.pr;
  if (!p) {
    const future = g.r && Date.parse(g.r) > Date.now();
    return `<div class="pline"><span class="na">${future ? 'Em breve na eShop' : 'Sem preço na eShop'}</span></div>`;
  }
  const tracked = state.meta && state.meta.since && Date.now() - Date.parse(state.meta.since) > 30 * 864e5;
  if (p.sale !== null) {
    return `<div class="pline sale"><span class="pct">−${p.pct}%</span><b>${RS.money(p.final)}</b><s>${RS.money(p.reg)}</s>${
      tracked && p.isLowest ? '<span class="lowest">↓ menor preço</span>' : ''
    }</div>`;
  }
  return `<div class="pline"><b>${RS.money(p.reg)}</b>${p.low < p.reg - 0.001 ? `<span class="na">já foi ${RS.money(p.low)}</span>` : ''}</div>`;
}

function card(vm) {
  const extra = [];
  if (vm.kind === 'u') extra.push('<span class="tag">Pacote de melhoria</span>');
  else if (vm.kind === 'b') extra.push('<span class="tag">Pacote</span>');
  if (vm.endTxt) extra.push(`<span class="tag">${esc(vm.endTxt)}</span>`);
  return `<article class="card" data-open="${esc(vm.key)}">
<div class="cover">${vm.img ? `<img src="${esc(vm.img)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${vm.rank ? `<span class="rank">${vm.rank}</span>` : ''}</div>
<div class="main"><h3 class="title">${esc(vm.title)}</h3><div class="sub">${platBadges(vm.bits)}${vm.year ? `<span>${vm.year}</span>` : ''}${extra.join('')}</div>${priceLine(vm.g, vm.m)}</div>
<button class="wish${inWish(vm.wkey) ? ' on' : ''}" type="button" data-wish="${esc(vm.wkey)}" aria-label="Lista de desejos">${ICON.heart}</button>
<div class="row">${
    vm.v ? scoreChip('meta', vm.v, vm.mode) + scoreChip('user', vm.v, vm.mode) : '<div class="sc none nosc"><span><em>Sem nota no Metacritic</em></span></div>'
  }</div>
</article>`;
}

function vmFromScoreRow(r, rank, mode) {
  const { m, bit, prod } = r;
  return {
    key: prod ? `n:${prod.n}` : `m:${m.slug}`,
    wkey: wkeyOf(prod, m),
    title: m.t,
    img: prod ? RS.eshopImg(prod) : RS.mcImg(m),
    bits: m.on,
    year: yearOf(m[`s${bit}r`] || m.r),
    rank,
    v: RS.versionScores(m, bit),
    g: prod,
    m,
    kind: prod && prod.k,
    mode,
    endTxt: prod && prod.pr && prod.pr.sale !== null ? endsLabel(prod.pr.end) : '',
  };
}
function vmFromGame(g) {
  const m = g.s ? state.idx.mc[g.s] : null;
  return {
    key: `n:${g.n}`,
    wkey: `n:${g.n}`,
    title: g.t,
    img: RS.eshopImg(g),
    bits: g.p,
    year: yearOf(g.r),
    v: m ? RS.versionScores(m, g.p & 2 ? 2 : 1) : null,
    g,
    m,
    kind: g.k,
    endTxt: g.pr && g.pr.sale !== null ? endsLabel(g.pr.end) : '',
  };
}
function vmFromMc(m) {
  const bit = m.on & 2 ? 2 : 1;
  return vmFromScoreRow({ m, bit, prod: productFor(m, bit) });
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
const FILTER_LABEL = { plat: 'Plataforma', base: 'Tipo de nota', min: 'Mínimo de avaliações', ordem: 'Ordenar por', minMeta: 'Metascore mínimo', max: 'Preço máximo' };
function sel(name, value, options) {
  return `<label class="chip sel"><select data-f="${name}" aria-label="${FILTER_LABEL[name] || name}">${options
    .map(([v, l]) => `<option value="${v}"${String(v) === String(value) ? ' selected' : ''}>${esc(l)}</option>`)
    .join('')}</select></label>`;
}
const tog = (name, on, label) => `<button type="button" class="chip${on ? ' on' : ''}" data-toggle="${name}">${label}</button>`;
const searchBox = (value, ph, autofocus = false) =>
  `<label class="search">${ICON.search}<input type="search" data-f="q" placeholder="${esc(ph)}" value="${esc(value)}" enterkeyhint="search" autocomplete="off"${autofocus ? ' autofocus' : ''}></label>`;

function filtersFor(tab) {
  const f = state.filters[tab];
  if (tab === 'criticos' || tab === 'usuarios') {
    const isMeta = tab === 'criticos';
    const mins = isMeta ? [4, 7, 10, 15, 20, 30, 50] : [10, 25, 50, 100, 250, 500, 1000];
    return `<div class="filters">${searchBox(f.q, 'Filtrar por nome')}
<div class="chips">
${sel('plat', f.plat, [['ambos', 'Switch 2 + Switch'], ['s2', 'Só Switch 2'], ['s1', 'Só Switch']])}
${sel('base', f.base, [['versao', 'Nota da versão'], ['global', 'Nota global']])}
${sel('min', f.min, mins.map((n) => [n, `Mín. ${n} ${isMeta ? 'críticas' : 'notas'}`]))}
${tog('ajuste', f.ajuste, 'Ajustar pela quantidade')}
${tog('eshop', f.eshop, 'Na eShop BR')}
${tog('promo', f.promo, 'Em promoção')}
</div></div>`;
  }
  if (tab === 'promocoes') {
    return `<div class="filters">${searchBox(f.q, 'Filtrar promoções por nome')}
<div class="chips">
${sel('ordem', f.ordem, [['desconto', 'Maior desconto'], ['preco', 'Menor preço'], ['nota', 'Melhor Metascore'], ['usuarios', 'Melhor nota de usuários'], ['fim', 'Terminando antes']])}
${sel('plat', f.plat, [['ambos', 'Switch 2 + Switch'], ['s2', 'Só Switch 2'], ['s1', 'Só Switch']])}
${sel('minMeta', f.minMeta, [[0, 'Qualquer Metascore'], [60, 'Metascore 60+'], [70, 'Metascore 70+'], [75, 'Metascore 75+'], [80, 'Metascore 80+'], [85, 'Metascore 85+'], [90, 'Metascore 90+']])}
${sel('max', f.max, [[0, 'Qualquer preço'], [10, 'Até R$ 10'], [25, 'Até R$ 25'], [50, 'Até R$ 50'], [100, 'Até R$ 100'], [200, 'Até R$ 200']])}
${tog('nota', f.nota, 'Só com nota')}
${tog('melhoria', f.melhoria, 'Pacotes de melhoria')}
</div></div>`;
  }
  if (tab === 'desejos') {
    return `<div class="filters">${searchBox(f.q, 'Filtrar sua lista')}
<div class="chips">${sel('ordem', f.ordem, [['promo', 'Promoções primeiro'], ['preco', 'Menor preço'], ['nome', 'Nome'], ['recente', 'Adicionados por último']])}</div></div>`;
  }
  if (tab === 'buscar') {
    return `<div class="filters">${searchBox(f.q, 'Buscar qualquer jogo da eShop ou do Metacritic', true)}</div>`;
  }
  return '';
}

function skeleton(n = 6) {
  const one =
    '<div class="card skeleton"><div class="cover"></div><div class="main"><div class="bar" style="width:80%"></div><div class="bar" style="width:45%"></div></div><div></div><div class="row"><div class="bar" style="flex:1;height:40px"></div><div class="bar" style="flex:1;height:40px"></div></div></div>';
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
  if (tab === 'ajustes') {
    view.innerHTML = settingsView();
    afterSettings();
    return;
  }
  if (!state.idx) {
    view.innerHTML = state.meta && state.meta.status === 'pending' ? pendingScreen() : filtersFor(tab) + skeleton();
    return;
  }
  view.innerHTML = `${filtersFor(tab)}${tab === 'desejos' ? wishBanner() : ''}<div class="count-line" id="countLine"></div><div class="list" id="list"></div>`;
  refreshList();
  if (tab === 'buscar') setTimeout(() => $('.filters input')?.focus(), 50);
}

function detailProgress() {
  const c = state.meta && state.meta.counts;
  if (!c || !c.scored) return '';
  const pct = Math.min(100, Math.round((100 * (c.detailed || 0)) / c.scored));
  return pct < 95 ? ` · coletando notas por plataforma (${pct}%)` : '';
}

function refreshList() {
  const tab = state.tab;
  const cl = $('#countLine');
  const f = state.filters[tab];
  if (tab === 'criticos' || tab === 'usuarios') {
    const rows = scoreRows(tab);
    const what = tab === 'criticos' ? 'Metascore' : 'nota de usuários';
    cl.textContent = `${rows.length.toLocaleString('pt-BR')} jogos · ${f.ajuste ? `${what} ajustado pela quantidade` : `maior ${what}`} · ${
      f.base === 'global' ? 'nota global' : 'nota da versão'
    }${detailProgress()}`;
    mountList(rows, (r, i) => vmFromScoreRow(r, i, f.base));
    if (!rows.length)
      $('#list').innerHTML = detailProgress()
        ? emptyMsg('As notas ainda estão chegando', 'O servidor está coletando as notas de cada plataforma nas primeiras horas. Enquanto isso, tente diminuir o mínimo de avaliações.')
        : emptyMsg('Nenhum jogo com esses filtros', 'Tente diminuir o mínimo de avaliações ou trocar a plataforma.');
  } else if (tab === 'promocoes') {
    const rows = dealRows();
    cl.textContent = `${rows.length.toLocaleString('pt-BR')} promoções na eShop Brasil`;
    mountList(rows, (r) => vmFromGame(r.g));
    if (!rows.length) $('#list').innerHTML = emptyMsg('Nenhuma promoção com esses filtros', 'Ajuste os filtros acima.');
  } else if (tab === 'desejos') {
    const rows = wishRows();
    const sale = rows.filter((r) => r.g && r.g.pr && r.g.pr.sale !== null).length;
    cl.textContent = rows.length ? `${rows.length} jogo${rows.length > 1 ? 's' : ''} · ${sale} em promoção agora` : '';
    mountList(rows, (r) => {
      const vm = r.g ? vmFromGame(r.g) : r.m ? vmFromMc(r.m) : { key: r.w.k, wkey: r.w.k, title: r.w.t, bits: 0 };
      vm.wkey = r.w.k;
      if (r.w.target) vm.endTxt = `alvo ${RS.money(r.w.target)}${vm.endTxt ? ' · ' + vm.endTxt : ''}`;
      return vm;
    });
    if (!rows.length)
      $('#list').innerHTML = emptyMsg(
        Object.keys(state.wishlist).length ? 'Nada encontrado' : 'Sua lista de desejos está vazia',
        'Toque no ♡ de qualquer jogo para acompanhar o preço e ser avisado quando entrar em promoção.'
      );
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

// ------------------------------------------------------------------ detalhes
function openDetails(key) {
  if (!state.idx) return;
  let g = null;
  let m = null;
  if (key.startsWith('n:')) {
    g = state.idx.byN.get(key.slice(2)) || null;
    m = g && g.s ? state.idx.mc[g.s] : null;
  } else {
    m = state.idx.mc[key.slice(2)] || null;
    g = m ? productFor(m, m.on & 2 ? 2 : 1) : null;
  }
  if (!g && !m) return;
  const slug = (m && m.slug) || (g && g.s);
  const wkey = wkeyOf(g, m);
  const title = g ? g.t : m.t;
  const hero = g ? RS.eshopImg(g, 900, 506) : RS.mcImg(m);
  const others = slug ? (state.idx.bySlug.get(slug) || []).filter((x) => x !== g) : [];

  let scores = '';
  if (m) {
    const parts = [];
    for (const bit of [2, 1]) {
      if (!(m.on & bit)) continue;
      const v = RS.versionScores(m, bit);
      if (v.bit !== bit) continue;
      parts.push(`<div class="vlabel">Versão Nintendo Switch${bit === 2 ? ' 2' : ''}</div>${scoreChip('meta', { ...v, gMeta: null }, 'versao')}${scoreChip('user', { ...v, gUser: null }, 'versao')}`);
    }
    const gv = RS.versionScores(m, 0);
    const lead = m.l ? ` — plataforma líder: ${esc(m.l)}` : '';
    parts.push(
      `<div class="vlabel">Global (nota principal do Metacritic${lead})</div>${scoreChip('meta', { ...gv, meta: gv.gMeta, metaN: gv.gMetaN, gMeta: null, bit: 0 }, 'versao')}${scoreChip('user', { ...gv, user: gv.gUser, userN: gv.gUserN, gUser: null, bit: 0 }, 'versao')}`
    );
    let table = '';
    if (m.pl && m.pl.length > 1) {
      const rowsPl = m.pl
        .filter((p) => p[1] !== null && p[1] !== undefined)
        .sort((a, b) => (b[2] || 0) - (a[2] || 0))
        .map((p) => `<tr><td><span class="mini ${metaCls(p[1])}">${p[1]}</span>${esc(p[0])}</td><td>${RS.count(p[2])} críticas</td></tr>`)
        .join('');
      let tot = 0;
      let sum = 0;
      for (const p of m.pl) if (p[1] !== null && p[1] !== undefined && p[2]) [tot, sum] = [tot + p[2], sum + p[1] * p[2]];
      table = `<table class="plat-table"><tbody>${rowsPl}</tbody></table>${
        tot ? `<p class="note">Média de todas as plataformas (ponderada pelo nº de críticas): <b>${(sum / tot).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}</b> com ${RS.count(tot)} críticas.</p>` : ''
      }`;
    }
    scores = `<div class="section"><h3>Notas no Metacritic</h3><div class="score-grid">${parts.join('')}</div>${table}${
      m.x ? '<p class="note">Dados preliminares: as notas por plataforma chegam nas próximas atualizações.</p>' : ''
    }<p class="note">${(m.g || []).map(esc).join(' · ')}${m.r ? `${m.g && m.g.length ? ' · ' : ''}lançado em ${fmtDate(m.r)}` : ''}</p></div>`;
  }

  let price = '';
  if (g) {
    const p = g.pr;
    const since = state.meta && state.meta.since ? ` (acompanhando desde ${fmtDate(state.meta.since)})` : '';
    if (p) {
      price = `<div class="section"><h3>Preço na eShop Brasil</h3>
<div class="big-price${p.sale !== null ? ' sale' : ''}"><b>${RS.money(p.final)}</b>${p.sale !== null ? `<span class="pct">−${p.pct}%</span><s>${RS.money(p.reg)}</s>` : ''}</div>
<dl class="kv">${p.sale !== null && p.end ? `<dt>Promoção termina</dt><dd>${fmtDate(p.end, true)}</dd>` : ''}
<dt>Preço normal</dt><dd>${RS.money(p.reg)}</dd>
<dt>Menor preço registrado</dt><dd>${RS.money(p.low)}${p.lowD ? ` · ${fmtDate(p.lowD)}` : ''}</dd>
${g.r ? `<dt>Lançamento</dt><dd>${fmtDate(g.r)}</dd>` : ''}</dl>
<p class="note">Menor preço visto pelo app${since}.</p></div>`;
    } else {
      price = `<div class="section"><h3>Preço na eShop Brasil</h3><p class="note">Sem preço no momento (pré-venda ainda não aberta ou fora de venda).</p></div>`;
    }
  } else if (m) {
    price = `<div class="section"><h3>Preço na eShop Brasil</h3><p class="note">Não encontrado na eShop brasileira. Pode estar só em mídia física, ter outro nome na loja ou não ser vendido no Brasil.</p></div>`;
  }
  const otherList = others.length
    ? `<div class="section"><h3>Outras versões na eShop</h3><table class="plat-table"><tbody>${others
        .map(
          (o) =>
            `<tr data-open="n:${o.n}"><td>${platBadges(o.p)} ${esc(o.t)}${o.k === 'u' ? ' <span class="tag">melhoria</span>' : ''}</td><td>${
              o.pr ? `${o.pr.sale !== null ? `<b style="color:var(--sale)">−${o.pr.pct}%</b> ` : ''}${RS.money(o.pr.final)}` : '—'
            }</td></tr>`
        )
        .join('')}</tbody></table></div>`
    : '';

  const w = state.wishlist[wkey];
  const wishSec = `<div class="section"><h3>Lista de desejos</h3>
<button class="btn ${w ? '' : 'primary'}" style="width:100%" data-wish="${esc(wkey)}" data-in-sheet="1">${ICON.heart} ${w ? 'Remover da lista de desejos' : 'Adicionar à lista de desejos'}</button>
${
  w && g
    ? `<div class="target-row"><input type="number" inputmode="decimal" min="0" step="0.01" placeholder="Preço-alvo (opcional), ex.: 99,90" value="${w.target ?? ''}" data-target="${esc(wkey)}"><button class="btn small" data-action="save-target" data-key="${esc(wkey)}">Salvar</button></div><p class="note">Você recebe um alerta quando entrar em promoção ou quando o preço chegar ao alvo.</p>`
    : ''
}</div>`;

  const links = `<div class="actions">${
    g ? `<a class="btn primary ${slug ? '' : 'wide'}" href="${esc(RS.eshopUrl(g))}" target="_blank" rel="noopener">${ICON.cart} eShop</a>` : ''
  }${slug ? `<a class="btn ${g ? '' : 'wide'}" href="${esc(RS.mcUrl(slug))}" target="_blank" rel="noopener">Metacritic ${ICON.ext}</a>` : ''}</div>`;

  showSheet(`<div class="grab"><button class="icon-btn" data-action="close-sheet" aria-label="Fechar">${ICON.close}</button></div>
${hero ? `<img class="hero${g ? '' : ' square'}" src="${esc(hero)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
<div class="sheet-body"><h2>${esc(title)}</h2><div class="sub">${platBadges(g ? g.p : m.on)}${g && g.k === 'u' ? '<span class="tag">Pacote de melhoria</span>' : ''}</div>
${price}${scores}${otherList}${wishSec}${links}</div>`);
}

function showSheet(html) {
  closeSheet(true);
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

// ------------------------------------------------------------------ lista de desejos
async function toggleWish(wkey) {
  if (!state.idx) return;
  let added = false;
  if (state.wishlist[wkey]) {
    delete state.wishlist[wkey];
    toast('Removido da lista de desejos');
  } else {
    let entry;
    if (wkey.startsWith('n:')) {
      const g = state.idx.byN.get(wkey.slice(2));
      if (!g) return;
      entry = { k: wkey, n: g.n, s: g.s, t: g.t, at: new Date().toISOString() };
      if (g.pr) state.notified[g.n] = g.pr.final;
    } else {
      const m = state.idx.mc[wkey.slice(2)];
      if (!m) return;
      entry = { k: wkey, s: m.slug, t: m.t, at: new Date().toISOString() };
    }
    state.wishlist[wkey] = entry;
    added = true;
    navigator.vibrate?.(12);
    await RS.kv.set('notified', state.notified);
  }
  await RS.kv.set('wishlist', state.wishlist);
  $$(`[data-wish="${CSS.escape(wkey)}"]`).forEach((b) => {
    b.classList.toggle('on', added);
    if (b.classList.contains('wish')) {
      b.classList.remove('pop');
      void b.offsetWidth;
      if (added) b.classList.add('pop');
    }
  });
  updateBadges();
  if ($('.sheet')) {
    const open = $('.sheet [data-in-sheet]');
    if (open) openDetails(wkey.startsWith('n:') ? wkey : `m:${wkey.slice(2)}`);
  }
  if (state.tab === 'desejos' && !$('.sheet')) refreshList();
  if (added && 'Notification' in window && Notification.permission === 'default') {
    toast('Quer ser avisado quando entrar em promoção?', 'Ativar alertas', enableNotifications, 7000);
  } else if (added) toast('Adicionado à lista de desejos ❤️');
}

function updateBadges() {
  const a = $('.tabbar a[data-tab="desejos"]');
  if (!a) return;
  a.querySelector('.dot')?.remove();
  if (!state.idx) return;
  const n = wishRows().filter((r) => r.g && r.g.pr && r.g.pr.sale !== null).length;
  if (n) a.insertAdjacentHTML('beforeend', `<span class="dot">${n}</span>`);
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
  const theme = localStorage.getItem('rs-theme') || 'auto';
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const repo = repoInfo();
  const m = state.meta;
  const c = (m && m.counts) || {};
  const src = (m && m.sources) || {};
  const okTxt = (v) => (v === 'ok' ? '<span class="status-ok">ok</span>' : `<span class="status-warn">${esc(v || '—')}</span>`);
  const cfg = state.pushCfg;
  const opt = (val, cur, label) => `<option value="${val}"${String(val) === String(cur) ? ' selected' : ''}>${label}</option>`;
  return `<div class="settings">
<div class="section"><h3>Aparência</h3>
<div class="seg" role="group" aria-label="Tema">
<button type="button" data-theme-btn="auto" class="${theme === 'auto' ? 'on' : ''}">Automático</button>
<button type="button" data-theme-btn="dark" class="${theme === 'dark' ? 'on' : ''}">Escuro OLED</button>
<button type="button" data-theme-btn="light" class="${theme === 'light' ? 'on' : ''}">Claro</button></div>
<p class="note">O modo escuro usa preto puro, que apaga os pixels da tela AMOLED do S23 Ultra e economiza bateria.</p></div>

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

<div class="section"><h3>Dados</h3>
${
  m && m.status === 'ok'
    ? `<dl class="kv"><dt>Última atualização</dt><dd>${fmtDate(m.updatedAt, true)} (${timeAgo(m.updatedAt)})</dd>
<dt>Jogos na eShop Brasil</dt><dd>${(c.eshop || 0).toLocaleString('pt-BR')}</dd>
<dt>Em promoção agora</dt><dd>${(c.deals || 0).toLocaleString('pt-BR')}</dd>
<dt>Jogos com nota no Metacritic</dt><dd>${(c.scored || 0).toLocaleString('pt-BR')}</dd>
<dt>Notas por plataforma prontas</dt><dd>${(c.detailed || 0).toLocaleString('pt-BR')}</dd>
<dt>eShop · preços · Metacritic</dt><dd>${okTxt(src.eshop)} · ${okTxt(src.precos)} · ${okTxt(src.metacritic)}</dd></dl>
<p class="note">O servidor atualiza a cada 2 horas. O app verifica sozinho quando você abre e em segundo plano.</p>`
    : '<p class="note">Ainda sem dados publicados.</p>'
}
<div class="actions"><button class="btn" data-action="refresh">Verificar agora</button>${
    repo ? `<a class="btn" href="${repo.base}/actions/workflows/atualizar.yml" target="_blank" rel="noopener">Coleta ${ICON.ext}</a>` : ''
  }</div></div>

<div class="section"><h3>Lista de desejos</h3>
<p class="note" style="margin-top:0">A lista fica salva neste aparelho. Faça um backup para levar a outro celular.</p>
<div class="actions"><button class="btn" data-action="export-wish">${ICON.copy} Copiar backup</button><button class="btn" data-action="import-wish">Restaurar</button></div></div>

${state.installEvt ? `<div class="section"><h3>Instalar</h3><button class="btn primary" style="width:100%" data-action="install">${ICON.download} Instalar como app</button></div>` : ''}

<div class="section"><h3>Como ler as notas</h3>
<p class="note" style="margin-top:0"><b>Crítica (Metascore)</b>: média das críticas profissionais, de 0 a 100. Verde a partir de 75, amarelo de 50 a 74, vermelho abaixo de 50.</p>
<p class="note"><b>Usuários (User Score)</b>: média das notas dos jogadores, de 0 a 10. Verde a partir de 7,5.</p>
<p class="note"><b>S2 / S1</b>: nota da versão de Nintendo Switch 2 ou Nintendo Switch, como no filtro de plataforma do Metacritic. Se o jogo não tem versão de Switch 2, vale a do Switch (o Switch 2 roda os dois).</p>
<p class="note"><b>Global</b>: a nota principal que o Metacritic mostra na página do jogo, que vem da plataforma com mais críticas (a "plataforma líder", muitas vezes o PC ou PS5). Nos detalhes do jogo aparecem todas as plataformas e a média ponderada entre elas.</p>
<p class="note"><b>Quantidade</b>: quanto mais avaliações, mais confiável a nota. O ⚠ marca notas com poucas avaliações (menos de 7 críticas ou 30 notas de usuários). Use o filtro "Mín." para esconder essas notas.</p>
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
    const txt = {
      ok: 'Ativa: o Android verifica os preços algumas vezes por dia, mesmo com o app fechado.',
      off: 'Disponível, mas desligada.',
      'needs-install': 'Instale o app na tela inicial (menu ⋮ do Chrome › Instalar app) para liberar.',
      unsupported: 'Este navegador não oferece. Use o push do servidor abaixo.',
    }[ps];
    psEl.textContent = txt;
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

// ------------------------------------------------------------------ tema
function applyTheme(t) {
  try {
    localStorage.setItem('rs-theme', t);
  } catch {
    /* */
  }
  document.documentElement.dataset.theme = t;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('meta[name=theme-color]').content = dark ? '#000000' : '#f2f3f6';
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(localStorage.getItem('rs-theme') || 'auto'));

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
const TABS = ['criticos', 'usuarios', 'promocoes', 'desejos', 'ajustes', 'buscar'];
function route() {
  const t = (location.hash || '#criticos').slice(1);
  state.tab = TABS.includes(t) ? t : 'criticos';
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
    await toggleWish(wishBtn.dataset.wish);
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
    if (a === 'export-wish') return copyText(JSON.stringify({ app: 'radar-switch', wishlist: state.wishlist }), 'Backup copiado. Guarde em um lugar seguro.');
    if (a === 'import-wish') return importWish();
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
  const k = el.dataset.f;
  if (!k || !state.filters[state.tab]) return;
  state.filters[state.tab][k] = el.tagName === 'SELECT' && /^-?\d+(\.\d+)?$/.test(el.value) ? Number(el.value) : el.value;
  if (k === 'q') return refreshSoon();
  saveFilters();
  refreshList();
});
document.addEventListener('change', async (e) => {
  const el = e.target;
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
    if (ok) toast(okMsg);
    else prompt('Copie o texto:', text);
  }
}

async function importWish() {
  const raw = prompt('Cole aqui o backup da lista de desejos:');
  if (!raw) return;
  try {
    const j = JSON.parse(raw);
    const list = j.wishlist || j;
    let n = 0;
    for (const [k, v] of Object.entries(list)) {
      if (v && v.k && v.t && !state.wishlist[k]) {
        state.wishlist[k] = v;
        n++;
      }
    }
    await RS.kv.set('wishlist', state.wishlist);
    toast(`${n} jogo${n === 1 ? '' : 's'} restaurado${n === 1 ? '' : 's'}`);
    updateBadges();
  } catch {
    toast('Backup inválido');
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
  let shown = 0;
  try {
    shown = Number(localStorage.getItem('rs-install-hint') || 0);
    localStorage.setItem('rs-install-hint', String(shown + 1));
  } catch {
    /* */
  }
  if (shown < 3) {
    setTimeout(
      () =>
        state.installEvt &&
        toast('Instale o Radar Switch na tela inicial para usar como app', 'Instalar', () => {
          state.installEvt?.prompt();
          state.installEvt = null;
        }, 10000),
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
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing;
      nw?.addEventListener('statechange', () => {
        if (nw.state === 'installed' && navigator.serviceWorker.controller) {
          toast('Nova versão do app disponível', 'Atualizar', () => nw.postMessage({ type: 'SKIP_WAITING' }), 20000);
        }
      });
    });
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloading) return;
      reloading = true;
      location.reload();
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
  route();
  registerSW();
  try {
    const [s, w, n, p] = await Promise.all([RS.kv.get('settings'), RS.kv.get('wishlist'), RS.kv.get('notified'), RS.kv.get('pushcfg')]);
    state.settings = { ...RS.DEFAULT_SETTINGS, ...(s || {}) };
    state.wishlist = w || {};
    state.notified = n || {};
    state.pushCfg = p || null;
  } catch (e) {
    console.warn('IndexedDB indisponível', e);
  }
  state.lastCheck = Date.now();
  await loadData();
  if (!state.idx && state.meta && state.meta.status === 'ok') renderView();
})();
