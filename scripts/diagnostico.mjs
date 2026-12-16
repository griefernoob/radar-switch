#!/usr/bin/env node
// Diagnóstico 5: existe outro índice do Brasil mais completo?
import { log } from './lib/util.mjs';
import * as eshop from './lib/eshop.mjs';
const line = (h) => `${h.title} | ${h.platformCode} | nsuid=${h.nsuid} | reg=${h.price?.regPrice ?? '∅'} | url=${h.urlKey} | cat=${h.topLevelCategory}`;
for (const index of ['store_all_products_pt_br', 'store_game_pt_br_release_des', 'store_game_pt_br_title_asc', 'store_game_es_mx', 'store_all_products_es_mx']) {
  try {
    const n = (await eshop.algolia(index, { hitsPerPage: 0, distinct: false })).nbHits;
    const r = await eshop.algolia(index, { query: 'Big Walk', hitsPerPage: 3, distinct: false, attributesToHighlight: [] });
    console.log(`IDX ${index}: ${n} itens; "Big Walk" → ${(r.hits || []).map(line).join(' ;; ')}`);
  } catch (e) {
    console.log(`IDX ${index}: erro ${e.message.slice(0, 160)}`);
  }
}
log('ok');
