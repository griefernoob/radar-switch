// Cruzamento de títulos da eShop BR com jogos do Metacritic.
import { yearOf } from './util.mjs';

export function norm(s) {
  return String(s || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[™®©℠]/g, '')
    .replace(/×/g, 'x')
    .replace(/&/g, ' and ')
    .replace(/['’‘`´ʼ′＇]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Chave compacta (sem espaços): "BLADECHIMERA" = "Blade Chimera", "ACE COMBAT7" = "Ace Combat 7".
const compact = (s) => s.replace(/\s+/g, '');

// Algarismos romanos comuns em sequências (II–IX). "V" e "X" ficam de fora:
// geram confusão (ex.: "Mega Man X" ≠ "Mega Man 10").
const ROMAN = { ii: '2', iii: '3', iv: '4', vi: '6', vii: '7', viii: '8', ix: '9' };
const romanToArabic = (s) => s.replace(/\b(ii|iii|iv|vi|vii|viii|ix)\b/g, (m) => ROMAN[m]);

const PT_EDITIONS = [
  [/\bedicao nintendo switch 2\b/g, 'nintendo switch 2 edition'],
  [/\bedicao digital deluxe\b/g, 'digital deluxe edition'],
  [/\bedicao digital\b/g, 'digital edition'],
  [/\bedicao (de luxo|deluxe)\b/g, 'deluxe edition'],
  [/\bedicao definitiva\b/g, 'definitive edition'],
  [/\bedicao completa\b/g, 'complete edition'],
  [/\bedicao (do )?jogo do ano\b/g, 'game of the year edition'],
  [/\bedicao especial\b/g, 'special edition'],
  [/\bedicao (ultimate|suprema|final)\b/g, 'ultimate edition'],
  [/\bedicao (padrao|standard)\b/g, 'standard edition'],
  [/\bedicao (de )?(gold|ouro|dourada)\b/g, 'gold edition'],
  [/\bedicao (premium)\b/g, 'premium edition'],
  [/\bedicao (do )?colecionador\b/g, 'collectors edition'],
  [/\bedicao lendaria\b/g, 'legendary edition'],
  [/\bedicao cofre\b/g, 'vault edition'],
  [/\bedicao (aniversario|de aniversario)\b/g, 'anniversary edition'],
  [/\b(remasterizado|remasterizada)\b/g, 'remastered'],
];

const EDITION_SUFFIX =
  /\s(digital deluxe|digital|deluxe|complete|definitive|game of the year|goty|ultimate|standard|special|gold|premium|(\d+(st|nd|rd|th) )?anniversary|collectors|enhanced|launch|day one|legendary|vault|hd remaster(ed)?|remaster(ed)?)( edition)?$/;
const HD_SUFFIX = /\shd$/;
// Último recurso: "<jogo>: <nome da edição> Edition". A edição só é cortada quando vem depois de um separador
// (":" "-" "–" "—") ou quando é uma palavra só ("Weaver's Edition"). Assim "BioShock Infinite: Legacy Edition"
// vira "BioShock Infinite" (nunca "BioShock") e "Picross S Capcom Classics Edition" não vira "Picross S".
// Em português, "<jogo> Edição <nome>" no fim também conta.
export function editionCuts(raw) {
  const out = [];
  const t = String(raw || '');
  const n = norm(t);
  if (/ edition$/.test(n)) {
    const sep = Math.max(t.lastIndexOf(':'), t.lastIndexOf(' - '), t.lastIndexOf(' – '), t.lastIndexOf(' — '));
    if (sep > 0) {
      const head = norm(t.slice(0, sep));
      const tail = norm(t.slice(sep + 1));
      if (head && tail.split(' ').length <= 4) out.push(head);
    }
    const one = n.replace(/\s[a-z]+ edition$/, '');
    if (one !== n && one) out.push(one);
  }
  const pt = /^(.*\S)\s+edicao(\s[a-z0-9]+){1,3}$/.exec(n);
  if (pt) out.push(pt[1]);
  return [...new Set(out)];
}
const NS2_SUFFIX = /\s(nintendo switch 2 edition|switch 2 edition)$/;
// Selos de editora que às vezes antecedem o nome ("EA SPORTS Madden NFL 26", "Disney TRON: Identity").
const PREFIX = /^(ea sports|disney pixar|disney|sid meiers|tom clancys|shin megami tensei(?= persona)) /;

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
  // "(Episode 1)", "(2018)", "(Edição Digital Deluxe)" no fim do nome. Outros parênteses mudam o produto
  // ("Namco Museum (PAC-MAN VS. Free Multiplayer-only Ver.)") e ficam.
  const paren = /\s*\(([^)]*)\)\s*$/.exec(String(title || ''));
  if (paren && /^(episode|epis[oó]dio)\s*\d+$|^(19|20)\d\d$|edi(tion|[cç][aã]o)|^(jogo|game)\s*\+/i.test(paren[1].trim())) {
    const noParen = String(title).slice(0, paren.index);
    if (noParen.trim()) bases.push(noParen);
  }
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

/** Variantes de último recurso: sem "Nintendo Switch 2 Edition", sem selo de editora, sem "<nome> Edition". */
function looseVariants(vs) {
  const out = [];
  const push = (s) => {
    s = s.replace(/\s+/g, ' ').trim();
    if (s && !vs.includes(s) && !out.includes(s)) out.push(s);
  };
  for (const v of vs) {
    const a = v.replace(NS2_SUFFIX, '');
    push(a);
    push(a.replace(EDITION_SUFFIX, ''));
    push(a.replace(HD_SUFFIX, ''));
    push(a.replace(PREFIX, ''));
    push(a.replace(PREFIX, '').replace(EDITION_SUFFIX, ''));
  }
  return out;
}

/** Nome em inglês a partir do endereço da loja ("indiana-jones-and-the-great-circle-switch-2"). */
export function urlTitle(u) {
  const s = String(u || '')
    .toLowerCase()
    .replace(/^.*\/products\//, '')
    .replace(/\/$/, '')
    .replace(/-(switch-2|switch)$/, '')
    .replace(/-\d{14}$/, '');
  // "+" vira "plus" no endereço ("tony-hawks-pro-skater-3-plus-4"); no nome normalizado ele some.
  return s && !/^\d+$/.test(s) ? s.replace(/-/g, ' ').replace(/\bplus\b/g, ' ').replace(/\s+/g, ' ').trim() : '';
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
 * Retorna uma função match(eshopItem) → slug | null. O item pode ter `title`, `url` (endereço na loja,
 * em inglês mesmo quando o nome está traduzido) e `alt` (nome em inglês vindo da loja dos EUA).
 */
export function buildMatcher(entries) {
  const byKey = new Map();
  const byCompact = new Map();
  // Chaves fracas (nome antes do " - ", sem selo de editora, sem "HD", cortes de edição): só valem
  // se nenhuma chave forte bater, para "Captain Toad: Treasure Tracker" não cair no "... - Special Episode".
  const weakKey = new Map();
  const weakCompact = new Map();
  const byTok = new Map();
  const add = (k, e, weak = false) => {
    if (!k) return;
    for (const [map, key] of [
      [weak ? weakKey : byKey, k],
      [weak ? weakCompact : byCompact, compact(k)],
    ]) {
      const arr = map.get(key);
      if (!arr) map.set(key, [e]);
      else if (!arr.includes(e)) arr.push(e);
    }
  };
  for (const e of entries) {
    const n = norm(e.t);
    e._n = n;
    e._tok = tokens(n);
    const base = norm(String(e.t).split(/\s\+\s/)[0]);
    const noYear = norm(String(e.t).replace(/\s*\((19|20)\d\d\)\s*$/, ''));
    // "Trails of Cold Steel IV - The End of Saga": a loja costuma usar só o nome antes do " - " (com 4+ palavras).
    const dash = String(e.t).split(/\s[-–—]\s/);
    const head = dash.length > 1 ? norm(dash[0]) : '';
    const keys = [n, norm(e.slug.replace(/-/g, ' ')), n.replace(EDITION_SUFFIX, '')];
    if (base !== n && NS2.test(base)) keys.push(base);
    const weak = [noYear, n.replace(PREFIX, ''), n.replace(HD_SUFFIX, ''), ...editionCuts(e.t)];
    if (head && head.split(' ').length >= 4) weak.push(head);
    for (const k of keys) {
      if (!k) continue;
      add(k, e);
      add(romanToArabic(k), e);
    }
    for (const k of weak) {
      if (!k || keys.includes(k)) continue;
      add(k, e, true);
      add(romanToArabic(k), e, true);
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

  // groups: listas de variantes em ordem de confiança (nome da loja, depois nomes em inglês).
  // Todas as chaves fortes são tentadas antes de qualquer chave fraca.
  const lookup = (groups, item) => {
    for (const [keyMap, compactMap] of [
      [byKey, byCompact],
      [weakKey, weakCompact],
    ]) {
      for (const vs of groups) {
        for (const k of vs) {
          const c = keyMap.get(k);
          if (c?.length) return choose(c, item).slug;
        }
        for (const k of vs) {
          const c = compactMap.get(compact(k));
          if (c?.length) return choose(c, item).slug;
        }
      }
    }
    return null;
  };

  // Aproximado: tokens quase idênticos e ano compatível.
  const fuzzy = (v, item) => {
    const tk = tokens(v || '');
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
      const score = d + (e.on & item.plat ? 0.02 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best ? best.slug : null;
  };

  return function match(item, { exact = false } = {}) {
    const vs = variants(item.title);
    // Nomes em inglês: o da loja dos EUA (quando houver) e o do endereço da página.
    const alt = [];
    for (const t of [item.alt, urlTitle(item.url)]) if (t) for (const v of variants(t)) if (!vs.includes(v) && !alt.includes(v)) alt.push(v);
    if (exact) return lookup([vs, alt], item);
    // Cortes de edição: pelo nome (com separador) e, no endereço, só uma palavra ("...-weavers-edition").
    const cuts = [];
    for (const c of [...editionCuts(item.title), ...(item.alt ? editionCuts(item.alt) : [])]) cuts.push(c, romanToArabic(c), c.replace(EDITION_SUFFIX, ''));
    const ut = urlTitle(item.url);
    if (/ edition$/.test(ut)) cuts.push(ut.replace(/\s[a-z]+ edition$/, ''));
    return (
      lookup([vs, alt], item) ||
      fuzzy(vs[vs.length - 1] || vs[0], item) ||
      lookup([looseVariants([...vs, ...alt])], item) ||
      lookup([cuts.filter(Boolean)], item) ||
      (alt.length ? fuzzy(alt[alt.length - 1], item) : null)
    );
  };
}

/** Palpite do slug do Metacritic a partir do título. */
export function guessSlug(title) {
  return norm(title).replace(/\s+/g, '-');
}
