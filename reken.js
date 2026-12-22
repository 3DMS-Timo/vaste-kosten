// Rekenlogica van de app, los van de schermen.
// Alle bedragen zijn hele eurocenten, zodat er nooit afrondingsfouten ontstaan.
// Een leeg veld is null: dat telt als 0, maar de app meldt dat het nog leeg is.
(function (root) {
  "use strict";

  const WIE = ["samen", "A", "T"];
  const MAX_CENT = 99999999;

  // ---------- Bedragen lezen en tonen ----------

  // Aanvaardt 187,69 - 187.69 - 1.234,56 - 1234 - € 12. Meer dan 2 decimalen is fout.
  function leesBedrag(tekst) {
    let s = String(tekst).replace(/[\s\u00a0\u202f€]/g, "").replace(/^\u2212/, "-");
    if (s === "") return { cent: null, fout: false };
    const negatief = s.startsWith("-");
    if (negatief) s = s.slice(1);
    let heel, decimalen;
    if (/^\d{1,3}(\.\d{3})+(,\d{0,2})?$/.test(s) || /^\d+(,\d{0,2})?$/.test(s) || /^,\d{1,2}$/.test(s)) {
      [heel, decimalen = ""] = s.replace(/\./g, "").split(",");
    } else if (/^\d+\.\d{0,2}$/.test(s) || /^\.\d{1,2}$/.test(s)) {
      [heel, decimalen = ""] = s.split(".");
    } else {
      return { cent: null, fout: true };
    }
    const cent = Number(heel || "0") * 100 + Number((decimalen + "00").slice(0, 2));
    if (cent > MAX_CENT) return { cent: null, fout: true };
    return { cent: negatief && cent !== 0 ? -cent : cent, fout: false };
  }

  function alsInvoer(cent) {
    if (cent === null) return "";
    const abs = Math.abs(cent);
    const heel = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (cent < 0 ? "-" : "") + heel + "," + String(abs % 100).padStart(2, "0");
  }

  function alsEuro(cent) {
    return (cent < 0 ? "-" : "") + "€\u00a0" + alsInvoer(Math.abs(cent));
  }

  // ---------- Verdelen ----------

  // Gezamenlijke kosten worden naar boven afgerond op een even bedrag in hele euro's.
  // Zo is het altijd mooi door 2 te delen en stort elk een rond bedrag.
  // Persoonlijke bedragen gaan hier nooit door: die blijven exact.
  const AFRONDEN_OP = 200;
  function rondSamen(cent) {
    const afgerond = Math.ceil(cent / AFRONDEN_OP) * AFRONDEN_OP + 0;
    return { exact: cent, afgerond, extra: afgerond - cent, helft: afgerond / 2 };
  }

  function somDelen(delen) {
    return delen.reduce((som, d) => som + (d === null ? 0 : d), 0);
  }

  // Een kost die "soms" voorkomt telt enkel mee als hij deze maand aan staat.
  function teltMee(kost) {
    return kost.soort === "vast" || kost.aan;
  }

  function berekenVisa(visa) {
    const som = { samen: 0, A: 0, T: 0 };
    let leeg = 0;
    for (const item of visa.items) {
      if (item.cent === null) leeg += 1;
      else som[item.wie] += item.cent;
    }
    const opgeteld = som.samen + som.A + som.T;
    const verschil = visa.totaal === null ? 0 : visa.totaal - opgeteld;
    // Wat nog niet verdeeld is, telt voorlopig als gezamenlijk: zo komt de rekening nooit te kort.
    const onverdeeld = Math.max(verschil, 0);
    const samen = rondSamen(som.samen + onverdeeld);

    let status = "klopt";
    if (visa.totaal === null) status = opgeteld === 0 && leeg === visa.items.length ? "leeg" : "geen-totaal";
    else if (verschil > 0) status = "te-weinig";
    else if (verschil < 0) status = "te-veel";

    return {
      som, opgeteld, verschil, onverdeeld, leeg, status, samen,
      A: som.A + samen.helft,
      T: som.T + samen.helft,
      totaal: opgeteld + onverdeeld,
    };
  }

  function bereken(maand) {
    const visa = berekenVisa(maand.visa);

    const som = { samen: 0, A: 0, T: 0 };
    let leeg = 0;
    for (const kost of maand.kosten) {
      if (!teltMee(kost)) continue;
      if (kost.delen.some((d) => d === null)) leeg += 1;
      som[kost.wie] += somDelen(kost.delen);
    }
    const samen = rondSamen(som.samen);

    const A = { samen: samen.helft, eigen: som.A, visa: visa.A };
    const T = { samen: samen.helft, eigen: som.T, visa: visa.T };
    A.totaal = A.samen + A.eigen + A.visa;
    T.totaal = T.samen + T.eigen + T.visa;

    // Loon van T: komt toe op de kostenrekening.
    let persoonlijk = null;
    if (maand.loon !== null) {
      const over = maand.loon - T.totaal - (maand.boodschappen.T || 0);
      persoonlijk = { over, nog: over - (maand.reeds || 0) };
    }

    // `kosten` is wat er echt afgaat, `totaal` wat er samen gestort wordt.
    // Het verschil, `extra`, blijft als reserve op de kostenrekening.
    const extra = samen.extra + visa.samen.extra;
    const totaal = A.totaal + T.totaal;
    return { visa, som, samen, leeg, A, T, totaal, extra, kosten: totaal - extra, persoonlijk };
  }

  // Alles wat nog leeg is of niet klopt, met het scherm waar je het oplost.
  function aandachtspunten(maand, r) {
    const punten = [];
    if (r.leeg > 0) {
      punten.push({ scherm: "kosten", tekst: r.leeg === 1 ? "1 kost heeft nog geen bedrag" : `${r.leeg} kosten hebben nog geen bedrag` });
    }
    const v = r.visa;
    if (v.status === "leeg") punten.push({ scherm: "visa", tekst: "Visa-afrekening is nog niet ingevuld (vul 0 in als er geen is)" });
    if (v.status === "geen-totaal") punten.push({ scherm: "visa", tekst: "Totaal van de Visa-afrekening ontbreekt" });
    if (v.status === "te-weinig") punten.push({ scherm: "visa", tekst: `Visa: nog ${alsEuro(v.verschil)} te verdelen` });
    if (v.status === "te-veel") punten.push({ scherm: "visa", tekst: `Visa: ${alsEuro(-v.verschil)} meer ingevuld dan het totaal` });
    for (const p of ["A", "T"]) {
      if (maand.boodschappen[p] === null) punten.push({ scherm: "kosten", tekst: `Bedrag voor de boodschappenrekening van persoon ${p} ontbreekt` });
    }
    if (maand.loon === null) punten.push({ scherm: "loon", tekst: "Loon van persoon T is nog niet ingevuld" });
    return punten;
  }

  // ---------- Maanden ----------

  function volgendeMaand(sleutel, stap) {
    const [jaar, maand] = sleutel.split("-").map(Number);
    const teller = jaar * 12 + (maand - 1) + stap;
    return `${Math.floor(teller / 12)}-${String((teller % 12) + 1).padStart(2, "0")}`;
  }

  // Vaste kosten en boodschappen lopen door. Visa, loon en reeds gestort beginnen leeg,
  // en kosten die soms voorkomen staan uit.
  function nieuweMaand(vorige) {
    return {
      kosten: vorige.kosten.map((k) => ({ ...k, delen: [...k.delen], aan: k.soort === "vast" })),
      visa: { totaal: null, items: [] },
      boodschappen: { ...vorige.boodschappen },
      loon: null,
      reeds: null,
    };
  }

  // ---------- Opgeslagen gegevens controleren ----------

  // Uniek over alle toestellen heen, zodat het samenvoegen elke regel herkent.
  function nieuwId() {
    return Array.from(root.crypto.getRandomValues(new Uint8Array(9)), (b) => b.toString(36).padStart(2, "0")).join("");
  }

  // Behoudt geldige id's en geeft regels zonder (of met een dubbele) id een nieuwe.
  function idBewaker() {
    const gezien = new Set();
    return (x) => {
      let id = typeof x === "string" || typeof x === "number" ? String(x) : "";
      if (!/^[\w-]{1,40}$/.test(id) || gezien.has(id)) id = nieuwId();
      gezien.add(id);
      return id;
    };
  }

  function controleer(data) {
    const fout = (reden) => { throw new Error(reden); };
    const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
    const cent = (x) => {
      if (x === null || x === undefined) return null;
      if (!Number.isInteger(x) || Math.abs(x) > MAX_CENT) fout("ongeldig bedrag");
      return x;
    };
    const tekst = (x) => (typeof x === "string" ? x.slice(0, 200) : "");
    const wie = (x) => (WIE.includes(x) ? x : fout("onbekende persoon"));
    const lijst = (x) => (Array.isArray(x) && x.length <= 500 ? x : fout("lijst ontbreekt"));

    if (!isObject(data) || data.app !== "vaste-kosten" || data.versie !== 1 || !isObject(data.maanden)) fout("geen bestand van deze app");
    const sleutels = Object.keys(data.maanden).sort();
    if (sleutels.length === 0 || sleutels.some((s) => !/^\d{4}-(0[1-9]|1[0-2])$/.test(s))) fout("maanden ontbreken");

    const maanden = {};
    for (const s of sleutels) {
      const m = data.maanden[s];
      if (!isObject(m) || !isObject(m.visa) || !isObject(m.boodschappen)) fout("maand is onvolledig");
      const kostId = idBewaker();
      const visaId = idBewaker();
      maanden[s] = {
        kosten: lijst(m.kosten).map((k) => {
          if (!isObject(k)) fout("kost is onvolledig");
          const delen = lijst(k.delen).map(cent);
          return {
            id: kostId(k.id),
            naam: tekst(k.naam),
            delen: delen.length ? delen : [null],
            wie: wie(k.wie),
            soort: k.soort === "soms" ? "soms" : "vast",
            aan: k.soort === "soms" ? k.aan === true : true,
            info: tekst(k.info),
          };
        }),
        visa: {
          totaal: cent(m.visa.totaal),
          items: lijst(m.visa.items).map((i) => {
            if (!isObject(i)) fout("Visa-regel is onvolledig");
            return { id: visaId(i.id), naam: tekst(i.naam), cent: cent(i.cent), wie: wie(i.wie) };
          }),
        },
        boodschappen: { A: cent(m.boodschappen.A), T: cent(m.boodschappen.T) },
        loon: cent(m.loon),
        reeds: cent(m.reeds),
      };
    }
    const actief = maanden[data.actief] ? data.actief : sleutels[sleutels.length - 1];
    return { app: "vaste-kosten", versie: 1, actief, maanden };
  }

  // Eerste keer openen: enkel de namen van de kosten. Bedragen horen niet in deze openbare code.
  function beginStaat(maandSleutel) {
    const vast = (naam) => ({ naam, delen: [null], wie: "samen", soort: "vast", aan: true, info: "" });
    const soms = (naam, info = "") => ({ naam, delen: [null], wie: "samen", soort: "soms", aan: false, info });
    return controleer({
      app: "vaste-kosten",
      versie: 1,
      actief: maandSleutel,
      maanden: {
        [maandSleutel]: {
          kosten: [
            vast("Terugbetaling woonkrediet"), vast("Brandverzekering"), vast("Engie"),
            vast("Maandelijkse bijdrage"), vast("Spotify"), vast("Schuldsaldo"),
            vast("Telenet"), vast("Netflix"), vast("Amazon Prime"),
            soms("Gebruikskosten", "Wordt aangerekend als een betaling niet is kunnen doorgaan."),
            soms("De Watergroep"), soms("Afvalalternatief"), soms("Pluxee"),
          ],
          visa: { totaal: null, items: [] },
          boodschappen: { A: null, T: null },
          loon: null,
          reeds: null,
        },
      },
    });
  }

  const api = {
    leesBedrag, alsInvoer, alsEuro, rondSamen, somDelen, teltMee, berekenVisa, bereken,
    aandachtspunten, volgendeMaand, nieuweMaand, controleer, beginStaat, nieuwId,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.Reken = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
