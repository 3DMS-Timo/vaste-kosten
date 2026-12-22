// Gegevens delen tussen toestellen via één bestand in een privé-repository op GitHub.
// Elk toestel onthoudt de laatst gedeelde versie (de basis). Zo is altijd duidelijk wie wat
// wijzigde, en gaan wijzigingen van twee toestellen samen in plaats van elkaar te overschrijven.
(function (root) {
  "use strict";

  const API = "https://api.github.com";
  const BESTAND = "vaste-kosten.json";

  class SyncFout extends Error {
    constructor(soort) { super(soort); this.soort = soort; }
  }

  // ---------- Samenvoegen ----------

  const gelijk = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const isLijst = (x) => Array.isArray(x) && x.every((y) => isObject(y) && typeof y.id === "string");

  // Per veld: wie iets wijzigde, wint. Wijzigden beide hetzelfde veld, dan wint `wij`.
  // Verwijderde de ene iets wat de andere net wijzigde, dan blijft het staan.
  function voegSamen(basis, wij, zij) {
    if (gelijk(wij, zij) || gelijk(basis, zij)) return wij;
    if (gelijk(basis, wij)) return zij;
    if (wij === undefined) return zij;
    if (zij === undefined) return wij;
    if (isLijst(wij) && isLijst(zij)) {
      const opId = (lijst) => new Map((isLijst(lijst) ? lijst : []).map((x) => [x.id, x]));
      const [b, w, z] = [opId(basis), opId(wij), opId(zij)];
      const ids = [...z.keys(), ...[...w.keys()].filter((id) => !z.has(id))];
      return ids.map((id) => voegSamen(b.get(id), w.get(id), z.get(id))).filter((x) => x !== undefined);
    }
    if (isObject(wij) && isObject(zij)) {
      const b = isObject(basis) ? basis : {};
      const uit = {};
      for (const k of new Set([...Object.keys(zij), ...Object.keys(wij)])) {
        const waarde = voegSamen(b[k], wij[k], zij[k]);
        if (waarde !== undefined) uit[k] = waarde;
      }
      return uit;
    }
    return wij;
  }

  // ---------- Lezen en schrijven op GitHub ----------

  function naarBase64(tekst) {
    let ruw = "";
    for (const b of new TextEncoder().encode(tekst)) ruw += String.fromCharCode(b);
    return btoa(ruw);
  }

  function vanBase64(b64) {
    return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  }

  function maakOpslag({ repo, token, fetch }) {
    async function vraag(pad, opties = {}) {
      const headers = { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}` };
      if (opties.body) headers["Content-Type"] = "application/json";
      let a;
      try {
        a = await fetch(API + pad, { ...opties, headers, cache: "no-store", credentials: "omit" });
      } catch { throw new SyncFout("offline"); }
      if (a.status === 401) throw new SyncFout("token");
      if (a.status === 429 || (a.status === 403 && a.headers.get("x-ratelimit-remaining") === "0")) throw new SyncFout("druk");
      if (a.status === 403) throw new SyncFout("rechten");
      if (a.status >= 500) throw new SyncFout("druk");
      return a;
    }

    const pad = `/repos/${repo}/contents/${BESTAND}`;
    return {
      // Weigert een openbare repository: daar zouden de bedragen voor iedereen zichtbaar zijn.
      async controleer() {
        const a = await vraag(`/repos/${repo}`);
        if (!a.ok) throw new SyncFout("repo");
        if ((await a.json()).private !== true) throw new SyncFout("openbaar");
      },
      async lees() {
        const a = await vraag(pad);
        if (a.status === 404) return null;
        if (!a.ok) throw new SyncFout("druk");
        try {
          const antwoord = await a.json();
          return { sha: antwoord.sha, data: JSON.parse(vanBase64(antwoord.content)) };
        } catch { throw new SyncFout("bestand"); }
      },
      async schrijf(data, sha) {
        const body = JSON.stringify({
          message: "Vaste kosten bijgewerkt",
          content: naarBase64(JSON.stringify(data, null, 1)),
          ...(sha ? { sha } : {}),
        });
        // keepalive laat het versturen doorgaan als de app net gesloten wordt (kan tot 64 kB).
        const a = await vraag(pad, { method: "PUT", body, keepalive: body.length < 60000 });
        if (a.status === 409 || a.status === 422) throw new SyncFout("conflict");
        if (a.status === 404) throw new SyncFout("rechten");
        if (!a.ok) throw new SyncFout("druk");
      },
    };
  }

  // ---------- Eén ronde: ophalen, samenvoegen, doorsturen ----------

  // lokaal: { lees() -> maanden, magToepassen(), pasToe(maanden) }
  // merk:   { lees() -> { basis, revisie }, bewaar({ basis, revisie }) }
  function maakSync({ opslag, reken, lokaal, merk, wacht = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
    const netjes = (maanden) => reken.controleer({ app: "vaste-kosten", versie: 1, maanden }).maanden;

    // Startten twee toestellen los van elkaar dezelfde maand, dan is hun gezamenlijke
    // startpunt wat de app zelf van de maand ervoor zou maken.
    function metNieuweMaanden(basis, onze, zij) {
      const uit = { ...basis };
      for (const sleutel of Object.keys(zij).sort()) {
        const vorige = uit[reken.volgendeMaand(sleutel, -1)];
        if (!uit[sleutel] && onze[sleutel] && vorige) uit[sleutel] = reken.nieuweMaand(vorige);
      }
      return netjes(uit);
    }

    return async function ronde() {
      for (let poging = 0; poging < 6; poging++) {
        if (poging > 0) await wacht(300 * poging);
        const extern = await opslag.lees();
        const { basis, revisie } = merk.lees();
        const onze = lokaal.lees();
        let doel = onze;
        let laatste = revisie;

        if (extern) {
          let zij;
          try { zij = netjes(extern.data.maanden); } catch { throw new SyncFout("bestand"); }
          const r = Number.isInteger(extern.data.revisie) ? extern.data.revisie : 0;
          // GitHub kan vlak na het schrijven nog even een oude versie teruggeven. Die nooit overnemen.
          if (basis && r < revisie) {
            if (gelijk(onze, basis)) return "klaar";
          } else {
            laatste = r;
            doel = basis ? netjes(voegSamen(metNieuweMaanden(basis, onze, zij), onze, zij)) : zij;
            if (!gelijk(doel, onze)) {
              if (!lokaal.magToepassen()) return "uitgesteld";
              lokaal.pasToe(doel);
            }
            merk.bewaar({ basis: zij, revisie: r });
            if (gelijk(doel, zij)) return "klaar";
          }
        }

        try {
          await opslag.schrijf({ app: "vaste-kosten", versie: 1, revisie: laatste + 1, maanden: doel }, extern && extern.sha);
        } catch (e) {
          if (e.soort === "conflict") continue;
          throw e;
        }
        merk.bewaar({ basis: doel, revisie: laatste + 1 });
        return "klaar";
      }
      throw new SyncFout("druk");
    };
  }

  const api = { SyncFout, voegSamen, maakOpslag, maakSync, naarBase64, vanBase64, API, BESTAND };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Sync = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
