#!/usr/bin/env node
// Diagnóstico 3: itens sem preço (não compráveis, em breve, reserva), efeito do "distinct" e busca do Big Walk.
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
const line = (h) =>
  `${h.title} | ${h.platformCode} | reg=${h.price?.regPrice ?? '∅'} esh=${h.eshopDetails?.regularPrice ?? '∅'} compra=${h.eshopDetails?.isPurchasable} pre=${h.eshopDetails?.isPreorderable} tipo=${h.eshopDetails?.productType} | dlc=${h.dlcType ?? '∅'} | tl=${(h.topLevelFilters || []).join('/')} | disp=${(h.availability || []).join('/')} | lanc=${String(h.releaseDate || '').slice(0, 10)} | url=${h.urlKey} | nsuid=${h.nsuid} | kind=${eshop.classify(h)}`;

const crawled = await eshop.crawlCatalog();
const crawledIds = new Set(crawled.map((h) => h.objectID));
const extra = new Map();
const grab = async (label, params) => {
  const n = await count({ distinct: false, ...params });
  const r = await A({ hitsPerPage: 1000, distinct: false, ...params });
  let novos = 0;
  for (const h of r.hits || []) if (!crawledIds.has(h.objectID) && !extra.has(h.objectID)) (extra.set(h.objectID, h), novos++);
  log(`${label}: ${n} itens, ${(r.hits || []).length} retornados, ${novos} novos`);
};
for (const plat of ['Nintendo Switch', 'Nintendo Switch 2']) {
  await grab(`não compráveis ${plat}`, { numericFilters: ['eshopDetails.isPurchasable=0'], filters: `platform:"${plat}"` });
  for (const t of ['Individual', 'ROM Bundle', 'Pacote'])
    await grab(`não compráveis ${plat} ${t}`, { numericFilters: ['eshopDetails.isPurchasable=0'], filters: `platform:"${plat}" AND dlcType:"${t}"` });
  await grab(`não compráveis ${plat} sem DLC`, { numericFilters: ['eshopDetails.isPurchasable=0'], filters: `platform:"${plat}" AND NOT dlcType:"Individual" AND NOT dlcType:"ROM Bundle" AND NOT dlcType:"Pacote"` });
}
for (const a of ['Em breve', 'Reserve', 'Novos lançamentos']) await grab(`disponibilidade ${a}`, { filters: `availability:"${a}"` });
// distinct: varredura de preço repetida sem distinct, só para contar o que o distinct esconde
const priceNoDistinct = await count({ distinct: false, numericFilters: ['price.regPrice>=0'] });
log(`com preço: ${await count({ numericFilters: ['price.regPrice>=0'] })} (distinct) × ${priceNoDistinct} (sem distinct)`);

console.log('=== BUSCAS BIG WALK ===');
for (const params of [
  { query: 'Big Walk', hitsPerPage: 10, distinct: false },
  { query: 'bigwalk', hitsPerPage: 5, distinct: false },
  { query: 'walk', hitsPerPage: 40, distinct: false, filters: 'platform:"Nintendo Switch 2"' },
  { query: '', hitsPerPage: 20, distinct: false, filters: 'softwareDeveloper:"House House"' },
  { query: '', hitsPerPage: 20, distinct: false, filters: 'softwarePublisher:"House House"' },
  { query: '', hitsPerPage: 20, distinct: false, filters: 'softwarePublisher:"Panic"' },
  { query: '', hitsPerPage: 20, distinct: false, filters: 'softwarePublisher:"Panic Inc."' },
]) {
  try {
    const r = await A(params);
    console.log(`BUSCA ${JSON.stringify(params)} → ${r.nbHits}`);
    for (const h of r.hits || []) console.log('  ' + line(h) + ' | varrido=' + crawledIds.has(h.objectID));
  } catch (e) {
    console.log(`BUSCA ${JSON.stringify(params)} → erro ${e.message.slice(0, 100)}`);
  }
}
console.log('=== ITENS NOVOS (fora da varredura) ===');
for (const h of extra.values()) console.log('NEW | ' + line(h));
fs.writeFileSync('diagnostico.json', JSON.stringify({ extra: extra.size }));
log('ok');
