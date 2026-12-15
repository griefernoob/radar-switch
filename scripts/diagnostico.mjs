#!/usr/bin/env node
// Diagnóstico: confere na eShop Brasil (busca do Algolia) os jogos do Metacritic que o app mostra como
// "fora da eShop Brasil" e mede o que a varredura do catálogo deixa de coletar. Gera diagnostico.json.
import fs from 'node:fs';
import { pool, log } from './lib/util.mjs';
import * as eshop from './lib/eshop.mjs';

const cat = JSON.parse(fs.readFileSync('site/data/catalog.json', 'utf8'));
const inCatalog = new Set(cat.games.map((g) => g.n));
const linked = new Set(cat.games.filter((g) => g.s).map((g) => g.s));
const unmatched = Object.entries(cat.mc)
  .filter(([slug]) => !linked.has(slug))
  .map(([slug, m]) => ({ slug, t: m.t, on: m.on, r: m.r, gmc: m.gmc || 0 }));
log(`Metacritic sem produto: ${unmatched.length}`);

const FIELDS = ['objectID', 'nsuid', 'title', 'url', 'platform', 'platformCode', 'corePlatforms', 'price', 'eshopDetails', 'topLevelFilters', 'topLevelCategory', 'topLevelCategoryCode', 'productType', 'dlcType', 'hasDlc', 'availability', 'visibleInSearch', 'releaseDate', 'editions', 'sku', 'titleKey', 'urlKey'];
const slim = (h) => {
  const o = {};
  for (const f of FIELDS) if (h[f] !== undefined) o[f] = h[f];
  o.kind = eshop.classify(h);
  o.plat = eshop.platformFlags(h);
  o.inCatalog = !!(h.nsuid && inCatalog.has(String(h.nsuid)));
  return o;
};

// 1) Varredura completa, como na coleta
const crawled = await eshop.crawlCatalog();
const crawledIds = new Set(crawled.map((h) => h.objectID));
log(`Varredura: ${crawled.length} itens`);

// 2) Contagens que explicam a diferença
const q = (params) => eshop.algolia(eshop.INDEX, { hitsPerPage: 0, ...params });
const counts = {};
for (const [name, params] of Object.entries({
  total: {},
  comRegPrice: { numericFilters: ['price.regPrice>=0'] },
  comFinalPrice: { numericFilters: ['price.finalPrice>=0'] },
  comEshopRegular: { numericFilters: ['eshopDetails.regularPrice>=0'] },
  notRegPriceRange: { filters: 'NOT price.regPrice:0 TO 10000000' },
})) {
  try {
    counts[name] = (await q(params)).nbHits;
  } catch (e) {
    counts[name] = 'erro: ' + e.message.slice(0, 120);
  }
}
let notHits = [];
try {
  notHits = (await eshop.algolia(eshop.INDEX, { hitsPerPage: 1000, filters: 'NOT price.regPrice:0 TO 10000000' })).hits || [];
} catch {}
counts.notRegPriceRangeRetornados = notHits.length;
let facets = null;
try {
  facets = (await eshop.algolia(eshop.INDEX, { hitsPerPage: 0, facets: ['*'], maxValuesPerFacet: 60 })).facets;
} catch (e) {
  facets = 'erro: ' + e.message;
}
log('Contagens:', JSON.stringify(counts));

// 3) Busca por título de cada jogo "fora da eShop"
const clean = (t) => String(t).replace(/\s*\((19|20)\d\d\)\s*$/, '').replace(/[™®©]/g, '').trim();
const found = new Map(); // objectID → hit (para os que a varredura não pegou)
const results = await pool(
  unmatched,
  4,
  async (m) => {
    const r = await eshop.algolia(eshop.INDEX, { query: clean(m.t), hitsPerPage: 6, attributesToHighlight: [], attributesToSnippet: [] });
    const hits = (r.hits || []).map((h) => {
      if (!crawledIds.has(h.objectID)) found.set(h.objectID, h);
      return { ...slim(h), crawled: crawledIds.has(h.objectID) };
    });
    return { ...m, hits };
  },
  { delay: 60 }
);
const missingFromCrawl = [...found.values()].map(slim);
log(`Itens achados pela busca que a varredura não coletou: ${missingFromCrawl.length}`);
const missingNoPrice = missingFromCrawl.filter((h) => !h.price || typeof h.price.regPrice !== 'number').length;
log(`  desses, sem price.regPrice numérico: ${missingNoPrice}`);

// Relatório compacto no log (o artefato nem sempre pode ser baixado)
const price = (h) => {
  const p = h.price || {};
  const e = h.eshopDetails || {};
  return `reg=${p.regPrice ?? '∅'} fin=${p.finalPrice ?? '∅'} esh=${e.regularPrice ?? '∅'} compra=${e.isPurchasable ?? '∅'} pre=${e.isPreorderable ?? '∅'} tipo=${e.productType ?? '∅'}`;
};
console.log('=== ITENS FORA DA VARREDURA ===');
for (const h of missingFromCrawl)
  console.log(`MISS | ${h.title} | ${h.platformCode} | ${price(h)} | cat=${h.topLevelCategory} | tl=${(h.topLevelFilters || []).join('/')} | disp=${(h.availability || []).join('/')} | lanc=${String(h.releaseDate || '').slice(0, 10)} | kind=${h.kind} | vis=${h.visibleInSearch}`);
console.log('=== JOGOS DO METACRITIC SEM PRODUTO ===');
for (const r of results) {
  if (!r || r.error) continue;
  const hs = r.hits
    .slice(0, 3)
    .map((h) => `${h.title} {${h.kind},p${h.plat},${h.crawled ? 'varrido' : 'NÃO-VARRIDO'},${h.inCatalog ? 'catálogo' : 'fora'},reg=${h.price?.regPrice ?? '∅'}}`)
    .join(' ; ');
  console.log(`MC | ${r.t} [on=${r.on}, ${r.gmc} críticas] → ${hs || '(nenhum resultado)'}`);
}
console.log('=== FACETAS ===');
if (facets && typeof facets === 'object')
  for (const [k, v] of Object.entries(facets)) console.log(`FACET | ${k} | ${Object.entries(v).slice(0, 25).map(([a, b]) => `${a}:${b}`).join(', ')}`);

fs.writeFileSync(
  'diagnostico.json',
  JSON.stringify({ at: new Date().toISOString(), counts, facets, crawled: crawled.length, unmatched: results, missingFromCrawl, notHitsSample: notHits.slice(0, 50).map(slim) })
);
log('diagnostico.json gravado');
