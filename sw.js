/* 연세중앙교회 남전도회 5그룹 — Service Worker
 *
 * 1) 오프라인 셸: index.html · styles.css · app.js · 아이콘을 설치 시 캐시
 *    (공지·일정은 앱이 localStorage 에 마지막 저장본을 따로 보관합니다)
 * 2) 푸시: push / notificationclick 핸들러가 이미 들어 있어,
 *    아래 PUSH_CONFIG 에 Firebase 프로젝트 값을 채우면 잠금화면 알림까지 동작합니다.
 *
 * ── 웹푸시(Firebase FCM) 연결 시 필요한 것 ──────────────────────────
 *  1. Firebase 프로젝트(무료 Spark) → 웹 앱 등록 → 구성 객체(firebaseConfig)
 *  2. 프로젝트 설정 → 클라우드 메시징 → 웹 푸시 인증서(VAPID 키)
 *  3. 아래 PUSH_CONFIG.firebaseConfig / VAPID_KEY 를 실제 값으로 바꾸고
 *     index.html 에서 firebase-messaging-sw 대신 이 파일을 등록
 *  4. 백엔드(Code.gs)에 웹푸시 토큰 등록·FCM 발송 엔드포인트 추가
 *     (현재 registerToken 은 Expo 토큰 형식만 받습니다 — README 참고)
 * ─────────────────────────────────────────────────────────────────── */

const VERSION = 'g5-pwa-1.0.0-b4';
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

const PUSH_CONFIG = {
  // 예: firebaseConfig: { apiKey: '...', projectId: '...', messagingSenderId: '...', appId: '...' },
  firebaseConfig: null,
  // 예: VAPID_KEY: 'B...'
  VAPID_KEY: null,
};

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
  // 구글 앱스 스크립트(API)와 성경읽기 iframe 은 항상 네트워크로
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

/* 로컬에서 띄우거나, Firebase 미설정 상태에서도 쓰이는 기본 푸시 처리.
   FCM 을 연결하면 SDK 가 이 이벤트로 메시지를 전달합니다. */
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

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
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

/* FCM SDK 를 붙일 때 아래 주석을 풀고 firebaseConfig 를 채웁니다.
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');
if (PUSH_CONFIG.firebaseConfig) {
  firebase.initializeApp(PUSH_CONFIG.firebaseConfig);
  firebase.messaging();
}
*/
