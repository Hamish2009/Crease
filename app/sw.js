// Crease app offline shell: network first, fall back to the last copy. Never caches API calls.
const C = "crease-app-v202";
const SHELL = ["./", "index.html", "app.css", "store.js", "offline.js", "gym.js", "wrapped.js", "replay3d.js", "hawk.js", "pros.js", "app.js", "analyse.js", "ball.js", "../config.js", "manifest.webmanifest", "icon-192.png"];
const LIB = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"; // the app can't start without it
// Also keep the exact ?v= files this page asks for, so the very next open works with no signal.
const versions = async (c) => { const h = await (await c.match("index.html")).text(); await c.addAll([...h.matchAll(/(?:src|href)="([\w.\/-]+\?v=\d+)"/g)].map((m) => m[1])); };
self.addEventListener("install", (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL).then(() => Promise.all([c.add(LIB).catch(() => {}), versions(c).catch(() => {})]))).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url), lib = e.request.url === LIB;
  if (e.request.method !== "GET" || (u.origin !== location.origin && !lib)) return;
  if (u.pathname.endsWith(".mp4")) return; // let videos stream (range requests) straight from the network
  // Only keep good copies, and match without ?v= so the first offline open works too.
  const exact = () => caches.match(e.request), saved = async () => (await exact()) || (await caches.match(e.request, { ignoreSearch: true }));
  const net = fetch(e.request, lib ? {} : { cache: "no-cache" });
  e.waitUntil(net.then(async (r) => { if (r.ok) { const copy = r.clone(); await (await caches.open(C)).put(e.request, copy); } }).catch(() => {}));
  // One bar of signal at the ground? Don't make them wait: after 4 seconds use the same file from the phone, if it's there.
  const slow = new Promise((ok) => setTimeout(ok, 4000)).then(e.request.mode === "navigate" ? saved : exact).then((r) => r || net);
  e.respondWith(Promise.race([net.then((r) => r.clone()), slow]).catch(async () => (await saved()) || Response.error()));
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
