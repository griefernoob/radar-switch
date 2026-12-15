/* Service worker do Radar Switch: funciona offline, atualiza em segundo plano e mostra notificações. */
importScripts('js/shared.js');

const VERSION = '1.1.1';
const SHELL = `radar-shell-${VERSION}`;
const SHELL_FILES = [
  './',
  'index.html',
  'styles.css',
  'js/app.js',
  'js/shared.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/badge-96.png',
];
const BASE = self.registration.scope;

self.addEventListener('install', (event) => {
  // Versão nova entra em vigor na hora (o app recarrega sozinho ao abrir).
  event.waitUntil(
    caches
      .open(SHELL)
      // cache: 'reload' ignora o cache HTTP do navegador, para a versão nova nunca guardar arquivos antigos.
      .then((c) => c.addAll(SHELL_FILES.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('radar-shell-') && k !== SHELL).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
  if (event.data && event.data.type === 'CHECK_NOW') event.waitUntil(RS.checkAndNotify({ base: BASE, reg: self.registration }).catch(() => {}));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // imagens externas ficam com o cache do navegador

  // Dados: meta.json sempre da rede (com cópia offline); arquivos versionados ficam em cache.
  if (url.pathname.includes('/data/')) {
    if (url.pathname.endsWith('/meta.json')) {
      event.respondWith(
        fetch(req, { cache: 'no-store' })
          .then(async (res) => {
            if (res.ok) (await caches.open('radar-data')).put(new URL('data/meta.json', BASE).href, res.clone());
            return res;
          })
          .catch(async () => (await caches.match(new URL('data/meta.json', BASE).href)) || Response.error())
      );
      return;
    }
    // Histórico de preços (um arquivo por final de código): cache por versão, funciona offline.
    if (url.pathname.includes('/data/hist/') && url.searchParams.get('v')) {
      event.respondWith(
        (async () => {
          const cache = await caches.open('radar-hist');
          const hit = await cache.match(req.url);
          if (hit) return hit;
          try {
            const res = await fetch(req);
            if (res.ok) {
              await cache.put(req.url, res.clone());
              const file = url.pathname.split('/').pop();
              const keys = await cache.keys();
              await Promise.all(keys.filter((k) => new URL(k.url).pathname.endsWith(`/data/hist/${file}`) && k.url !== req.url).map((k) => cache.delete(k)));
            }
            return res;
          } catch (e) {
            const any = await cache.match(req.url, { ignoreSearch: true });
            if (any) return any;
            throw e;
          }
        })()
      );
      return;
    }
    const name = url.pathname.endsWith('/catalog.json') ? 'catalog' : url.pathname.endsWith('/prices.json') ? 'prices' : null;
    if (name && url.searchParams.get('v')) {
      event.respondWith(
        (async () => {
          const cache = await caches.open('radar-data');
          const hit = await cache.match(req.url);
          if (hit) return hit;
          try {
            const res = await fetch(req);
            if (res.ok) {
              await cache.put(req.url, res.clone());
              const keys = await cache.keys();
              await Promise.all(keys.filter((k) => k.url.includes(`/data/${name}.json`) && k.url !== req.url).map((k) => cache.delete(k)));
            }
            return res;
          } catch (e) {
            const any = await cache.match(new URL(`data/${name}.json`, BASE).href, { ignoreSearch: true });
            if (any) return any;
            throw e;
          }
        })()
      );
    }
    return;
  }

  // Navegação: entrega o app do cache e atualiza por trás.
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          return res;
        } catch {
          return (await caches.match(new URL('index.html', BASE).href)) || Response.error();
        }
      })()
    );
    return;
  }

  // Arquivos do app: cache primeiro.
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req))
  );
});

// ---------------------------------------------------------------- Push do servidor (GitHub Actions)
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  event.waitUntil(handlePush(data));
});

async function handlePush(data) {
  const icon = new URL('icons/icon-192.png', BASE).href;
  const badge = new URL('icons/badge-96.png', BASE).href;
  if (data.type === 'test') {
    return self.registration.showNotification('Radar Switch', {
      body: 'Notificações push funcionando! ✅ Você vai ser avisado das promoções.',
      icon,
      badge,
      tag: 'radar-teste',
      data: { url: BASE },
    });
  }
  let shown = 0;
  try {
    shown = (await RS.checkAndNotify({ base: BASE, reg: self.registration, hint: data })).shown;
  } catch {
    shown = 0;
  }
  if (shown) return;
  // O navegador exige uma notificação visível para cada push: resumo do servidor.
  const top = (data.top || []).slice(0, 3).map((t) => `${t[1]} −${t[3]}% · ${RS.money(t[2])}`);
  return self.registration.showNotification(data.n ? `🏷️ ${data.n} mudanças de preço na eShop` : 'Radar Switch', {
    body: top.length ? top.join('\n') : 'Preços atualizados. Toque para ver as promoções.',
    icon,
    badge,
    tag: 'radar-resumo',
    silent: true,
    data: { url: new URL('#promocoes', BASE).href },
  });
}

// ---------------------------------------------------------------- Verificação periódica (Android, app instalado)
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'radar-check') {
    event.waitUntil(RS.checkAndNotify({ base: BASE, reg: self.registration }).catch(() => {}));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || BASE;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const c of all) {
        if (c.url.startsWith(BASE)) {
          await c.focus();
          c.postMessage({ type: 'NAVIGATE', url: target });
          return;
        }
      }
      await self.clients.openWindow(target);
    })()
  );
});
