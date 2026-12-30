// Service worker do Firebase Cloud Messaging (push de pedidos de exclusao).
// Fica na mesma pasta do app no GitHub Pages (/escala-decathlon/), que e o
// escopo maximo permitido para ele. A config abaixo e a publica do app web.
importScripts('https://www.gstatic.com/firebasejs/10.8.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.1/firebase-messaging-compat.js');

firebase.initializeApp({
  "apiKey": "AIzaSyCyMUs5rD_nmf-nPR6hzMg_KcrZKZIU4A0",
  "authDomain": "escala-decathlon.firebaseapp.com",
  "projectId": "escala-decathlon",
  "storageBucket": "escala-decathlon.firebasestorage.app",
  "messagingSenderId": "567267164809",
  "appId": "1:567267164809:web:3ba68c7262509b067cfc58",
  "measurementId": "G-5F2WR15WZ1"
});

const messaging = firebase.messaging();

// Mensagens sao enviadas so com "data" (sem "notification") para nao duplicar:
// quem mostra o aviso e este handler.
messaging.onBackgroundMessage((payload) => {
  const data = (payload && payload.data) || {};
  const title = data.title || 'Pedido de exclusão';
  const options = {
    body: data.body || 'Novo pedido de exclusão de Clube ou Plus aguardando aprovação.',
    tag: data.tag || 'pedido-exclusao',
    renotify: true,
    // Icon (à direita do título): foto de quem pediu (ou o ícone da
    // escala, se a pessoa não tiver foto). Badge: ícone pequeno
    // monocromático da barra de status. O ícone à esquerda é o do app
    // que posta: página instalada como app (manifest) = ícone da escala,
    // sem instalar = ícone do Chrome. Sem imagem grande.
    badge: data.badge || 'https://gndnhhtpepjfatniboia.supabase.co/storage/v1/object/public/Escala/Perfis/badge-escala-96.png',
    icon: data.icon || 'https://gndnhhtpepjfatniboia.supabase.co/storage/v1/object/public/Escala/Perfis/icone-escala.png',
    data: { url: data.url || './index.html?pedidos=exclusao' },
  };
  return self.registration.showNotification(title, options);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let target = new URL('./index.html?pedidos=exclusao', self.registration.scope);
  try {
    const wanted = new URL(
      (event.notification.data && event.notification.data.url) || './index.html?pedidos=exclusao',
      self.registration.scope
    );
    if (wanted.origin === self.location.origin) target = wanted;
  } catch (_) {}
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.registration.scope) && 'focus' in client) {
          if ('navigate' in client) client.navigate(target.href);
          return client.focus();
        }
      }
      return clients.openWindow(target.href);
    })
  );
});

// Cache das midias do Supabase (fotos, destaques e videos de fundo):
// o Supabase responde sem cache, entao cada abertura baixava o arquivo
// de novo e estourou a transferencia do plano gratis (59 GB em 26/12/2026).
// Aqui a primeira abertura baixa e as seguintes usam a copia do aparelho.
// A chave e a URL completa (com ?v=...), entao foto/video novo, que sobe
// com ?v= novo, nao fica preso na copia antiga.
const CACHE_MIDIA = 'midia-supabase-v1';
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (_) { return; }
  if (!url.hostname.endsWith('.supabase.co') || !url.pathname.includes('/storage/v1/object/public/')) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_MIDIA);
    let resp = await cache.match(req.url);
    if (!resp) {
      const rede = await fetch(req.url);
      if (rede.ok) {
        try { await cache.put(req.url, rede.clone()); } catch (_) {}
      }
      resp = rede;
    }
    const range = req.headers.get('range');
    if (range && resp.status === 200) {
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      if (m) {
        const blob = await resp.clone().blob();
        const inicio = Number(m[1]);
        const fim = m[2] ? Math.min(Number(m[2]), blob.size - 1) : blob.size - 1;
        if (inicio <= fim) {
          return new Response(blob.slice(inicio, fim + 1), {
            status: 206,
            headers: {
              'Content-Type': resp.headers.get('Content-Type') || 'application/octet-stream',
              'Content-Range': 'bytes ' + inicio + '-' + fim + '/' + blob.size,
              'Content-Length': String(fim - inicio + 1),
              'Accept-Ranges': 'bytes',
            },
          });
        }
      }
    }
    return resp;
  })());
});

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });
