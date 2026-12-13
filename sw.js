/* 연세중앙교회 남전도회 5그룹 — Service Worker
 *
 * 1) 오프라인 셸: index.html · styles.css · app.js · 아이콘을 설치 시 캐시
 *    (공지·일정은 앱이 localStorage 에 마지막 저장본을 따로 보관합니다)
 * 2) 웹푸시: Firebase Cloud Messaging(FCM) 무료 Spark 요금제
 *    - 아래 firebaseConfig 로 SDK 를 초기화하면 백그라운드 메시지가
 *      onBackgroundMessage 로 들어와 잠금화면 알림을 띄웁니다.
 *    - 서버(Apps Script)는 data-only 메시지를 보내고, 이 파일이 알림을 그립니다.
 */

const VERSION = 'g5-pwa-1.1.0-b7';
const CACHE = VERSION;
const SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/notification-icon.png',
];

/* Firebase 프로젝트 g5-notice-pwa (무료 Spark) — 공개되어도 되는 웹 앱 구성값입니다.
   서비스 계정 비공개 키는 서버(Apps Script 속성)에만 있습니다. */
const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyBX4kLXDyDlXieYIAf4S9VMnzax0iZ_nFU',
  authDomain: 'g5-notice-pwa.firebaseapp.com',
  projectId: 'g5-notice-pwa',
  storageBucket: 'g5-notice-pwa.firebasestorage.app',
  messagingSenderId: '531749777987',
  appId: '1:531749777987:web:56a88a66173409a8eedaf6',
};

let fcmReady = false;
try {
  importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');
  firebase.initializeApp(FIREBASE_CONFIG);
  const messaging = firebase.messaging();
  messaging.onBackgroundMessage((payload) => {
    const data = (payload && payload.data) || {};
    const title = data.title || (payload.notification && payload.notification.title) || '5그룹 공지';
    const body = data.body || (payload.notification && payload.notification.body) || '새 공지가 올라왔습니다.';
    const noticeId = data.noticeId || '';
    const url = data.url || ('./' + (noticeId ? '?notice=' + encodeURIComponent(noticeId) : ''));
    return self.registration.showNotification(title, {
      body,
      icon: './icons/icon-192.png',
      badge: './icons/notification-icon.png',
      tag: noticeId ? 'notice-' + noticeId : 'group5-notice',
      renotify: true,
      data: { url, noticeId },
    });
  });
  fcmReady = true;
} catch (err) {
  fcmReady = false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .catch(() => { /* 일부 파일이 없어도 설치를 막지 않음 */ })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // 구글 앱스 스크립트(API)·FCM·성경읽기 iframe 은 항상 네트워크로
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  // 화면 이동: 네트워크 우선, 실패하면 앱 셸
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'reload' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('./index.html')))
    );
    return;
  }

  // 정적 파일: 네트워크 우선(항상 최신), 오프라인이면 캐시
  event.respondWith(
    fetch(request, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(request))
  );
});

/* FCM 을 쓰지 못하는 환경(설정 오류·오프라인 설치)에서도 쓰이는 기본 푸시 처리.
   FCM 이 준비되면 SDK 가 메시지를 직접 처리하므로 아래 핸들러는 붙이지 않습니다
   (붙이면 같은 알림이 두 번 뜹니다). */
if (!fcmReady) {
  self.addEventListener('push', (event) => {
    let payload = {};
    try { payload = event.data ? event.data.json() : {}; } catch (e) { payload = {}; }

    const notification = (payload && payload.notification) || {};
    const data = (payload && payload.data) || {};
    const title = notification.title || data.title || '5그룹 공지';
    const body = notification.body || data.body || '새 공지가 올라왔습니다.';
    const noticeId = data.noticeId || '';
    const url = data.url || ('./' + (noticeId ? '?notice=' + encodeURIComponent(noticeId) : ''));

    event.waitUntil(
      self.registration.showNotification(title, {
        body,
        icon: './icons/icon-192.png',
        badge: './icons/notification-icon.png',
        tag: noticeId ? 'notice-' + noticeId : 'group5-notice',
        renotify: true,
        data: { url, noticeId },
      })
    );
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = data.url || './';
  const absolute = new URL(target, self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client && client.url.indexOf(self.registration.scope) === 0) {
          if ('navigate' in client) client.navigate(absolute).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(absolute);
      return null;
    })
  );
});
