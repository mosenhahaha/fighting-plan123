/* ============================================
   Service Worker — Fighing 工作台 PWA
   功能：离线缓存 + Push API 推送通知
   ============================================ */

const CACHE_NAME = 'fighing-workbench-v3';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './data.js',
  './manifest.json',
  './icons/app-icon-192.png',
  './icons/app-icon-512.png',
];

// --- 安装：预缓存核心资源 ---
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS_TO_CACHE))
      .then(() => self.skipWaiting())
  );
});

// --- 激活：清理旧缓存 ---
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// --- 请求拦截：缓存优先，网络兜底 ---
self.addEventListener('fetch', (event) => {
  // 只处理 GET 请求
  if (event.request.method !== 'GET') return;

  // 跨域资源（YouTube iframe 等）不走缓存
  const url = new URL(event.request.url);
  if (url.origin !== location.origin) return;

  event.respondWith(
    caches.match(event.request)
      .then(cached => {
        if (cached) return cached;
        return fetch(event.request)
          .then(response => {
            // 缓存新资源
            if (response.ok && response.type === 'basic') {
              const clone = response.clone();
              caches.open(CACHE_NAME).then(cache => cache.put(event.request, clone));
            }
            return response;
          })
          .catch(() => {
            // 离线兜底
            if (event.request.destination === 'document') {
              return caches.match('./index.html');
            }
          });
      })
  );
});

// --- Push 推送：App 关闭也能收到通知 ---
self.addEventListener('push', (event) => {
  let data = { title: 'Fighing 工作台', body: '你有新的提醒' };

  try {
    if (event.data) data = event.data.json();
  } catch (e) {
    if (event.data) data.body = event.data.text();
  }

  const options = {
    body: data.body,
    icon: 'icons/app-icon-192.png',
    badge: 'icons/app-icon-192.png',
    vibrate: [200, 100, 200],
    tag: data.tag || 'fighing-notification',
    requireInteraction: data.requireInteraction || false,
    data: { url: data.url || './index.html' }
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// --- 通知点击 ---
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || './index.html';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true })
      .then(clientList => {
        // 如果已有打开的窗口，聚焦它
        for (const client of clientList) {
          if (client.url.includes(targetUrl) && 'focus' in client) {
            return client.focus();
          }
        }
        // 否则打开新窗口
        if (clients.openWindow) {
          return clients.openWindow(targetUrl);
        }
      })
  );
});

// --- 定时推送：行程提醒 ---
// 当 Service Worker 激活后，每 30 秒检查是否有行程需要提醒
// （配合 main thread 的 checkScheduleNotifications 双重保障）
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SCHEDULE_CHECK') {
    const schedules = event.data.schedules || [];
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const currentTime = `${hh}:${mm}`;
    const today = now.toDateString();

    schedules.forEach(s => {
      if (s.time === currentTime && Notification.permission === 'granted') {
        const notifyKey = `sw_notified_${s.id}_${today}`;
        // 通过 postMessage 请求 main thread 检查 localStorage
        // 这里直接发通知（SW 无法直接访问 localStorage）
        self.registration.showNotification(`⏰ ${s.title}`, {
          body: `${s.time} · ${s.type === 'fixed' ? '每日固定' : '自定义提醒'}\n${s.desc || '到了执行时间'}`,
          icon: 'icons/app-icon-192.png',
          badge: 'icons/app-icon-192.png',
          tag: `sw_schedule_${s.id}_${today}`,
          requireInteraction: true,
          vibrate: [200, 100, 200],
          data: { url: './index.html?module=schedule' }
        });
      }
    });
  }
});

// --- Periodic Sync（实验性：后台定时同步）---
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'schedule-check') {
    event.waitUntil(checkScheduleFromSW());
  }
});

async function checkScheduleFromSW() {
  // SW 无法直接访问 localStorage，需要通过 postMessage 请求 main thread
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  clients.forEach(client => {
    client.postMessage({ type: 'SW_SCHEDULE_CHECK' });
  });
}
