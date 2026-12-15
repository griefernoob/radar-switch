// Catálogo e preços da Nintendo eShop Brasil.
// - Catálogo: índice Algolia público usado por nintendo.com/pt-br/store
// - Preços oficiais (inclui data de fim da promoção): api.ec.nintendo.com/v1/price
import { fetchJSON, pool, chunk, num, round2, log, warn, dateOnly, sample } from './util.mjs';

const APP_ID = 'U3B6GR4UA3';
const KEYS = [process.env.ALGOLIA_KEY, 'a29c6927638bfd8cee23993e51e721c9'].filter(Boolean);
const ALGOLIA = process.env.ALGOLIA_BASE || `https://${APP_ID.toLowerCase()}-dsn.algolia.net`;
export const INDEX = process.env.ESHOP_INDEX || 'store_game_pt_br';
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

/**
 * Percorre o índice inteiro contornando o limite de 1000 resultados:
 * divide por faixas de preço (price.regPrice) até cada faixa caber numa consulta.
 */
export async function crawlCatalog({ filters = '' } = {}) {
  const seen = new Map();
  const add = (hits) => {
    for (const h of hits || []) if (h && h.objectID && !seen.has(h.objectID)) seen.set(h.objectID, h);
  };
  const count = async (numericFilters, index = INDEX) =>
    (await algolia(index, { hitsPerPage: 0, filters, numericFilters })).nbHits ?? 0;
  const fetchAll = async (numericFilters, index = INDEX) =>
    (await algolia(index, { hitsPerPage: CAP, filters, numericFilters, attributesToHighlight: [], attributesToSnippet: [] })).hits || [];

  const total = await count([]);
  log(`eShop: ${total} itens no índice${filters ? ` (${filters})` : ''}`);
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
        warn(`eShop: o índice entrega no máximo ${cap} itens por consulta; dividindo as faixas de preço.`);
        inRanges -= n;
        const mid = round2(lo + (hi - lo) / 2);
        queue.unshift([lo, mid], [mid, hi]);
      }
      continue;
    }
    if (hi - lo <= 0.011) {
      // Um único preço com mais de 1000 jogos: junta ordenações diferentes.
      warn(`eShop: ${n} itens com o mesmo preço (R$ ${lo}). Usando ordenações alternativas.`);
      for (const idx of [INDEX, `${INDEX}_title_asc`, `${INDEX}_title_des`, `${INDEX}_release_des`]) {
        try {
          add(await fetchAll(nf, idx));
        } catch (e) {
          warn(`índice ${idx}: ${e.message}`);
        }
      }
      continue;
    }
    inRanges -= n; // será recontado nas metades
    const mid = round2(lo + (hi - lo) / (hi > 1000 ? 8 : 2));
    queue.unshift([lo, mid], [mid, hi]);
  }

  // Itens sem preço (ex.: pré-lançamentos) não entram em nenhuma faixa numérica.
  const missing = total - inRanges;
  if (missing > 0) {
    log(`eShop: ${missing} itens sem preço numérico; buscando separadamente`);
    const extra = filters ? `(${filters}) AND NOT price.regPrice:0 TO 10000000` : 'NOT price.regPrice:0 TO 10000000';
    try {
      add((await algolia(INDEX, { hitsPerPage: CAP, filters: extra, attributesToHighlight: [] })).hits);
    } catch (e) {
      warn(`consulta de itens sem preço falhou: ${e.message}`);
    }
    try {
      add(await fetchAll([], `${INDEX}_release_des`));
    } catch (e) {
      warn(`índice por lançamento indisponível: ${e.message}`);
    }
  }
  log(`eShop: ${seen.size} itens coletados (${requests} consultas ao Algolia)`);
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
  const m = u.match(/^\/pt-br\/store\/products\/([^?#]+?)\/?$/);
  return m ? m[1] : u;
}

const DLC_TITLE = /\b(dlc|season pass|passe de temporada|expansion pass|passe de expans[aã]o|pacote de expans[aã]o|soundtrack|trilha sonora|moedas|coins|gems|gemas|currency|costume|skin|outfit|traje)\b/i;
const UPGRADE_TITLE = /(pacote de melhoria|pacote de upgrade|upgrade pack|nintendo switch 2 edition upgrade)/i;

export function classify(hit) {
  const tl = (hit.topLevelFilters || []).map(String);
  const t = String(hit.title || '');
  if (tl.includes(LABEL.upgrade) || UPGRADE_TITLE.test(t)) return 'u';
  const dlcType = hit.dlcType || hit.dlc_type;
  if (tl.includes(LABEL.dlc) || (dlcType && String(dlcType).toLowerCase() !== 'none')) return 'd';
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
    url: compactUrl(hit.url),
    plat: platformFlags(hit),
    img: compactImage(rawImage(hit), nsuid),
    rd: dateOnly(hit.releaseDate || hit.releaseDateDisplay),
    kind: classify(hit),
    reg,
    sale,
    dealFlag: tl.includes(LABEL.deals) || sale !== null,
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
