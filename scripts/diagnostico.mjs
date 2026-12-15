#!/usr/bin/env node
// Diagnóstico 4: o índice dos EUA tem os jogos que faltam no índice do Brasil? Os códigos (nsuid) são os mesmos?
// A API oficial de preços confirma a venda no Brasil?
import { log, fetchJSON } from './lib/util.mjs';
import * as eshop from './lib/eshop.mjs';

const US = 'store_game_en_us';
const A = (index, params) => eshop.algolia(index, { attributesToHighlight: [], attributesToSnippet: [], distinct: false, ...params });
const line = (h) =>
  `${h.title} | ${h.platformCode} | nsuid=${h.nsuid} | reg=${h.price?.regPrice ?? '∅'} compra=${h.eshopDetails?.isPurchasable} tipo=${h.eshopDetails?.productType} dlc=${h.dlcType ?? '∅'} | url=${h.urlKey} | lanc=${String(h.releaseDate || '').slice(0, 10)}`;

try {
  log('EUA total:', (await A(US, { hitsPerPage: 0 })).nbHits, '· com distinct:', (await eshop.algolia(US, { hitsPerPage: 0 })).nbHits);
} catch (e) {
  log('EUA índice falhou:', e.message);
}
const titles = ['Big Walk', 'Hello, Peach!', 'Indiana Jones and the Great Circle', 'LEGO Batman: Legacy of the Dark Knight', 'Hello Kitty and Friends: Happiness Parade', 'Snufkin: Melody of Moominvalley', 'Tony Hawk Pro Skater 3 + 4', 'Call of Duty Modern Warfare 4', 'Just Dance 2026 Edition', 'Outer Wilds', 'Croc Legend of the Gobbos', 'Star Wars Hunters', 'Splatoon 3 Side Order', 'Captain Toad Treasure Tracker Special Episode'];
const ids = new Set();
for (const t of titles) {
  for (const [label, index] of [['EUA', US], ['BR', eshop.INDEX]]) {
    try {
      const r = await A(index, { query: t, hitsPerPage: 4 });
      console.log(`${label} "${t}" → ${r.nbHits}`);
      for (const h of r.hits || []) {
        console.log('   ' + line(h));
        if (h.nsuid) ids.add(String(h.nsuid));
      }
    } catch (e) {
      console.log(`${label} "${t}" → erro ${e.message.slice(0, 120)}`);
    }
  }
}
// API oficial de preços no Brasil para todos os códigos vistos
const list = [...ids];
for (let i = 0; i < list.length; i += 50) {
  const g = list.slice(i, i + 50);
  try {
    const r = await fetchJSON(`https://api.ec.nintendo.com/v1/price?country=BR&lang=pt&ids=${g.join(',')}`, { retries: 2 });
    for (const p of r.prices || []) console.log(`PRECO-BR ${p.title_id} | ${p.sales_status} | ${p.regular_price?.raw_value ?? '∅'} | ${p.discount_price?.raw_value ?? ''}`);
  } catch (e) {
    console.log('preços falhou', e.message);
  }
}
log('ok');
