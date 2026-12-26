// 讓「帳」沒有網路也能打開：App 本身的檔案先存在手機裡，日曆資料不經過這裡
const VERSION = "zhang-v13";
const SHELL = ["./", "index.html", "config.js", "food.js", "money.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;   // Google 的登入與日曆不快取
  // 先用網路拿最新版，失敗才用手機裡的
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(res => {   // 每次都向 GitHub 確認有沒有新版，不用瀏覽器快取
    const copy = res.clone();
    caches.open(VERSION).then(c => c.put(e.request, copy));
    return res;
  }).catch(() => caches.match(e.request).then(r => r || caches.match("index.html"))));
});

// 用餐提醒：推播伺服器送來的是空推播，依手機時間決定是午餐還是晚餐
self.addEventListener("push", e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) {}
  const h = new Date().getHours();
  const item = d.item || (h < 16 ? "午餐" : "晚餐");
  e.waitUntil(self.registration.showNotification(`🍱 ${item}花多少？`, {
    body: "點一下直接記在「帳」裡",
    icon: "icon-192.png",
    badge: "icon-192.png",
    tag: "meal",
    renotify: true,
    data: { item }
  }));
});

// 點通知：App 開著就切過去並打開記帳，沒開就打開 App
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const item = (e.notification.data && e.notification.data.item) || "";
  const url = new URL("./?add=" + encodeURIComponent(item), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const c = list.find(w => w.url.startsWith(self.registration.scope));
    if (c) { c.postMessage({ type: "add", item }); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
