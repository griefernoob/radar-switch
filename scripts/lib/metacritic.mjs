// Notas do Metacritic via o backend JSON público usado pelo próprio site.
import { fetchJSON, num, int, log, warn, dateOnly, sample } from './util.mjs';

const BASE = process.env.METACRITIC_BASE || 'https://backend.metacritic.com';
const KEY = process.env.METACRITIC_KEY || '1MOZgmNFxvmljaQR1X9KAij9Mo4xAY3u';
const HEADERS = { referer: 'https://www.metacritic.com/', origin: 'https://www.metacritic.com' };

export const PSLUG = { 1: 'nintendo-switch', 2: 'nintendo-switch-2' };
export const PNAME = { 1: 'Nintendo Switch', 2: 'Nintendo Switch 2' };

let requests = 0;
let blocked = 0;
let failStreak = 0;

async function get(pathAndQuery, { accept404 = true } = {}) {
  if (isBlocked()) throw new Error('Metacritic indisponível nesta execução');
  requests++;
  const sep = pathAndQuery.includes('?') ? '&' : '?';
  try {
    const r = await fetchJSON(`${BASE}${pathAndQuery}${sep}apiKey=${KEY}`, { headers: HEADERS, accept404, retries: 2, backoff: 2000 });
    failStreak = 0;
    return r;
  } catch (e) {
    if (e.status === 403 || e.status === 429) blocked++;
    if (e.status !== 404) failStreak++;
    throw e;
  }
}

// Para de insistir quando o Metacritic bloqueia ou está fora do ar.
export const isBlocked = () => blocked >= 8 || failStreak >= 6;
export const stats = () => ({ metacriticRequests: requests, blocked });

/** Identifica 1 (Switch) / 2 (Switch 2) a partir do nome ou slug da plataforma. */
export function platformBit(p) {
  const s = `${p?.slug || ''} ${p?.name || p || ''}`.toLowerCase();
  if (/switch[ -]?2/.test(s)) return 2;
  if (/switch/.test(s)) return 1;
  return 0;
}

// ---------- Produto (página do jogo) ----------

export async function product(slug) {
  const r = await get(`/games/metacritic/${encodeURIComponent(slug)}/web?componentName=product&componentType=Product`);
  if (r?.data?.item) sample('mcProduct', r.data.item);
  else if (r) sample('mcProductRaw', r);
  return r?.data?.item || null;
}

/** [positivas, mistas, negativas] a partir de um resumo de notas do Metacritic. */
export function distribution(sum) {
  if (!sum) return undefined;
  const a = [int(sum.positiveCount), int(sum.neutralCount), int(sum.negativeCount)];
  return a.some((x) => x) ? a.map((x) => x ?? 0) : undefined;
}

export const DETAIL_VERSION = 2;

export async function userScore(slug, platformSlug) {
  const path = platformSlug
    ? `/reviews/metacritic/user/games/${encodeURIComponent(slug)}/platform/${platformSlug}/stats/web`
    : `/reviews/metacritic/user/games/${encodeURIComponent(slug)}/stats/web`;
  const r = await get(`${path}?componentName=user-score-summary&componentType=ScoreSummary`);
  sample(platformSlug ? 'mcUserPlatform' : 'mcUser', r?.data?.item ?? r);
  const it = r?.data?.item;
  if (!it) return null;
  const score = num(it.score);
  const c = int(it.reviewCount) ?? 0;
  // Sem nenhuma nota de usuário o Metacritic devolve 0: isso é "sem nota", não nota zero.
  return { s: score === null || !c ? null : Math.round(score * 10) / 10, c, d: c ? distribution(it) : undefined };
}

function pickImage(images) {
  if (!Array.isArray(images) || !images.length) return '';
  const pref = images.find((i) => /card/i.test(`${i.typeName || ''} ${i.bucketType || ''}`)) || images[0];
  const p = pref.bucketPath || pref.path || '';
  return p ? (p.startsWith('/') ? p : '/' + p) : '';
}

/**
 * Busca tudo que importa de um jogo: nota principal (plataforma líder),
 * nota de cada plataforma e notas de usuários (geral + Switch/Switch 2).
 */
export async function gameDetail(slug) {
  const it = await product(slug);
  if (!it) return null;
  const platforms = (it.platforms || []).map((p) => ({
    bit: platformBit(p),
    name: p.name || '',
    slug: p.slug || '',
    s: int(p.criticScoreSummary?.score),
    c: int(p.criticScoreSummary?.reviewCount) ?? 0,
    md: distribution(p.criticScoreSummary),
    lead: !!p.isLeadPlatform,
    rd: dateOnly(p.releaseDate),
  }));
  let lead = platforms.find((p) => p.lead);
  if (!lead && it.platform) lead = platforms.find((p) => p.name === it.platform) || { name: String(it.platform), bit: platformBit(it.platform) };
  const leadName = lead?.name || (typeof it.platform === 'string' ? it.platform : '');

  const global = await userScore(slug).catch(() => null);
  const d = {
    dv: DETAIL_VERSION,
    t: it.title || slug,
    l: leadName,
    gm: int(it.criticScoreSummary?.score),
    gmc: int(it.criticScoreSummary?.reviewCount) ?? 0,
    gmd: distribution(it.criticScoreSummary),
    gu: global?.s ?? null,
    guc: global?.c ?? 0,
    gud: global?.d,
    pl: platforms.filter((p) => p.name).map((p) => [p.name, p.s, p.c]),
    r: dateOnly(it.releaseDate),
    i: pickImage(it.images),
    g: (it.genres || []).map((g) => g.name).filter(Boolean).slice(0, 2),
    on: 0,
  };
  for (const bit of [1, 2]) {
    const p = platforms.find((x) => x.bit === bit);
    if (!p) continue;
    d.on |= bit;
    d[`s${bit}m`] = p.s;
    d[`s${bit}mc`] = p.c;
    if (p.md) d[`s${bit}md`] = p.md;
    if (p.rd) d[`s${bit}r`] = p.rd;
    const isLead = (lead && lead.bit === bit && (lead.name === p.name || lead.lead)) || platforms.length === 1;
    if (isLead) {
      d[`s${bit}u`] = d.gu;
      d[`s${bit}uc`] = d.guc;
      if (d.gud) d[`s${bit}ud`] = d.gud;
    } else {
      const u = await userScore(slug, p.slug || PSLUG[bit]).catch(() => null);
      d[`s${bit}u`] = u?.s ?? null;
      d[`s${bit}uc`] = u?.c ?? 0;
      if (u?.d) d[`s${bit}ud`] = u.d;
    }
  }
  return d;
}

// ---------- Listas (finder) ----------

export async function finderPage({ platformIds, sortBy, offset, limit = 50 }) {
  const qs = new URLSearchParams({
    sortBy,
    productType: 'games',
    page: '1',
    releaseYearMin: '1958',
    releaseYearMax: String(new Date().getUTCFullYear() + 2),
    offset: String(offset),
    limit: String(limit),
  });
  if (platformIds?.length) qs.set('gamePlatformIds', platformIds.join(','));
  const r = await get(`/finder/metacritic/web?${qs}`, { accept404: false });
  const d = r?.data || {};
  sample('mcFinderKeys', Object.keys(d));
  sample('mcFinderItem', d.items?.[0] ?? r);
  return { total: d.totalResults ?? d.total ?? null, items: Array.isArray(d.items) ? d.items : [] };
}

function finderUser(item) {
  const u = item.userScore ?? item.userScoreSummary;
  if (u === null || u === undefined) return undefined; // campo ausente
  if (typeof u === 'object') return { s: num(u.score), c: int(u.reviewCount) };
  return { s: num(u), c: null };
}

/**
 * Lista todos os jogos de uma plataforma ordenados por nota.
 * Para quando as notas acabam (itens sem nota) ou atinge maxPages.
 */
export async function finderAll({ platformId, sortBy, maxPages = 400, limit = 50, onItem }) {
  let offset = 0;
  let pages = 0;
  let total = null;
  let seenScored = false;
  let emptyStreak = 0;
  while (pages < maxPages) {
    const { total: t, items } = await finderPage({ platformIds: [platformId], sortBy, offset, limit });
    pages++;
    if (t !== null) total = t;
    if (!items.length) break;
    let scored = 0;
    for (const it of items) {
      const cs = it.criticScoreSummary || {};
      const crit = int(cs.score ?? it.metaScore ?? it.metascore);
      const usr = finderUser(it);
      const has = sortBy.includes('userScore') ? usr === undefined || (usr && usr.s !== null) : crit !== null;
      if (has) scored++;
      onItem({
        slug: it.slug,
        t: it.title,
        fm: crit,
        fmc: int(cs.reviewCount ?? it.reviewCount),
        fu: usr?.s ?? null,
        fuc: usr?.c ?? null,
        r: dateOnly(it.releaseDate) || (it.premiereYear ? `${it.premiereYear}` : ''),
        i: pickImage(it.images || (it.image ? [it.image] : [])),
      });
    }
    if (scored) seenScored = true;
    emptyStreak = scored ? 0 : emptyStreak + 1;
    if (seenScored && emptyStreak >= 1) break; // acabaram os jogos com nota
    if (!seenScored && pages >= 6) break; // ordenação inesperada; evita varrer tudo
    offset += items.length;
    if (total !== null && offset >= total) break;
  }
  return { pages, total };
}

/** Descobre os IDs numéricos das plataformas Switch / Switch 2 usados no finder. */
export async function discoverPlatformIds(prev = {}) {
  const ids = { 1: Number(process.env.MC_SWITCH_ID) || prev[1] || null, 2: Number(process.env.MC_SWITCH2_ID) || prev[2] || null };
  const probes = {
    2: ['mario-kart-world', 'donkey-kong-bananza', 'kirby-air-riders'],
    1: ['super-mario-odyssey', 'the-legend-of-zelda-breath-of-the-wild', 'animal-crossing-new-horizons'],
  };
  for (const bit of [2, 1]) {
    if (ids[bit]) continue;
    for (const slug of probes[bit]) {
      try {
        const it = await product(slug);
        const p = (it?.platforms || []).find((x) => platformBit(x) === bit);
        if (p?.id) {
          ids[bit] = Number(p.id) || p.id;
          break;
        }
      } catch (e) {
        warn(`descoberta de plataforma (${slug}): ${e.message}`);
      }
    }
  }
  if (!ids[1]) ids[1] = 268409; // ID conhecido do Nintendo Switch
  log(`Metacritic: IDs de plataforma → Switch=${ids[1]} Switch 2=${ids[2] ?? '?'}`);
  return ids;
}
