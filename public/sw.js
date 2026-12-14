// Service worker sederhana: app tetap bisa dibuka saat sinyal jelek. Data keuangan (/api) tidak pernah di-cache.
const CACHE = "tabungan-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
	const url = new URL(e.request.url);
	if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
	const req = e.request.mode === "navigate" ? new Request("/") : e.request;
	e.respondWith(
		fetch(req)
			.then((res) => {
				if (res.ok) caches.open(CACHE).then((c) => c.put(req, res.clone()));
				return res.clone();
			})
			.catch(() => caches.match(req).then((r) => r ?? Response.error())),
	);
});
