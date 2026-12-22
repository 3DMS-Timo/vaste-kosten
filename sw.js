// Netwerk eerst (zonder browsercache), cache als terugval:
// elke opening met internet haalt de nieuwste bestanden op, offline werkt de laatste versie.
// Alle apps op hetzelfde github.io-adres delen hun caches: raak enkel die van deze app aan.
const VOORVOEGSEL = "vaste-kosten-";
const CACHE = VOORVOEGSEL + "v2";
const BESTANDEN = ["./", "index.html", "styles.css", "reken.js", "sync.js", "app.js", "manifest.webmanifest",
  "icon-192.png", "icon-512.png", "icon-maskable-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BESTANDEN)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((namen) => Promise.all(namen.filter((n) => n.startsWith(VOORVOEGSEL) && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const vraag = e.request;
  if (vraag.method !== "GET" || new URL(vraag.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const antwoord = await fetch(vraag.url, { cache: "no-cache", credentials: "same-origin" });
      if (antwoord.ok) e.waitUntil(cache.put(vraag, antwoord.clone()));
      return antwoord;
    } catch (fout) {
      const bewaard = await cache.match(vraag, { ignoreSearch: true })
        || (vraag.mode === "navigate" ? await cache.match("index.html") : undefined);
      if (bewaard) return bewaard;
      throw fout;
    }
  })());
});
