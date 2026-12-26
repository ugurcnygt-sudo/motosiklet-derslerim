const CACHE_NAME = "motosiklet-derslerim-v107";
const SHELL_ASSETS = ["./", "./index.html", "./takvim.html", "./manifest.json"];
// Veritabanı kütüphanesi: internetsiz açılışta da hazır olsun
const DB_KUTUPHANE = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(SHELL_ASSETS).then(() =>
        fetch(DB_KUTUPHANE, { mode: "no-cors" }).then((res) => cache.put(DB_KUTUPHANE, res)).catch(() => {})
      )
    ).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = req.url || "";
  if (url.includes("supabase.co")) return;

  // Kütüphane: internet varken her zaman sunucudan, yokken saklanan kopyadan
  if (url.startsWith("https://cdn.jsdelivr.net/")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && (res.ok || res.type === "opaque")) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req, { ignoreVary: true }).then((c) => c || Response.error()))
    );
    return;
  }

  const isNavOrShell = req.mode === "navigate" || url.endsWith("/") || url.includes("index.html") || url.includes("takvim.html") || url.includes("manifest.json");
  if (isNavOrShell) {
    event.respondWith(
      fetch(req, { cache: "no-store" })
        .then((res) => {
          if (res && res.status === 200 && (res.type === "basic" || res.type === "cors")) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((c) => c || caches.match("./index.html")))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && (res.type === "basic" || res.type === "cors")) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached || caches.match("./index.html"));
      if (cached) {
        event.waitUntil(networkFetch.catch(() => {}));
        return cached;
      }
      return networkFetch;
    })
  );
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "Motosiklet Derslerim",
    body: "Yeni ders bildirimi var.",
    tag: "moto-ders",
    url: "./index.html",
    adayId: "",
    tarih: ""
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch (_e) {
    try {
      if (event.data) payload.body = event.data.text();
    } catch (_e2) {}
  }
  const deepUrl = payload.adayId
    ? `./index.html?aday=${encodeURIComponent(String(payload.adayId))}`
    : (payload.tarih ? `./index.html?tarih=${encodeURIComponent(String(payload.tarih))}` : (payload.url || "./index.html"));
  event.waitUntil(
    self.registration.showNotification(payload.title || "Motosiklet Derslerim", {
      body: payload.body || "",
      tag: payload.tag || "moto-ders",
      renotify: true,
      icon: "./manifest.json",
      data: {
        url: deepUrl,
        adayId: payload.adayId ? String(payload.adayId) : "",
        tarih: payload.tarih ? String(payload.tarih) : ""
      }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl = data.url || "./index.html";
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url && !client.url.includes("takvim.html") && "focus" in client) {
          if (data.adayId || data.tarih) {
            try {
              client.postMessage({ type: "MOTO_NOTIF_CLICK", adayId: data.adayId || "", tarih: data.tarih || "" });
            } catch (_e) {}
          }
          return client.focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(targetUrl);
    })
  );
});
