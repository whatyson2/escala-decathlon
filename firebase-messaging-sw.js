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

// Handler de fetch (sem cache): necessario para o Chrome tratar a pagina
// como app instalavel em versoes que ainda exigem service worker com fetch.
// Nao intercepta nada: a rede responde como sempre, sem previa offline.
self.addEventListener('fetch', () => {});

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });
