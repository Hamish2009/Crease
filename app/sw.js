// Crease app offline shell: network first, fall back to the last copy. Never caches API calls.
const C = "crease-app-v197";
const SHELL = ["./", "index.html", "app.css", "store.js", "gym.js", "wrapped.js", "replay3d.js", "hawk.js", "pros.js", "app.js", "analyse.js", "ball.js", "../config.js", "manifest.webmanifest", "icon-192.png"];
const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"; // the app can't start without it
self.addEventListener("install", (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL).then(() => c.add(LIB).catch(() => {}))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url), lib = e.request.url === LIB;
  if (e.request.method !== "GET" || (u.origin !== location.origin && !lib)) return;
  if (u.pathname.endsWith(".mp4")) return; // let videos stream (range requests) straight from the network
  // Only keep good copies, and match without ?v= so the first offline open works too.
  e.respondWith(fetch(e.request, lib ? {} : { cache: "no-cache" }).then((r) => { if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(C).then((c) => c.put(e.request, copy)).catch(() => {})); } return r; })
    .catch(async () => (await caches.match(e.request)) || (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
// Push notifications
self.addEventListener("push", (e) => {
  let m = {}; try { m = e.data ? e.data.json() : {}; } catch (x) { m = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(m.title || "Crease", { body: m.body || "", icon: "icon-192.png", badge: "icon-192.png", tag: m.tag || "crease", data: { url: m.url || "/app/" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/app/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    for (const c of cs) if (c.url.includes("/app/")) { c.focus(); c.navigate(url).catch(() => {}); return; }
    return self.clients.openWindow(url);
  }));
});
