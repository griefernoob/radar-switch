// Catálogo e preços da Nintendo eShop Brasil.
// - Catálogo: índice Algolia público usado por nintendo.com/pt-br/store
// - Preços oficiais (inclui data de fim da promoção): api.ec.nintendo.com/v1/price
import { fetchJSON, pool, chunk, num, round2, log, warn, dateOnly, sample } from './util.mjs';

const APP_ID = 'U3B6GR4UA3';
const KEYS = [process.env.ALGOLIA_KEY, 'a29c6927638bfd8cee23993e51e721c9'].filter(Boolean);
const ALGOLIA = process.env.ALGOLIA_BASE || `https://${APP_ID.toLowerCase()}-dsn.algolia.net`;
export const INDEX = process.env.ESHOP_INDEX || 'store_game_pt_br';
// Loja dos EUA: mesmos códigos (nsuid) das Américas; usada para achar jogos que faltam no índice brasileiro.
export const US_INDEX = process.env.ESHOP_US_INDEX || 'store_game_en_us';
const PRICE_API = process.env.NINTENDO_PRICE_BASE || 'https://api.ec.nintendo.com';
const CAP = 1000; // limite de resultados por consulta do Algolia

export const LABEL = {
  deals: 'Promoções',
  dlc: 'Conteúdo extra',
  upgrade: 'Pacote de melhoria',
};

let keyIdx = 0;
let requests = 0;

export async function algolia(index, params) {
  let lastErr;
  for (let k = keyIdx; k < KEYS.length; k++) {
    try {
      requests++;
      const r = await fetchJSON(`${ALGOLIA}/1/indexes/${encodeURIComponent(index)}/query`, {
        method: 'POST',
        headers: {
          'x-algolia-application-id': APP_ID,
          'x-algolia-api-key': KEYS[k],
          'content-type': 'application/json',
          referer: 'https://www.nintendo.com/',
          origin: 'https://www.nintendo.com',
        },
        body: JSON.stringify({ query: '', page: 0, analytics: false, clickAnalytics: false, ...params }),
      });
      keyIdx = k;
      if (r?.hits?.length) sample('algoliaHit', r.hits[0]);
      return r;
    } catch (e) {
      lastErr = e;
      if (e.status !== 403 && e.status !== 401) throw e;
    }
  }
  throw lastErr;
}

const priceFilter = (lo, hi) => [`price.regPrice>=${lo}`, `price.regPrice<${hi}`];
const and = (a, b) => (a && b ? `(${a}) AND (${b})` : a || b || '');

// Facetas usadas para dividir grupos com mais de 1000 itens (ex.: centenas de jogos a US$ 9,99).
// A cada nível escolhe a que melhor divide o grupo; itens sem nenhum dos valores entram no "resto".
const SPLIT_FACETS = ['platform', 'dlcType', 'hasDlc', 'contentRatingCode', 'gameGenreLabels', 'playerCount', 'availability', 'editions', 'priceRange'];
const qv = (v) => `"${String(v).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/**
 * Percorre um índice inteiro contornando o limite de 1000 resultados por consulta:
 * divide por faixas de preço (price.regPrice) e, quando não dá mais, por facetas.
 * Usa distinct: false — com o padrão do índice, centenas de produtos ficam escondidos.
 * Itens sem preço numérico (ex.: jogos fora de venda) vêm pela marca "não comprável".
 */
export async function crawlCatalog({ index = INDEX, filters = '', label = 'eShop' } = {}) {
  const seen = new Map();
  const add = (hits) => {
    for (const h of hits || []) if (h && h.objectID && !seen.has(h.objectID)) seen.set(h.objectID, h);
  };
  const base = { distinct: false, attributesToHighlight: [], attributesToSnippet: [] };
  const count = async (numericFilters, f = filters, idx = index) =>
    (await algolia(idx, { ...base, hitsPerPage: 0, filters: f, numericFilters })).nbHits ?? 0;
  const fetchAll = async (numericFilters, f = filters, idx = index) =>
    (await algolia(idx, { ...base, hitsPerPage: CAP, filters: f, numericFilters })).hits || [];

  // Partição recursiva por facetas; no fim, se ainda não couber, junta ordenações diferentes.
  async function byFacets(numericFilters, f, depth = 0, known = null, used = []) {
    const n = known ?? (await count(numericFilters, f));
    if (!n) return;
    if (n <= CAP) return add(await fetchAll(numericFilters, f));
    let best = null;
    if (depth < 6) {
      try {
        const r = await algolia(index, { ...base, hitsPerPage: 0, filters: f, numericFilters, facets: SPLIT_FACETS.filter((x) => !used.includes(x)), maxValuesPerFacet: 60 });
        for (const [name, vals] of Object.entries(r.facets || {})) {
          const entries = Object.entries(vals);
          if (entries.length < 2 || entries.length > 40) continue;
          const maxc = Math.max(...entries.map((e) => e[1]));
          if (maxc >= n) continue; // não divide
          const score = maxc + entries.length * 10;
          if (!best || score < best.score) best = { name, entries, score };
        }
      } catch (e) {
        warn(`${label}: facetas indisponíveis (${e.message})`);
      }
    }
    if (!best) {
      warn(`${label}: ${n} itens não cabem numa consulta (${f || 'sem filtro'}); usando ordenações alternativas.`);
      for (const idx of [index, `${index}_title_asc`, `${index}_title_des`, `${index}_release_des`]) {
        try {
          add(await fetchAll(numericFilters, f, idx));
        } catch (e) {
          warn(`índice ${idx}: ${e.message}`);
        }
      }
      return;
    }
    const parts = best.entries.map(([v]) => `${best.name}:${qv(v)}`);
    for (const part of parts) await byFacets(numericFilters, and(f, part), depth + 1, null, [...used, best.name]);
    await byFacets(numericFilters, and(f, parts.map((x) => `NOT ${x}`).join(' AND ')), depth + 1, null, [...used, best.name]);
  }

  const total = await count([]);
  log(`${label}: ${total} itens no índice${filters ? ` (${filters})` : ''}`);
  if (total <= CAP) {
    add(await fetchAll([]));
    return [...seen.values()];
  }

  const queue = [
    [0, 0.01],
    [0.01, 20],
    [20, 50],
    [50, 100],
    [100, 200],
    [200, 400],
    [400, 10_000_000],
  ];
  let inRanges = 0;
  let cap = CAP; // pode ser menor se o índice limitar a paginação
  while (queue.length) {
    const [lo, hi] = queue.shift();
    const nf = priceFilter(lo, hi);
    const n = await count(nf);
    if (!n) continue;
    inRanges += n;
    if (n <= cap) {
      const hits = await fetchAll(nf);
      add(hits);
      if (hits.length < n && hits.length < cap && hi - lo > 0.011) {
        cap = Math.max(50, hits.length);
        warn(`${label}: o índice entrega no máximo ${cap} itens por consulta; dividindo as faixas de preço.`);
        inRanges -= n;
        const mid = round2(lo + (hi - lo) / 2);
        queue.unshift([lo, mid], [mid, hi]);
      }
      continue;
    }
    if (hi - lo <= 0.011) {
      log(`${label}: ${n} itens com o mesmo preço (${lo}); dividindo por plataforma e tipo.`);
      await byFacets(nf, filters, 0, n);
      continue;
    }
    inRanges -= n; // será recontado nas metades
    const mid = round2(lo + (hi - lo) / (hi > 1000 ? 8 : 2));
    queue.unshift([lo, mid], [mid, hi]);
  }

  // Itens sem preço numérico (fora de venda, pré-lançamentos) não entram em nenhuma faixa.
  const missing = total - inRanges;
  if (missing > 0) {
    const before = seen.size;
    try {
      await byFacets(['eshopDetails.isPurchasable=0'], filters);
    } catch (e) {
      warn(`${label}: consulta de itens não compráveis falhou: ${e.message}`);
    }
    for (const a of ['Em breve', 'Reserve', 'Coming soon', 'Pre-order']) {
      try {
        await byFacets([], and(filters, `availability:"${a}"`));
      } catch {
        /* faceta inexistente neste índice */
      }
    }
    log(`${label}: ${missing} itens sem preço numérico; ${seen.size - before} coletados à parte`);
  }
  log(`${label}: ${seen.size} itens coletados (${requests} consultas ao Algolia até agora)`);
  return [...seen.values()];
}

// ---------- Normalização de cada item do catálogo ----------

const PLATFORM_FIELDS = ['platformCode', 'platform', 'corePlatforms', 'platforms', 'systemNames'];

export function platformFlags(hit) {
  const s = JSON.stringify(PLATFORM_FIELDS.map((f) => hit[f] ?? null)).toLowerCase();
  let f = 0;
  if (/switch[ _-]?2/.test(s)) f |= 2;
  if (/switch(?![ _-]?2)/.test(s)) f |= 1;
  if (!f) {
    const t = String(hit.url || '') + ' ' + String(hit.title || '');
    f = /switch[ _-]?2/i.test(t) ? 2 : 1;
  }
  return f;
}

function rawImage(hit) {
  for (const c of [hit.productImage, hit.productImageSquare, hit.horizontalHeaderImage, hit.boxart, hit.heroBannerUrl]) {
    if (!c) continue;
    if (typeof c === 'string') return c;
    if (typeof c === 'object') {
      const v = c.url || c.secure_url || c.publicId || c.public_id || c.id;
      if (v) return String(v);
    }
  }
  return null;
}

/** Compacta a imagem: "~s:dir/resto" para store/software/<dir>/<nsuid>/<resto> ("~n:" para ncom/). */
export function compactImage(img, nsuid) {
  if (!img) return '';
  let s = img.replace(/^https?:\/\/assets\.nintendo\.com\/image\/upload\/(?:[^/]*[,_:][^/]*\/)*(?:v\d+\/)?/, '');
  const m = s.match(/^(ncom|store)\/software\/([^/]+)\/(\d{14})\/(.+)$/);
  if (m && nsuid && m[3] === nsuid) return `~${m[1][0]}:${m[2]}/${m[4]}`;
  if (/^https?:\/\//.test(s)) return s;
  if (s.startsWith('/')) return 'https://www.nintendo.com' + s;
  return s;
}

function compactUrl(url) {
  if (!url) return '';
  const u = String(url).replace(/^https?:\/\/www\.nintendo\.com/, '');
  const m = u.match(/^(?:\/[a-z]{2}-[a-z]{2})?(?:\/us)?\/store\/products\/([^?#/]+)\/?$/);
  return m ? m[1] : u;
}

const DLC_TITLE = /\b(dlc|season pass|passe de temporada|expansion pass|passe de expans[aã]o|pacote de expans[aã]o|soundtrack|trilha sonora|moedas|coins|gems|gemas|currency|costume|skin|outfit|traje)\b/i;
const UPGRADE_TITLE = /(pacote de melhoria|pacote de upgrade|upgrade pack|nintendo switch 2 edition upgrade)/i;

const BUNDLE_TITLE = /\b(bundle|pacote|pack|collection|cole[cç][aã]o|trilogy|trilogia|set|conjunto|double|duplo|duo)\b/i;

export function classify(hit) {
  const tl = (hit.topLevelFilters || []).map(String);
  const t = String(hit.title || '');
  if (tl.includes(LABEL.upgrade) || UPGRADE_TITLE.test(t)) return 'u';
  const dlcType = String(hit.dlcType || hit.dlc_type || '').toLowerCase();
  // "ROM Bundle" traz o jogo: é como a loja vende edições ("Edição Padrão", "Deluxe Edition") e pacotes de jogos.
  // Vários jogos só existem à venda assim (ex.: Tony Hawk's Pro Skater 3 + 4, Call of Duty, Just Dance).
  if (dlcType === 'rom bundle') return BUNDLE_TITLE.test(t) ? 'b' : 'g';
  if (dlcType && dlcType !== 'none') return 'd'; // DLC avulso, passe de expansão, pacote de DLC
  if (hit.eshopDetails?.productType === 'ADD_ON_CONTENT') return 'd';
  if (tl.includes(LABEL.dlc)) return 'd';
  const cat = String(hit.topLevelCategory || hit.topLevelCategoryCode || hit.productType || '').toLowerCase();
  if (/dlc|add[- ]?on|conte[uú]do/.test(cat)) return 'd';
  if (DLC_TITLE.test(t) && !/\b(edition|edi[cç][aã]o|bundle|pacote)\b/i.test(t)) return 'd';
  if (/\b(bundle|pacote|collection|cole[cç][aã]o|trilogy|trilogia)\b/i.test(t)) return 'b';
  return 'g';
}

export function cleanTitle(t) {
  return String(t || '')
    .replace(/[™®©℠]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeHit(hit) {
  const nsuidRaw = hit.nsuid ?? hit.nsuId ?? hit.id ?? hit.objectID;
  const nsuid = /^\d{14}$/.test(String(nsuidRaw)) ? String(nsuidRaw) : /^\d{14}$/.test(String(hit.objectID)) ? String(hit.objectID) : null;
  const p = hit.price || {};
  const reg = num(p.regPrice ?? p.regularPrice ?? hit.msrp);
  let sale = num(p.salePrice ?? hit.salePrice);
  const fin = num(p.finalPrice ?? hit.finalPrice);
  if (sale === null && fin !== null && reg !== null && fin < reg) sale = fin;
  if (sale !== null && reg !== null && sale >= reg) sale = null;
  const tl = (hit.topLevelFilters || []).map(String);
  return {
    oid: String(hit.objectID),
    nsuid,
    title: cleanTitle(hit.title),
    url: hit.urlKey ? String(hit.urlKey) : compactUrl(hit.url),
    plat: platformFlags(hit),
    img: compactImage(rawImage(hit), nsuid),
    rd: dateOnly(hit.releaseDate || hit.releaseDateDisplay),
    kind: classify(hit),
    reg,
    sale,
    dealFlag: tl.includes(LABEL.deals) || sale !== null,
    buy: hit.eshopDetails ? hit.eshopDetails.isPurchasable !== false : true,
    // Pré-venda: a loja marca como "reservável" (ou disponibilidade "Reserve"/"Pré-venda").
    pre: hit.eshopDetails?.isPreorderable === true || (hit.availability || []).some((a) => /^(reserve|pr[eé][- ]?venda|pre-?order)$/i.test(String(a).trim())),
    pub: cleanTitle(hit.softwarePublisher || hit.publishers?.[0] || ''),
  };
}

// ---------- Preços oficiais ----------

export async function fetchPrices(nsuids, { country = 'BR', lang = 'pt' } = {}) {
  const out = new Map();
  const ids = [...new Set(nsuids.filter(Boolean))];
  const groups = chunk(ids, 50);
  let fails = 0;
  let streak = 0;
  await pool(
    groups,
    3,
    async (g) => {
      try {
        const r = await fetchJSON(`${PRICE_API}/v1/price?country=${country}&lang=${lang}&ids=${g.join(',')}`, { retries: 4 });
        sample('priceApi', r?.prices?.[0]);
        for (const p of r?.prices || []) {
          if (p.discount_price) sample('priceApiOnSale', p);
          const id = String(p.title_id);
          const reg = num(p.regular_price?.raw_value);
          const dp = p.discount_price;
          const sale = dp ? num(dp.raw_value) : null;
          out.set(id, {
            status: p.sales_status || '',
            reg,
            sale: sale !== null && reg !== null && sale < reg ? sale : null,
            start: dp?.start_datetime || '',
            end: dp?.end_datetime || '',
          });
        }
        streak = 0;
      } catch (e) {
        fails++;
        streak++;
        if (fails <= 3) warn(`preços: ${e.message}`);
      }
    },
    { delay: 120, shouldStop: () => streak >= 5 }
  );
  if (streak >= 5) warn('API de preços parece fora do ar; usando os preços do catálogo.');
  log(`Preços oficiais: ${out.size}/${ids.length} consultados (${groups.length} lotes, ${fails} falhas)`);
  return out;
}

export const stats = () => ({ algoliaRequests: requests });
