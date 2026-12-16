/* Código compartilhado entre o app e o service worker (script clássico → self.RS). */
(function (g) {
  'use strict';
  const RS = (g.RS = g.RS || {});

  RS.DEFAULT_SETTINGS = {
    notifications: true, // notificações do sistema (lista de desejos e promoções)
    wishAlerts: true,
    dealsAlerts: true,
    minDiscount: 50,
    minMeta: 85,
    minUser: 8.5,
  };

  // ------------------------------------------------------------ IndexedDB (chave → valor)
  let dbp = null;
  function db() {
    if (!dbp) {
      dbp = new Promise((resolve, reject) => {
        const req = indexedDB.open('radar-switch', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('kv');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbp;
  }
  RS.kv = {
    async get(key) {
      const d = await db();
      return new Promise((resolve, reject) => {
        const r = d.transaction('kv').objectStore('kv').get(key);
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      });
    },
    async set(key, value) {
      const d = await db();
      return new Promise((resolve, reject) => {
        const tx = d.transaction('kv', 'readwrite');
        tx.objectStore('kv').put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };

  // ------------------------------------------------------------ Formatação
  const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  RS.money = (v) => (v === null || v === undefined ? '—' : v === 0 ? 'Grátis' : brl.format(v));
  RS.count = (n) => {
    if (n === null || n === undefined) return '0';
    if (n >= 1e4) return (n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 0 }) + ' mil';
    if (n >= 1e3) return (n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
    return n.toLocaleString('pt-BR');
  };
  RS.user = (v) => (v === null || v === undefined ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  RS.norm = (s) =>
    String(s || '')
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();

  // ------------------------------------------------------------ Preços
  // Entrada: [normal, menor preço visto, data do menor, (promo, fim, início)]
  RS.priceInfo = (e, now = Date.now()) => {
    if (!e || e[0] === null || e[0] === undefined) return null;
    const [reg, low, lowD, sale, end, start] = e;
    const onSale = e.length > 3 && sale !== null && sale < reg && !(end && Date.parse(end) < now);
    const final = onSale ? sale : reg;
    return {
      reg,
      final,
      sale: onSale ? sale : null,
      end: onSale ? end || '' : '',
      start: onSale ? start || '' : '',
      pct: onSale && reg > 0 ? Math.round((1 - sale / reg) * 100) : 0,
      low: low ?? final,
      lowD: lowD || '',
      isLowest: low !== undefined && final <= low + 0.001 && low < reg,
    };
  };

  // ------------------------------------------------------------ Notas
  /** Notas da versão (bit 1 = Switch, 2 = Switch 2) com plano B na outra versão. */
  RS.versionScores = (m, bit) => {
    if (!m) return null;
    let b = bit;
    const has = (x) => m[`s${x}m`] !== undefined || m[`s${x}u`] !== undefined;
    if (!has(b)) b = has(2) ? 2 : has(1) ? 1 : 0;
    // Nota com zero avaliações (o Metacritic às vezes manda 0) conta como "sem nota".
    const sc = (val, n) => (val === null || val === undefined || n === 0 ? null : val);
    const v = b
      ? {
          bit: b,
          meta: sc(m[`s${b}m`], m[`s${b}mc`]),
          metaN: m[`s${b}mc`] ?? 0,
          metaD: m[`s${b}md`] || null,
          user: sc(m[`s${b}u`], m[`s${b}uc`]),
          userN: m[`s${b}uc`] ?? 0,
          userD: m[`s${b}ud`] || null,
        }
      : { bit: 0, meta: null, metaN: 0, metaD: null, user: null, userN: 0, userD: null };
    v.approx = !!m.x;
    v.gMeta = sc(m.gm, m.gmc);
    v.gMetaN = m.gmc ?? 0;
    v.gMetaD = m.gmd || null;
    v.gUser = sc(m.gu, m.guc);
    v.gUserN = m.guc ?? 0;
    v.gUserD = m.gud || null;
    v.lead = m.l || '';
    return v;
  };

  /**
   * Selo de consistência: margem de erro de 95% da média, estimada pelo número de avaliações
   * e pela dispersão (positivas / mistas / negativas) quando o Metacritic informa.
   */
  RS.consistency = (kind, n, dist) => {
    if (!n) return null;
    const meta = kind === 'meta';
    let sd = meta ? 10 : 2.6;
    if (dist && dist[0] + dist[1] + dist[2] > 0) {
      const t = dist[0] + dist[1] + dist[2];
      const centers = meta ? [85, 62, 38] : [9, 6, 2.5];
      const within = meta ? 7 : 1.2;
      const mu = (dist[0] * centers[0] + dist[1] * centers[1] + dist[2] * centers[2]) / t;
      const between = (dist[0] * (centers[0] - mu) ** 2 + dist[1] * (centers[1] - mu) ** 2 + dist[2] * (centers[2] - mu) ** 2) / t;
      sd = Math.sqrt(between + within * within);
    }
    const margin = (1.96 * sd) / Math.sqrt(n);
    const [hi, mid] = meta ? [3, 6] : [0.3, 0.6];
    const level = margin <= hi ? 'alta' : margin <= mid ? 'media' : 'baixa';
    const txt = { alta: 'Consistência alta', media: 'Consistência média', baixa: 'Consistência baixa' }[level];
    const m = meta ? Math.max(1, Math.round(margin)) : Math.max(0.1, Math.round(margin * 10) / 10);
    return { level, margin, label: `${txt} (±${m.toLocaleString('pt-BR')})` };
  };

  const SHORT = { 'Nintendo Switch 2': 'Switch 2', 'Nintendo Switch': 'Switch', 'PlayStation 5': 'PS5', 'PlayStation 4': 'PS4', 'Xbox Series X': 'Xbox Series', 'Xbox One': 'Xbox One' };
  RS.shortPlat = (name) => SHORT[name] || name || '';

  RS.bayes = (score, n, mean, m) => (n * score + m * mean) / (n + m);

  // ------------------------------------------------------------ Imagens e links
  RS.eshopImg = (game, w = 200, h = 200) => {
    let id = game && game.i;
    if (!id) return '';
    if (id[0] === '~') {
      // "~s:switch/hash" → store/software/switch/<nsuid>/hash ("~n:" = ncom; sem prefixo = formato antigo ncom)
      let root = 'ncom';
      let rest = id.slice(1);
      if (rest[1] === ':') {
        root = rest[0] === 's' ? 'store' : 'ncom';
        rest = rest.slice(2);
      }
      const cut = rest.indexOf('/');
      id = `${root}/software/${rest.slice(0, cut)}/${game.n}/${rest.slice(cut + 1)}`;
    }
    if (/^https?:/.test(id)) return id;
    return `https://assets.nintendo.com/image/upload/c_fill,w_${w},h_${h},q_auto,f_auto/${id}`;
  };
  RS.mcImg = (m) => (m && m.i ? (/^https?:/.test(m.i) ? m.i : `https://www.metacritic.com/a/img/catalog${m.i}`) : '');
  RS.eshopUrl = (game) => {
    if (!game || !game.u) return '';
    if (/^https?:/.test(game.u)) return game.u;
    if (game.u[0] === '/') return 'https://www.nintendo.com' + game.u;
    return `https://www.nintendo.com/pt-br/store/products/${game.u}/`;
  };
  RS.mcUrl = (slug, bit) =>
    `https://www.metacritic.com/game/${slug}/${bit ? `critic-reviews/?platform=${bit === 2 ? 'nintendo-switch-2' : 'nintendo-switch'}` : ''}`;

  // ------------------------------------------------------------ Alertas
  /**
   * Compara a lista de desejos com os preços atuais e acha promoções novas
   * que passam dos critérios. `notified` guarda o último preço visto de cada item.
   */
  RS.computeAlerts = ({ wishlist, catalog, prices, settings, notified, lastDealsCheck, owned, now = Date.now() }) => {
    const s = Object.assign({}, RS.DEFAULT_SETTINGS, settings || {});
    const ownN = new Set();
    const ownS = new Set();
    for (const o of Object.values(owned || {})) {
      if (o.n) ownN.add(o.n);
      if (o.s) ownS.add(o.s);
    }
    const games = (catalog && catalog.games) || [];
    const mc = (catalog && catalog.mc) || {};
    const byN = new Map();
    const bySlug = new Map();
    for (const gm of games) {
      byN.set(gm.n, gm);
      if (gm.s) {
        if (!bySlug.has(gm.s)) bySlug.set(gm.s, []);
        bySlug.get(gm.s).push(gm);
      }
    }
    const seen = Object.assign({}, notified || {});
    const wish = [];
    for (const w of Object.values(wishlist || {})) {
      const cands = w.n && byN.has(w.n) ? [byN.get(w.n)] : bySlug.get(w.s) || [];
      let best = null;
      for (const gm of cands) {
        const p = RS.priceInfo(prices[gm.n], now);
        if (p && (!best || p.final < best.p.final)) best = { gm, p };
      }
      if (!best) continue;
      const key = best.gm.n;
      const last = seen[key];
      const p = best.p;
      let reason = null;
      const cheaper = last === undefined || p.final < last - 0.001;
      if (p.sale !== null && cheaper) reason = 'sale';
      else if (last !== undefined && p.final < last - 0.001) reason = 'drop';
      if (w.target && p.final <= w.target && (last === undefined || last > w.target || p.final < last - 0.001)) reason = 'target';
      seen[key] = p.final;
      if (reason && s.wishAlerts) wish.push({ n: key, t: best.gm.t, final: p.final, reg: p.reg, pct: p.pct, end: p.end, reason, img: RS.eshopImg(best.gm, 600, 338) });
    }
    const deals = [];
    if (s.dealsAlerts) {
      const since = lastDealsCheck || now - 12 * 3600e3;
      for (const gm of games) {
        const e = prices[gm.n];
        if (!e || e.length <= 3) continue;
        if (ownN.has(gm.n) || (gm.s && ownS.has(gm.s))) continue;
        const start = Date.parse(e[5] || '') || 0;
        if (start <= since) continue;
        const p = RS.priceInfo(e, now);
        if (!p || p.sale === null || p.pct < s.minDiscount) continue;
        const v = RS.versionScores(mc[gm.s], gm.p & 2 ? 2 : 1);
        const meta = v ? v.meta ?? v.gMeta : null;
        const user = v ? v.user ?? v.gUser : null;
        if (!((meta !== null && meta >= s.minMeta) || (user !== null && user >= s.minUser))) continue;
        deals.push({ n: gm.n, t: gm.t, final: p.final, pct: p.pct, meta, user });
      }
      deals.sort((a, b) => (b.meta ?? 0) - (a.meta ?? 0) || b.pct - a.pct);
    }
    return { wish, deals, notified: seen };
  };

  RS.notificationsFor = ({ wish, deals }) => {
    const out = [];
    if (wish.length) {
      const one = wish.length === 1;
      out.push({
        title: one ? `❤️ ${wish[0].t}` : `❤️ ${wish.length} jogos da sua lista baixaram de preço`,
        body: one
          ? `${wish[0].reason === 'target' ? 'Chegou no seu preço-alvo: ' : 'Em promoção: '}${RS.money(wish[0].final)}${wish[0].pct ? ` (−${wish[0].pct}%)` : ''}`
          : wish
              .slice(0, 5)
              .map((w) => `${w.t}: ${RS.money(w.final)}${w.pct ? ` (−${w.pct}%)` : ''}`)
              .join('\n'),
        tag: 'radar-desejos',
        image: one ? wish[0].img : undefined,
        url: '#desejos',
      });
    }
    if (deals.length) {
      out.push({
        title: `🔥 ${deals.length === 1 ? 'Nova promoção' : `${deals.length} promoções novas`} com nota alta`,
        body: deals
          .slice(0, 4)
          .map((d) => `${d.t} −${d.pct}% · ${RS.money(d.final)}${d.meta !== null ? ` · MC ${d.meta}` : ''}`)
          .join('\n'),
        tag: 'radar-promocoes',
        url: '#promocoes',
      });
    }
    return out;
  };

  // ------------------------------------------------------------ Dados (usado no service worker)
  RS.dataUrl = (base, name, v) => new URL(`data/${name}.json${v ? `?v=${v}` : ''}`, base).href;

  RS.fetchVersioned = async (base, name, v) => {
    const url = RS.dataUrl(base, name, v);
    const cache = await caches.open('radar-data');
    let res = await cache.match(url);
    if (!res) {
      res = await fetch(url);
      if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
      await cache.put(url, res.clone());
      const keys = await cache.keys();
      await Promise.all(keys.filter((k) => k.url.includes(`/data/${name}.json`) && k.url !== url).map((k) => cache.delete(k)));
    }
    return res.json();
  };

  /** Verifica preços e mostra notificações do sistema (push, sincronização periódica). */
  RS.checkAndNotify = async ({ base, reg, hint } = {}) => {
    const [settings, wishlist, notified, lastDealsCheck, owned] = await Promise.all([
      RS.kv.get('settings'),
      RS.kv.get('wishlist'),
      RS.kv.get('notified'),
      RS.kv.get('lastDealsCheck'),
      RS.kv.get('owned'),
    ]);
    const s = Object.assign({}, RS.DEFAULT_SETTINGS, settings || {});
    const meta = await fetch(RS.dataUrl(base, 'meta'), { cache: 'no-store' }).then((r) => r.json());
    if (!meta || !meta.pv) return { shown: 0 };
    const [prices, catalog] = await Promise.all([
      RS.fetchVersioned(base, 'prices', (hint && hint.pv) || meta.pv),
      RS.fetchVersioned(base, 'catalog', meta.cv),
    ]);
    const now = Date.now();
    const res = RS.computeAlerts({ wishlist, catalog, prices: prices.p, settings: s, notified, lastDealsCheck, owned, now });
    await RS.kv.set('notified', res.notified);
    await RS.kv.set('lastDealsCheck', now);
    await RS.kv.set('meta', meta);
    if (!s.notifications) return { shown: 0 };
    const list = RS.notificationsFor(res);
    for (const n of list) {
      await reg.showNotification(n.title, {
        body: n.body,
        tag: n.tag,
        renotify: true,
        icon: new URL('icons/icon-192.png', base).href,
        badge: new URL('icons/badge-96.png', base).href,
        image: n.image,
        data: { url: new URL(n.url, base).href },
      });
    }
    return { shown: list.length };
  };
})(typeof self !== 'undefined' ? self : window);
