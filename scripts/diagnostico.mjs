#!/usr/bin/env node
// Diagnóstico da varredura da eShop Brasil: compara a varredura atual (por faixas de preço) com uma
// varredura por ranking de popularidade e mostra o que fica de fora e por quê.
import fs from 'node:fs';
import { log } from './lib/util.mjs';
import * as eshop from './lib/eshop.mjs';

const A = (params) => eshop.algolia(eshop.INDEX, { attributesToHighlight: [], attributesToSnippet: [], ...params });
const count = async (params) => {
  try {
    return (await A({ hitsPerPage: 0, ...params })).nbHits;
  } catch (e) {
    return 'erro: ' + e.message.slice(0, 100);
  }
};

const counts = {
  total: await count({}),
  totalSemDistinct: await count({ distinct: false }),
  comPopularityRank: await count({ numericFilters: ['popularityRank>=0'] }),
  comPopularityRankSemDistinct: await count({ numericFilters: ['popularityRank>=0'], distinct: false }),
  comTrendingRank: await count({ numericFilters: ['trendingRank>=0'] }),
  comRegPrice: await count({ numericFilters: ['price.regPrice>=0'] }),
  naoCompraveis: await count({ filters: 'eshopDetails.isPurchasable:false' }),
  naoCompraveisNum: await count({ numericFilters: ['eshopDetails.isPurchasable=0'] }),
};
for (const t of ['Individual', 'ROM Bundle', 'Pacote']) counts[`dlcType:${t}`] = await count({ filters: `dlcType:"${t}"` });
for (const t of ['Já disponivel', 'Novos lançamentos', 'Em breve', 'Reserve']) counts[`availability:${t}`] = await count({ filters: `availability:"${t}"` });
log('Contagens:', JSON.stringify(counts));

// Varredura atual (faixas de preço)
const crawled = await eshop.crawlCatalog();
const crawledIds = new Set(crawled.map((h) => h.objectID));

// Varredura por popularityRank (cada item tem um ranking único)
const byRank = new Map();
let maxRank = 0;
try {
  maxRank = (await A({ hitsPerPage: 1, numericFilters: ['popularityRank>=0'], distinct: false, attributesToRetrieve: ['popularityRank'] })).hits?.[0]?.popularityRank || 0;
} catch {}
const top = (await A({ hitsPerPage: 1, query: '', distinct: false, numericFilters: ['popularityRank>=0'], attributesToRetrieve: ['popularityRank'] })).hits || [];
log('maxRank (1ª consulta):', maxRank, JSON.stringify(top));
// descobre o maior ranking por busca binária de contagem
let hi = 1;
while (typeof (await count({ numericFilters: [`popularityRank>=${hi}`], distinct: false })) === 'number' && (await count({ numericFilters: [`popularityRank>=${hi}`], distinct: false })) > 0) hi *= 2;
const STEP = 900;
let rankQueries = 0;
for (let lo = 0; lo < hi; lo += STEP) {
  const nf = [`popularityRank>=${lo}`, `popularityRank<${lo + STEP}`];
  const r = await A({ hitsPerPage: 1000, numericFilters: nf, distinct: false });
  rankQueries++;
  for (const h of r.hits || []) byRank.set(h.objectID, h);
  if (r.nbHits > (r.hits || []).length) log(`faixa ${lo}: ${r.nbHits} itens, ${r.hits.length} retornados`);
}
log(`Varredura por ranking: ${byRank.size} itens (${rankQueries} consultas, até ${hi})`);

const missing = [...byRank.values()].filter((h) => !crawledIds.has(h.objectID));
log(`Fora da varredura por preço: ${missing.length}`);
const group = (arr, f) => arr.reduce((a, h) => ((a[f(h)] = (a[f(h)] || 0) + 1), a), {});
log('  por disponibilidade:', JSON.stringify(group(missing, (h) => (h.availability || []).join('/') || '∅')));
log('  por dlcType:', JSON.stringify(group(missing, (h) => h.dlcType || '∅')));
log('  por compra:', JSON.stringify(group(missing, (h) => String(h.eshopDetails?.isPurchasable))));
log('  por plataforma:', JSON.stringify(group(missing, (h) => h.platformCode || '∅')));
log('  por tipo eshop:', JSON.stringify(group(missing, (h) => h.eshopDetails?.productType || '∅')));
const line = (h) =>
  `${h.title} | ${h.platformCode} | reg=${h.price?.regPrice ?? '∅'} esh=${h.eshopDetails?.regularPrice ?? '∅'} compra=${h.eshopDetails?.isPurchasable} tipo=${h.eshopDetails?.productType} | dlc=${h.dlcType ?? '∅'} | tl=${(h.topLevelFilters || []).join('/')} | disp=${(h.availability || []).join('/')} | lanc=${String(h.releaseDate || '').slice(0, 10)} | url=${h.urlKey} | kind=${eshop.classify(h)}`;
console.log('=== AMOSTRA FORA DA VARREDURA ===');
for (const h of missing.slice(0, 120)) console.log('MISS2 | ' + line(h));
console.log('=== BIG WALK ===');
for (const h of byRank.values()) if (/big[- ]?walk/i.test(`${h.title} ${h.urlKey}`)) console.log('BIGWALK | ' + line(h) + ' | crawled=' + crawledIds.has(h.objectID));
console.log('=== AMOSTRAS POR dlcType ===');
for (const t of ['ROM Bundle', 'Pacote']) {
  const xs = [...byRank.values()].filter((h) => h.dlcType === t);
  for (const h of xs.slice(0, 25)) console.log(`DLCTYPE ${t} | ` + line(h));
}
const all = [...byRank.values()];
fs.writeFileSync('diagnostico.json', JSON.stringify({ counts, missing: missing.length }));
log('ok');
