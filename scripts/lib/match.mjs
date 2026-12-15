// Cruzamento de títulos da eShop BR com jogos do Metacritic.
import { yearOf } from './util.mjs';

export function norm(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[™®©℠]/g, '')
    .replace(/&/g, ' and ')
    .replace(/['’`´]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Algarismos romanos comuns em sequências (II–IX). "V" e "X" ficam de fora:
// geram confusão (ex.: "Mega Man X" ≠ "Mega Man 10").
const ROMAN = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9' };
const romanToArabic = (s) => s.replace(/\b(ii|iii|iv|vi|vii|viii|ix)\b/g, (m) => ROMAN[m]);

const PT_EDITIONS = [
  [/\bedicao nintendo switch 2\b/g, 'nintendo switch 2 edition'],
  [/\bedicao digital\b/g, 'digital edition'],
  [/\bedicao (de luxo|deluxe)\b/g, 'deluxe edition'],
  [/\bedicao digital deluxe\b/g, 'digital deluxe edition'],
  [/\bedicao definitiva\b/g, 'definitive edition'],
  [/\bedicao completa\b/g, 'complete edition'],
  [/\bedicao (do )?jogo do ano\b/g, 'game of the year edition'],
  [/\bedicao especial\b/g, 'special edition'],
  [/\bedicao (ultimate|suprema|final)\b/g, 'ultimate edition'],
  [/\bedicao (padrao|standard)\b/g, 'standard edition'],
  [/\bedicao (gold|ouro|dourada)\b/g, 'gold edition'],
  [/\bedicao (premium)\b/g, 'premium edition'],
  [/\bedicao (aniversario|de aniversario)\b/g, 'anniversary edition'],
];

const EDITION_SUFFIX =
  /\s(digital deluxe|digital|deluxe|complete|definitive|game of the year|goty|ultimate|standard|special|gold|premium|anniversary|collectors|enhanced|launch|day one|legendary)( edition)?$/;

const NS2 = /nintendo switch 2 edition|edicao nintendo switch 2/;
const UPGRADE_WORDS = /\b(pacote de (melhoria|upgrade)( do| da| de)?|upgrade pack)\b/g;

function variants(title) {
  const out = [];
  const push = (s) => {
    s = s.replace(/\s+/g, ' ').trim();
    if (s && !out.includes(s)) out.push(s);
  };
  // "Jogo – Nintendo Switch 2 Edition + Expansão": o nome da expansão muda entre a loja (em português)
  // e o Metacritic, então também vale sem o "+ ...". Só nesse caso: em pacotes ("Jogo A + Jogo B") não.
  const bases = [title];
  const cut = String(title || '').split(/\s\+\s/)[0];
  if (cut !== title && NS2.test(norm(cut))) bases.push(cut);
  for (const base of bases) {
    const n = norm(base);
    push(n);
    // Pacotes de melhoria apontam para a "Nintendo Switch 2 Edition" do jogo.
    const noUp = n.replace(UPGRADE_WORDS, ' ');
    push(noUp);
    let pt = noUp;
    for (const [re, rep] of PT_EDITIONS) pt = pt.replace(re, rep);
    push(pt);
    const noPlat = pt
      .replace(/\s(for )?nintendo switch( edition)?$/, '')
      .replace(/\s(para )?nintendo switch$/, '')
      .replace(/\sswitch edition$/, '');
    push(noPlat);
    push(noPlat.replace(EDITION_SUFFIX, ''));
    push(noPlat.replace(/^the /, ''));
  }
  for (const v of [...out]) push(romanToArabic(v));
  return out;
}

const tokens = (s) => s.split(' ').filter((w) => w && !['the', 'a', 'of', 'and', 'o', 'de', 'do', 'da'].includes(w));

function dice(a, b) {
  if (!a.length || !b.length) return 0;
  const B = new Set(b);
  let inter = 0;
  for (const t of new Set(a)) if (B.has(t)) inter++;
  return (2 * inter) / (new Set(a).size + B.size);
}

/**
 * entries: [{slug, t, r, on, weight}] — jogos do Metacritic (Switch/Switch 2).
 * Retorna uma função match(eshopItem) → slug | null
 */
export function buildMatcher(entries) {
  const byKey = new Map();
  const byTok = new Map();
  const add = (k, e) => {
    if (!k) return;
    const arr = byKey.get(k);
    if (!arr) byKey.set(k, [e]);
    else if (!arr.includes(e)) arr.push(e);
  };
  for (const e of entries) {
    const n = norm(e.t);
    e._n = n;
    e._tok = tokens(n);
    const base = norm(String(e.t).split(/\s\+\s/)[0]);
    const keys = [n, norm(e.slug.replace(/-/g, ' ')), n.replace(EDITION_SUFFIX, '')];
    if (base !== n && NS2.test(base)) keys.push(base);
    for (const k of keys) {
      add(k, e);
      add(romanToArabic(k), e);
    }
    for (const t of e._tok.slice(0, 2)) {
      if (!byTok.has(t)) byTok.set(t, []);
      byTok.get(t).push(e);
    }
  }

  const choose = (cands, item) => {
    if (cands.length === 1) return cands[0];
    const y = yearOf(item.rd);
    return [...cands].sort((a, b) => {
      const pa = a.on & item.plat ? 1 : 0;
      const pb = b.on & item.plat ? 1 : 0;
      if (pa !== pb) return pb - pa;
      if (y) {
        const da = Math.abs((yearOf(a.r) ?? 9999) - y);
        const db = Math.abs((yearOf(b.r) ?? 9999) - y);
        if (da !== db) return da - db;
      }
      return (b.weight || 0) - (a.weight || 0);
    })[0];
  };

  return function match(item) {
    const vs = variants(item.title);
    for (const k of vs) {
      const c = byKey.get(k);
      if (c?.length) return choose(c, item).slug;
    }
    // Aproximado: tokens quase idênticos e ano compatível.
    const tk = tokens(vs[vs.length - 1] || vs[0] || '');
    if (tk.length < 2) return null;
    const pool = new Set([...(byTok.get(tk[0]) || []), ...(byTok.get(tk[1]) || [])]);
    let best = null;
    let bestScore = 0;
    const y = yearOf(item.rd);
    for (const e of pool) {
      const d = dice(tk, e._tok);
      if (d < 0.88) continue;
      const shorter = tk.length <= e._tok.length ? tk : e._tok;
      const longer = new Set(tk.length <= e._tok.length ? e._tok : tk);
      const subset = shorter.every((t) => longer.has(t));
      if (!subset && d < 0.95) continue;
      // Números diferentes (ex.: "2" vs "3") quase sempre são jogos diferentes.
      const numsA = tk.filter((t) => /^\d+$|^(ii|iii|iv|v|vi)$/.test(t)).join();
      const numsB = e._tok.filter((t) => /^\d+$|^(ii|iii|iv|v|vi)$/.test(t)).join();
      if (numsA !== numsB) continue;
      const ey = yearOf(e.r);
      if (y && ey && Math.abs(y - ey) > 6) continue;
      const score = d + ((e.on & item.plat) ? 0.02 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best ? best.slug : null;
  };
}

/** Palpite do slug do Metacritic a partir do título. */
export function guessSlug(title) {
  return norm(title).replace(/\s+/g, '-');
}
