(function () {
  "use strict";
  const R = window.Reken;
  const S = window.Sync;
  const SLEUTEL = "vaste-kosten.v1";
  const KOPPEL_SLEUTEL = "vaste-kosten.koppeling";
  const SCHERMEN = ["overzicht", "visa", "kosten", "loon", "maanden"];
  const $ = (id) => document.getElementById(id);

  // ---------- Gegevens bewaren op dit toestel ----------

  let bewaarFout = false;
  let staat = laad();
  let installVraag = null;
  const opengeklapt = new Set();

  function dezeMaand() {
    const nu = new Date();
    return `${nu.getFullYear()}-${String(nu.getMonth() + 1).padStart(2, "0")}`;
  }

  function laad() {
    let ruw = null;
    try { ruw = localStorage.getItem(SLEUTEL); } catch { bewaarFout = true; }
    if (ruw) {
      try { return R.controleer(JSON.parse(ruw)); } catch {
        // Onleesbare gegevens nooit zomaar overschrijven: eerst apart zetten.
        try { localStorage.setItem(SLEUTEL + ".onleesbaar", ruw); } catch { /* geen opslag */ }
      }
    }
    return R.beginStaat(dezeMaand());
  }

  function bewaarLokaal() {
    try {
      localStorage.setItem(SLEUTEL, JSON.stringify(staat));
      bewaarFout = false;
    } catch { bewaarFout = true; }
    verbergMelding();
  }

  function bewaar() {
    bewaarLokaal();
    planSync(1500);
  }

  const maand = () => staat.maanden[staat.actief];
  const maandSleutels = () => Object.keys(staat.maanden).sort();
  const scherm = () => (SCHERMEN.includes(location.hash.slice(1)) ? location.hash.slice(1) : "overzicht");

  function maandNaam(sleutel, kort) {
    const [j, m] = sleutel.split("-").map(Number);
    return new Intl.DateTimeFormat("nl-BE", kort ? { month: "short" } : { month: "long", year: "numeric" }).format(new Date(j, m - 1, 1));
  }

  // ---------- Hulpjes voor het scherm ----------

  function el(tag, props = {}, ...kinderen) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === false || v === null) continue;
      if (k === "class") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, "");
      else n.setAttribute(k, v);
    }
    n.append(...kinderen.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return n;
  }

  // Berekende waarden die meelopen terwijl je typt, zonder het scherm opnieuw op te bouwen.
  let live = [];
  function volg(node, fn) {
    live.push(() => fn(node, R.bereken(maand())));
    return node;
  }
  function ververs() { live.forEach((fn) => fn()); }

  function gewijzigd(opnieuwTekenen) {
    bewaar();
    if (opnieuwTekenen) teken();
    else ververs();
  }

  let veldTeller = 0;

  function bedragVeld({ label, zichtbaar = false, lees, schrijf, negatief = false, groot = false }) {
    const id = `veld${++veldTeller}`;
    const fout = el("p", { class: "fout", id: `${id}-fout`, hidden: true });
    const invoer = el("input", {
      class: "invoer", id, type: "text", inputmode: "decimal", autocomplete: "off", enterkeyhint: "done",
      placeholder: "0,00", "aria-label": zichtbaar ? undefined : label, "aria-describedby": `${id}-fout`,
    });
    invoer.value = R.alsInvoer(lees());

    const ontleed = () => {
      const r = R.leesBedrag(invoer.value);
      return !r.fout && !negatief && r.cent < 0 ? { cent: null, fout: true } : r;
    };
    const toonFout = (aan) => {
      invoer.setAttribute("aria-invalid", String(aan));
      fout.hidden = !aan;
      fout.textContent = aan ? "Dit bedrag klopt niet. Schrijf het zoals 187,69." : "";
    };
    invoer.addEventListener("input", () => {
      const r = ontleed();
      if (!r.fout) toonFout(false);
      schrijf(r.cent);
      gewijzigd(false);
    });
    invoer.addEventListener("change", () => {
      const r = ontleed();
      toonFout(r.fout);
      if (!r.fout) invoer.value = R.alsInvoer(r.cent);
    });
    invoer.addEventListener("focus", () => invoer.select());
    invoer.addEventListener("keydown", (e) => { if (e.key === "Enter") invoer.blur(); });

    return el("div", { class: "veld" + (groot ? " groot" : "") },
      zichtbaar && el("label", { for: id }, label),
      el("div", { class: "euro" }, invoer), fout);
  }

  function tekstVeld({ label, waarde, schrijf, placeholder, klasse = "" }) {
    return el("input", {
      class: `invoer ${klasse}`, type: "text", autocomplete: "off", maxlength: "200", "aria-label": label, placeholder, value: waarde,
      oninput: (e) => { schrijf(e.target.value); gewijzigd(false); },
      onkeydown: (e) => { if (e.key === "Enter") e.target.blur(); },
    });
  }

  function keuze(object) {
    const naam = `wie${++veldTeller}`;
    const opties = [["samen", "Samen", "Gezamenlijk", ""], ["A", "A", "Persoon A", "a"], ["T", "T", "Persoon T", "t"]];
    return el("div", { class: "keuze", role: "radiogroup", "aria-label": "Voor wie" },
      opties.map(([waarde, tekst, voluit, klasse]) => el("label", { class: klasse },
        el("input", {
          type: "radio", name: naam, value: waarde, "aria-label": voluit, checked: object.wie === waarde,
          onchange: () => { object.wie = waarde; gewijzigd(false); },
        }),
        el("span", {}, tekst))));
  }

  // ---------- Melding, ongedaan maken, venster ----------

  let meldingKlok = 0;
  function verbergMelding() { clearTimeout(meldingKlok); $("melding").hidden = true; }
  function meld(tekst, herstel) {
    verbergMelding();
    $("meldingTekst").textContent = tekst;
    $("meldingKnop").hidden = !herstel;
    $("meldingKnop").onclick = herstel || null;
    $("melding").hidden = false;
    meldingKlok = setTimeout(verbergMelding, herstel ? 9000 : 4000);
  }

  function metHerstel(tekst, actie) {
    const vorige = JSON.stringify(staat);
    actie();
    gewijzigd(true);
    meld(tekst, () => { staat = JSON.parse(vorige); gewijzigd(true); });
  }

  function vraag(titel, tekst, ja, actie, extra) {
    $("vensterExtra").hidden = !extra;
    $("vensterExtra").textContent = extra ? extra.tekst : "";
    $("vensterExtra").onclick = extra ? () => { $("venster").close(); extra.actie(); } : null;
    $("vensterTitel").textContent = titel;
    $("vensterTekst").textContent = tekst;
    $("vensterJa").textContent = ja;
    $("vensterJa").onclick = () => { $("venster").close(); actie(); };
    $("vensterNee").onclick = () => $("venster").close();
    $("venster").showModal();
  }

  // Legt uit hoe een gezamenlijk bedrag is afgerond.
  function afrondTekst(samen) {
    if (samen.exact === 0) return "Gezamenlijk: niets.";
    const naar = samen.extra === 0 ? "is al een even bedrag" : `naar boven afgerond op ${R.alsEuro(samen.afgerond)}`;
    return `Gezamenlijk: ${R.alsEuro(samen.exact)}, ${naar}. Elk betaalt ${R.alsEuro(samen.helft)}.`;
  }

  // ---------- Scherm 1: overzicht ----------

  function stortRegel(titel, uitleg, cent, invulScherm) {
    return el("div", { class: "stort" },
      el("dt", {}, titel, el("small", {}, uitleg)),
      el("dd", {}, cent === null ? el("a", { href: `#${invulScherm}` }, "Nog invullen") : R.alsEuro(cent)));
  }

  function persoonlijkRegel(p) {
    if (p === null) return stortRegel("Naar persoonlijke rekening", "loon is nog niet ingevuld", null, "loon");
    if (p.nog >= 0) return stortRegel("Naar persoonlijke rekening", "nog over te schrijven", p.nog);
    return stortRegel("Terug naar kostenrekening", "er is te weinig loon over", -p.nog);
  }

  function tekenOverzicht() {
    const m = maand();
    const r = R.bereken(m);
    const punten = R.aandachtspunten(m, r);
    const laatste = maandSleutels().at(-1);
    const achter = staat.actief === laatste && laatste < dezeMaand();

    const balkA = el("span", { class: "a" });
    const balkT = el("span", { class: "t" });
    balkA.style.flexGrow = Math.max(r.A.totaal, 0);
    balkT.style.flexGrow = Math.max(r.T.totaal, 0);

    return [
      el("h1", {}, "Wie stort wat"),
      bewaarFout && el("p", { class: "status let-op" }, "Bewaren lukt niet op dit toestel. Je gegevens verdwijnen als je de app sluit."),
      installVraag && el("button", { type: "button", class: "knop vol breed", onclick: installeer }, "Installeer als app"),
      achter && el("button", { type: "button", class: "knop vol breed", onclick: startVolgendeMaand }, `Start ${maandNaam(R.volgendeMaand(laatste, 1))}`),
      punten.length > 0 && el("details", { class: "aandacht" },
        el("summary", {}, punten.length === 1 ? "Nog 1 punt na te kijken" : `Nog ${punten.length} punten na te kijken`),
        el("ul", {}, punten.map((p) => el("li", {}, el("a", { href: `#${p.scherm}` }, p.tekst))))),

      el("section", { class: "persoon a", "aria-labelledby": "titelA" },
        el("h2", { id: "titelA" }, "Persoon A"),
        el("dl", {},
          stortRegel("Naar kostenrekening", "te storten", r.A.totaal),
          stortRegel("Naar boodschappen\u00adrekening", "te storten", m.boodschappen.A, "kosten"))),

      el("section", { class: "persoon t", "aria-labelledby": "titelT" },
        el("h2", { id: "titelT" }, "Persoon T"),
        el("dl", {},
          stortRegel("Op kostenrekening", "blijft staan van het loon", r.T.totaal),
          stortRegel("Naar boodschappen\u00adrekening", "te storten", m.boodschappen.T, "kosten"),
          persoonlijkRegel(r.persoonlijk))),

      el("section", { class: "paneel verdeling" },
        el("div", { class: "verdeling-kop" }, el("h2", {}, "Samen op de kostenrekening"), el("span", {}, R.alsEuro(r.totaal))),
        el("div", { class: "balk", "aria-hidden": "true" }, balkA, balkT),
        el("div", { class: "balk-onder" },
          el("span", { class: "a" }, `A ${R.alsEuro(r.A.totaal)}`), el("span", { class: "t" }, `T ${R.alsEuro(r.T.totaal)}`)),
        r.extra > 0 && el("p", { class: "uitleg" },
          `Kosten ${R.alsEuro(r.kosten)} + afronding ${R.alsEuro(r.extra)}. Gezamenlijke kosten zijn naar boven afgerond, persoonlijke kosten zijn exact. De afronding blijft als reserve op de kostenrekening.`)),

      deelPaneel(),

      el("div", { class: "beheer" },
        el("button", { type: "button", class: "knop breed", onclick: deel }, "Stuur dit overzicht door"),
        el("button", { type: "button", class: "knop", onclick: backupMaken }, "Backup downloaden"),
        el("button", { type: "button", class: "knop", onclick: () => $("backupBestand").click() }, "Backup terugzetten")),
    ];
  }

  // ---------- Scherm 2: Visa ----------

  function visaRij(item) {
    return el("li", { class: "rij" },
      el("div", { class: "rij-boven" },
        tekstVeld({ label: "Omschrijving", waarde: item.naam, placeholder: "Omschrijving", klasse: "naam", schrijf: (v) => { item.naam = v; } }),
        bedragVeld({ label: `Bedrag ${item.naam}`, negatief: true, lees: () => item.cent, schrijf: (c) => { item.cent = c; } })),
      el("div", { class: "rij-onder" },
        keuze(item),
        el("button", {
          type: "button", class: "kruis", "aria-label": `Verwijder ${item.naam || "dit bedrag"}`,
          onclick: () => metHerstel("Bedrag verwijderd", () => { const v = maand().visa; v.items = v.items.filter((i) => i !== item); }),
        }, "×")));
  }

  function toonVisaStatus(node, r) {
    const v = r.visa;
    const tekst = {
      "leeg": "Vul eerst het totaal van de afrekening in. Geen afrekening deze maand? Vul 0 in.",
      "geen-totaal": `Ingevuld: ${R.alsEuro(v.opgeteld)}. Vul bovenaan nog het totaal van de afrekening in.`,
      "te-weinig": `Nog ${R.alsEuro(v.verschil)} te verdelen. Tot dan telt dit als gezamenlijk.`,
      "te-veel": `Je vulde ${R.alsEuro(-v.verschil)} meer in dan het totaal. Kijk de bedragen na.`,
      "klopt": `Alles is verdeeld: ${R.alsEuro(v.opgeteld)}.`,
    };
    node.textContent = tekst[v.status];
    node.className = v.status === "klopt" || v.status === "leeg" ? "status" : "status let-op";
  }

  function uitkomst(kop, waarde) {
    return el("div", { class: "uitkomst" }, ["A", "T"].map((p) => el("div", { class: p.toLowerCase() },
      el("small", {}, `${p} ${kop}`), volg(el("strong"), (n, r) => { n.textContent = R.alsEuro(waarde(r, p)); }))));
  }

  function tekenVisa() {
    const v = maand().visa;
    const toevoegen = () => {
      const item = { id: R.nieuwId(), naam: "", cent: null, wie: "samen" };
      v.items.push(item);
      gewijzigd(true);
      focusLaatste(".visalijst .rij:last-child .naam");
    };
    return [
      el("div", {}, el("h1", {}, "Visa-afrekening"),
        el("p", { class: "uitleg" }, "Vul het totaal in en daaronder elk bedrag apart. Een terugbetaling schrijf je met een minteken.")),
      el("div", { class: "paneel" },
        bedragVeld({ label: "Totaal van de afrekening", zichtbaar: true, groot: true, lees: () => v.totaal, schrijf: (c) => { v.totaal = c; } })),
      el("section", { class: "groep" },
        el("h2", {}, "Aparte bedragen"),
        v.items.length > 0 && el("ul", { class: "groep visalijst" }, v.items.map(visaRij)),
        el("button", { type: "button", class: "knop gestreept breed", onclick: toevoegen }, "+ Bedrag toevoegen"),
        volg(el("p", { role: "status" }), toonVisaStatus)),
      el("section", { class: "groep" },
        el("h2", {}, "Zo is het berekend"),
        el("div", { class: "paneel uitleglijst" },
          volg(el("p"), (n, r) => { n.textContent = afrondTekst(r.visa.samen); }),
          volg(el("p"), (n, r) => { n.textContent = `Persoonlijk, exact tot op de cent: A ${R.alsEuro(r.visa.som.A)} en T ${R.alsEuro(r.visa.som.T)}.`; }))),
      uitkomst("is verschuldigd", (r, p) => r.visa[p]),
    ];
  }

  // ---------- Scherm 3: kostenrekening ----------

  function deelRegel(kost, i) {
    return el("div", { class: "deel" },
      el("span", {}, `Deel ${i + 1}`),
      bedragVeld({ label: `${kost.naam}, deel ${i + 1}`, negatief: true, lees: () => kost.delen[i], schrijf: (c) => { kost.delen[i] = c; } }),
      el("button", {
        type: "button", class: "kruis", "aria-label": `Verwijder deel ${i + 1}`,
        onclick: () => metHerstel("Deelbedrag verwijderd", () => { kost.delen.splice(i, 1); }),
      }, "×"));
  }

  function kostDetails(kost) {
    const meerdere = kost.delen.length > 1;
    return el("div", { class: "rij-meer" },
      meerdere && kost.delen.map((_, i) => deelRegel(kost, i)),
      el("button", {
        type: "button", class: "knop gestreept",
        onclick: () => {
          kost.delen.push(null);
          gewijzigd(true);
          focusLaatste(`[data-kost="${kost.id}"] .deel:nth-last-child(1 of .deel) input`);
        },
      }, meerdere ? "+ Deelbedrag" : "Opsplitsen in deelbedragen"),
      el("div", { class: "veld" }, el("span", { class: "veldnaam" }, "Opmerking"),
        tekstVeld({ label: "Opmerking", waarde: kost.info, schrijf: (v) => { kost.info = v; } })),
      el("label", { class: "schakel" },
        el("input", {
          type: "checkbox", role: "switch", checked: kost.soort === "vast",
          onchange: (e) => { kost.soort = e.target.checked ? "vast" : "soms"; kost.aan = true; gewijzigd(true); },
        }), "Komt elke maand terug"),
      el("button", {
        type: "button", class: "knop weg",
        onclick: () => metHerstel(`${kost.naam || "Kost"} verwijderd`, () => { const m = maand(); m.kosten = m.kosten.filter((k) => k !== kost); }),
      }, "Kost verwijderen"));
  }

  function kostRij(kost) {
    const telt = R.teltMee(kost);
    const open = telt && opengeklapt.has(kost.id);
    const meerdere = kost.delen.length > 1;
    const rij = el("li", { class: "rij" + (telt ? "" : " uit"), "data-kost": kost.id });

    const naam = tekstVeld({ label: "Naam van de kost", waarde: kost.naam, placeholder: "Naam van de kost", klasse: "naam", schrijf: (v) => { kost.naam = v; } });
    const schakel = kost.soort === "soms" && el("label", { class: "schakel" },
      el("input", {
        type: "checkbox", role: "switch", checked: kost.aan, "aria-label": `${kost.naam} telt deze maand mee`,
        onchange: (e) => {
          kost.aan = e.target.checked;
          gewijzigd(true);
          if (kost.aan) focusLaatste(`[data-kost="${kost.id}"] .euro input`);
        },
      }), "Deze maand");

    if (!telt) {
      rij.append(el("div", { class: "rij-boven" }, naam, schakel));
      if (kost.info) rij.append(el("p", { class: "rij-info" }, kost.info));
      return rij;
    }

    rij.append(
      el("div", { class: "rij-boven" + (meerdere ? " met-totaal" : "") }, naam,
        meerdere
          ? volg(el("p", { class: "rij-totaal" }), (n) => { n.textContent = R.alsEuro(R.somDelen(kost.delen)); })
          : bedragVeld({ label: `Bedrag ${kost.naam}`, negatief: true, lees: () => kost.delen[0], schrijf: (c) => { kost.delen[0] = c; } })),
      ...(kost.info ? [el("p", { class: "rij-info" }, kost.info)] : []),
      el("div", { class: "rij-onder" },
        keuze(kost),
        el("button", {
          type: "button", class: "tekstknop", "aria-expanded": String(open),
          onclick: () => { if (open) opengeklapt.delete(kost.id); else opengeklapt.add(kost.id); teken(); },
        }, open ? "Sluiten" : meerdere ? `${kost.delen.length} deelbedragen` : "Aanpassen"),
        schakel || ""));
    if (open) rij.append(kostDetails(kost));
    return rij;
  }

  function kostGroep(titel, uitleg, soort, extra) {
    const klasse = `lijst-${soort}`;
    return el("section", { class: "groep" },
      el("div", {}, el("h2", {}, titel), uitleg && el("p", { class: "uitleg" }, uitleg)),
      el("ul", { class: `groep ${klasse}` }, maand().kosten.filter((k) => k.soort === soort).map(kostRij)),
      extra,
      el("button", {
        type: "button", class: "knop gestreept breed",
        onclick: () => {
          maand().kosten.push({ id: R.nieuwId(), naam: "", delen: [null], wie: "samen", soort, aan: true, info: "" });
          gewijzigd(true);
          focusLaatste(`.${klasse} .rij:last-child .naam`);
        },
      }, "+ Kost toevoegen"));
  }

  function tekenKosten() {
    const m = maand();
    const visaRegel = el("div", { class: "rij rij-auto" },
      el("div", { class: "rij-boven met-totaal" }, el("strong", {}, "Visa-afrekening"),
        volg(el("p", { class: "rij-totaal" }), (n, r) => { n.textContent = R.alsEuro(r.visa.totaal); })),
      el("div", { class: "rij-onder" },
        el("div", { class: "personen" },
          volg(el("span", { class: "kleur-a" }), (n, r) => { n.textContent = `A ${R.alsEuro(r.visa.A)}`; }),
          volg(el("span", { class: "kleur-t" }), (n, r) => { n.textContent = `T ${R.alsEuro(r.visa.T)}`; })),
        el("a", { class: "tekstknop", href: "#visa" }, "Naar Visa")),
      el("p", { class: "rij-info" }, "Gezamenlijk deel afgerond, persoonlijke aankopen exact."));

    const regel = (naam, veld) => el("tr", {}, el("th", { scope: "row" }, naam),
      ["A", "T"].map((p) => volg(el("td"), (n, r) => { n.textContent = R.alsEuro(r[p][veld]); })));

    return [
      el("div", {}, el("h1", {}, "Kostenrekening"),
        el("p", { class: "uitleg" }, "Samen wordt opgeteld, naar boven afgerond en in twee gedeeld. Een kost voor A of T wordt niet afgerond.")),
      kostGroep("Elke maand", "", "vast", visaRegel),
      kostGroep("Soms", "Zet aan wat deze maand meetelt.", "soms"),
      el("section", { class: "groep" },
        el("h2", {}, "Boodschappenrekening"),
        el("div", { class: "paneel groep" }, ["A", "T"].map((p) => bedragVeld({
          label: `Persoon ${p} stort`, zichtbaar: true, lees: () => m.boodschappen[p], schrijf: (c) => { m.boodschappen[p] = c; },
        })))),
      el("section", { class: "groep" },
        el("h2", {}, "Zo is het berekend"),
        el("div", { class: "paneel uitleglijst" }, el("table", {},
          el("thead", {}, el("tr", {}, el("th", {}, el("span", {}, "")), el("th", { scope: "col", class: "kleur-a" }, "Persoon A"), el("th", { scope: "col", class: "kleur-t" }, "Persoon T"))),
          el("tbody", {}, regel("Helft van samen", "samen"), regel("Eigen kosten", "eigen"), regel("Visa", "visa"), regel("Kostenrekening", "totaal"))),
          volg(el("p"), (n, r) => { n.textContent = afrondTekst(r.samen); }),
          el("p", {}, "Eigen kosten zijn exact tot op de cent."),
          el("p", {}, "Dit is zonder de boodschappen. Die stort elk apart naar de boodschappenrekening."))),
      uitkomst("op kostenrekening", (r, p) => r[p].totaal),
    ];
  }

  // ---------- Scherm 4: loon van persoon T ----------

  function tekenLoon() {
    const m = maand();
    const regel = (teken, titel, uitleg, inhoud, klasse = "") => el("div", { class: klasse },
      el("span", { class: "teken" }, teken), el("div", {}, titel, uitleg && el("small", {}, uitleg)), inhoud);

    const eindTitel = volg(el("strong"), (n, r) => {
      n.textContent = r.persoonlijk && r.persoonlijk.nog < 0 ? "Terug naar kostenrekening" : "Nog te storten naar persoonlijke rekening";
    });
    const eindBedrag = volg(el("span", { class: "auto" }), (n, r) => {
      n.textContent = r.persoonlijk ? R.alsEuro(Math.abs(r.persoonlijk.nog)) : "–";
    });
    const uitleg = volg(el("p", { role: "status" }), (n, r) => {
      const p = r.persoonlijk;
      let tekst = "";
      if (!p) tekst = "Vul het loon in om te zien wat er overblijft.";
      else if (p.over < 0) tekst = `Het loon volstaat niet: er is ${R.alsEuro(-p.over)} te weinig voor de kosten en de boodschappen.`;
      else if (p.nog < 0) tekst = `Er is ${R.alsEuro(-p.nog)} te veel naar de persoonlijke rekening gestort. Stort dat terug naar de kostenrekening.`;
      n.textContent = tekst;
      n.hidden = tekst === "";
      n.className = p ? "status let-op" : "status";
    });

    return [
      el("div", {}, el("h1", {}, "Persoonlijke rekening van T"),
        el("p", { class: "uitleg" }, "Het loon komt toe op de kostenrekening. Dit is wat ervan naar je persoonlijke rekening mag, exact tot op de cent.")),
      el("section", { class: "paneel som" },
        regel("", "Loonbedrag", "", bedragVeld({ label: "Loonbedrag", lees: () => m.loon, schrijf: (c) => { m.loon = c; } })),
        regel("−", "Te storten naar kostenrekening", "automatisch: helft van samen (afgerond) + eigen kosten (exact)",
          volg(el("span", { class: "auto" }), (n, r) => { n.textContent = R.alsEuro(r.T.totaal); })),
        regel("−", "Te storten naar boodschappen\u00adrekening", "",
          bedragVeld({ label: "Te storten naar boodschappenrekening", lees: () => m.boodschappen.T, schrijf: (c) => { m.boodschappen.T = c; } })),
        regel("−", "Reeds gestort naar persoonlijke rekening", "",
          bedragVeld({ label: "Reeds gestort naar persoonlijke rekening", lees: () => m.reeds, schrijf: (c) => { m.reeds = c; } })),
        el("div", { class: "einde" }, el("span", { class: "teken" }, "="), eindTitel, eindBedrag)),
      uitleg,
    ];
  }

  // ---------- Scherm 5: alle maanden ----------

  const WIE_NAAM = { samen: "Samen", A: "A", T: "T" };

  function maandKaart(sleutel, laatste) {
    const m = staat.maanden[sleutel];
    const r = R.bereken(m);
    const bedrag = (c) => (c === null ? "–" : R.alsEuro(c));
    const regel = (naam, a, t) => el("tr", {}, el("th", { scope: "row" }, naam), el("td", {}, a), el("td", {}, t));
    const post = (naam, wie, cent) => el("li", {},
      el("span", {}, naam || "Zonder naam"),
      el("span", { class: "wie " + (wie === "samen" ? "" : `kleur-${wie.toLowerCase()}`) }, WIE_NAAM[wie]),
      el("span", { class: "bedrag" }, bedrag(cent)));

    const kosten = m.kosten.filter(R.teltMee).map((k) =>
      post(k.naam, k.wie, k.delen.every((d) => d === null) ? null : R.somDelen(k.delen)));
    const visa = m.visa.items.map((i) => post(i.naam, i.wie, i.cent));
    if (r.visa.onverdeeld > 0) visa.push(post("Nog niet verdeeld", "samen", r.visa.onverdeeld));

    return el("li", { class: "paneel maandkaart" },
      el("div", { class: "maandkaart-kop" },
        el("h2", {}, maandNaam(sleutel)),
        sleutel === laatste && el("span", { class: "label" }, "Nieuwste maand")),
      el("table", {},
        el("thead", {}, el("tr", {}, el("th", {}, el("span", {}, "")),
          el("th", { scope: "col", class: "kleur-a" }, "Persoon A"), el("th", { scope: "col", class: "kleur-t" }, "Persoon T"))),
        el("tbody", { class: "zonder-totaal" },
          regel("Kostenrekening", bedrag(r.A.totaal), bedrag(r.T.totaal)),
          regel("Boodschappen", bedrag(m.boodschappen.A), bedrag(m.boodschappen.T)),
          regel("Loon", "", bedrag(m.loon)),
          regel("Persoonlijke rekening", "", r.persoonlijk ? bedrag(r.persoonlijk.over) : "–"))),
      el("p", { class: "uitleg" }, `Kosten ${R.alsEuro(r.kosten)}` + (r.extra > 0 ? ` + afronding ${R.alsEuro(r.extra)} = ${R.alsEuro(r.totaal)}` : "")),
      el("details", { class: "posten" },
        el("summary", {}, "Toon alle kosten"),
        el("ul", {}, kosten),
        el("h3", {}, "Visa-afrekening"),
        visa.length ? el("ul", {}, visa) : el("p", { class: "uitleg" }, m.visa.totaal === null ? "Niet ingevuld." : "Geen bedragen.")),
      el("button", {
        type: "button", class: "knop breed",
        onclick: () => { staat.actief = sleutel; bewaar(); location.hash = "overzicht"; },
      }, `Open ${maandNaam(sleutel)}`));
  }

  function tekenMaanden() {
    const s = maandSleutels();
    const laatste = s.at(-1);
    return [
      el("div", {}, el("h1", {}, "Alle maanden"),
        el("p", { class: "uitleg" }, s.length > 1
          ? "De nieuwste maand staat bovenaan. Open een maand om ze na te kijken of te verbeteren."
          : `Er zijn nog geen vorige maanden. Start je bovenaan ${maandNaam(R.volgendeMaand(laatste, 1))}, dan blijft ${maandNaam(laatste)} hier staan.`)),
      el("ul", { class: "groep" }, [...s].reverse().map((x) => maandKaart(x, laatste))),
    ];
  }

  // Wie in een oude maand zit, moet dat op elk invulscherm zien.
  function oudeMaandBalk() {
    const laatste = maandSleutels().at(-1);
    if (staat.actief === laatste || scherm() === "maanden") return null;
    return el("div", { class: "status let-op oude-maand" },
      el("span", {}, "Vorige maand"),
      el("button", { type: "button", class: "tekstknop", onclick: () => naarMaand(laatste) }, `Naar ${maandNaam(laatste)}`));
  }

  // ---------- Delen en backup ----------

  async function deel() {
    const m = maand();
    const r = R.bereken(m);
    const boodschappen = (p) => (m.boodschappen[p] === null ? "nog in te vullen" : R.alsEuro(m.boodschappen[p]));
    const open = R.aandachtspunten(m, r).filter((p) => p.scherm !== "loon").map((p) => `- ${p.tekst}`);
    const tekst = [
      `Vaste kosten ${maandNaam(staat.actief)}`, "",
      "Persoon A", `- Kostenrekening: ${R.alsEuro(r.A.totaal)}`, `- Boodschappenrekening: ${boodschappen("A")}`, "",
      "Persoon T", `- Kostenrekening: ${R.alsEuro(r.T.totaal)}`, `- Boodschappenrekening: ${boodschappen("T")}`, "",
      `Totaal kostenrekening: ${R.alsEuro(r.totaal)}`,
      ...(r.extra > 0 ? [`(kosten ${R.alsEuro(r.kosten)} + afronding ${R.alsEuro(r.extra)})`] : []),
      ...(open.length ? ["", "Nog na te kijken:", ...open] : []),
    ].join("\n");
    if (navigator.share) {
      try { await navigator.share({ text: tekst }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    try { await navigator.clipboard.writeText(tekst); meld("Overzicht gekopieerd. Plak het in een bericht."); } catch { meld("Delen lukt niet in deze browser."); }
  }

  function backupMaken() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(staat, null, 2)], { type: "application/json" }));
    el("a", { href: url, download: `vaste-kosten-backup-${new Date().toLocaleDateString("sv-SE")}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  $("backupBestand").addEventListener("change", async (e) => {
    const bestand = e.target.files[0];
    e.target.value = "";
    if (!bestand) return;
    let nieuw;
    try { nieuw = R.controleer(JSON.parse(await bestand.text())); } catch {
      meld("Dit is geen bruikbare backup van deze app. Er is niets gewijzigd.");
      return;
    }
    const gedeeld = koppeling ? " Ook de andere gekoppelde toestellen krijgen dan deze gegevens." : "";
    vraag("Backup terugzetten?", `Dit vervangt alles wat nu in de app staat door ${bestand.name}.${gedeeld}`, "Terugzetten", () => {
      metHerstel("Backup teruggezet", () => { staat = nieuw; opengeklapt.clear(); });
    });
  });

  // ---------- Samen gebruiken: delen via een privé-repository ----------

  const SYNC_TEKST = {
    bezig: "Bezig met ophalen…",
    uitgesteld: "Er zijn nieuwe gegevens. Ze verschijnen zodra je klaar bent met typen.",
    offline: "Geen internet. Wijzigingen worden later gedeeld.",
    druk: "GitHub antwoordt even niet. De app probeert het straks opnieuw.",
    token: "De token werkt niet (meer). Koppel opnieuw met een geldige token.",
    rechten: "De token mag de gegevens niet lezen of schrijven. Geef hem op GitHub bij Contents de toegang Read and write.",
    repo: "Repository niet gevonden. Kijk de naam na, en of de token er toegang toe heeft.",
    openbaar: "Deze repository is openbaar, dus iedereen zou jullie bedragen kunnen zien. Maak ze op GitHub eerst privé.",
    bestand: "Het gedeelde bestand is onleesbaar. De app heeft niets overschreven.",
  };
  const VANZELF = ["bezig", "uitgesteld", "offline", "druk"];

  let koppeling = laadKoppeling();
  let motor = null;
  let syncStatus = { soort: koppeling ? "bezig" : "uit", tijd: null };
  let syncBezig = false;
  let syncOpnieuw = false;
  let syncKlok = 0;

  function laadKoppeling() {
    try {
      const k = JSON.parse(localStorage.getItem(KOPPEL_SLEUTEL));
      return k && typeof k.repo === "string" && typeof k.token === "string" ? k : null;
    } catch { return null; }
  }

  function bewaarKoppeling() {
    try {
      if (koppeling) localStorage.setItem(KOPPEL_SLEUTEL, JSON.stringify(koppeling));
      else localStorage.removeItem(KOPPEL_SLEUTEL);
    } catch { bewaarFout = true; }
  }

  const maakOpslag = (k) => S.maakOpslag({ repo: k.repo, token: k.token, fetch: (...a) => window.fetch(...a) });

  // Een veld waarin getypt wordt, mag niet onder de vingers vervangen worden.
  const typt = () => Boolean(document.activeElement && document.activeElement.matches("#scherm input[type=text]"));

  function maakMotor(k) {
    const opslag = maakOpslag(k);
    let gecontroleerd = false;
    const ronde = S.maakSync({
      opslag,
      reken: R,
      lokaal: {
        lees: () => R.controleer(JSON.parse(JSON.stringify(staat))).maanden,
        magToepassen: () => koppeling === k && !typt() && !$("venster").open,
        pasToe: (maanden) => {
          staat = R.controleer({ ...staat, maanden });
          bewaarLokaal();
          const hoogte = window.scrollY;
          teken();
          window.scrollTo(0, hoogte);
        },
      },
      merk: {
        lees: () => ({ basis: k.basis || null, revisie: k.revisie || 0 }),
        bewaar: (m) => { if (koppeling === k) { Object.assign(k, m); bewaarKoppeling(); } },
      },
    });
    return async () => {
      if (!gecontroleerd) { await opslag.controleer(); gecontroleerd = true; }
      return ronde();
    };
  }

  function planSync(ms) {
    if (!koppeling) return;
    clearTimeout(syncKlok);
    syncKlok = setTimeout(synchroniseer, ms);
  }

  async function synchroniseer() {
    clearTimeout(syncKlok);
    if (!koppeling) return;
    if (syncBezig) { syncOpnieuw = true; return; }
    syncBezig = true;
    const k = koppeling;
    if (!motor) motor = maakMotor(k);
    let status;
    try {
      const uitslag = await motor();
      status = uitslag === "klaar" ? { soort: "ok", tijd: new Date() } : { ...syncStatus, soort: "uitgesteld" };
    } catch (e) {
      status = { ...syncStatus, soort: e instanceof S.SyncFout ? e.soort : "druk" };
    }
    syncBezig = false;
    if (koppeling === k) { syncStatus = status; toonSync(); }
    if (syncOpnieuw) { syncOpnieuw = false; planSync(300); }
  }

  function syncTekst() {
    if (syncStatus.soort !== "ok") return SYNC_TEKST[syncStatus.soort];
    return `Gedeeld, bijgewerkt om ${syncStatus.tijd.toLocaleTimeString("nl-BE", { hour: "2-digit", minute: "2-digit" })}`;
  }

  function toonSync() {
    const fout = koppeling && syncStatus.soort !== "ok" && !VANZELF.includes(syncStatus.soort);
    const kort = { ok: syncTekst, bezig: () => "Ophalen…", uitgesteld: () => "Nieuwe gegevens klaar", offline: () => "Geen internet", druk: () => "Even niet bereikbaar" };
    $("syncRegel").hidden = !koppeling;
    $("syncRegel").classList.toggle("fout-kort", Boolean(fout));
    $("syncRegel").textContent = !koppeling ? "" : fout ? "Delen lukt niet, zie Overzicht" : kort[syncStatus.soort]();
    const n = $("syncStatus");
    if (n) { n.textContent = syncTekst(); n.className = fout ? "status let-op" : "uitleg"; }
  }

  function deelPaneel() {
    const knop = (tekst, actie) => el("button", { type: "button", class: "knop", onclick: actie }, tekst);
    if (!koppeling) {
      return el("section", { class: "paneel groep" },
        el("h2", {}, "Samen gebruiken"),
        el("p", { class: "uitleg" }, "Nu staat alles enkel op dit toestel. Koppel beide toestellen en jullie zien altijd dezelfde gegevens."),
        el("button", { type: "button", class: "knop vol", onclick: openKoppelen }, "Dit toestel koppelen"));
    }
    return el("section", { class: "paneel groep" },
      el("h2", {}, "Samen gebruiken"),
      el("p", { id: "syncStatus", class: "uitleg", role: "status" }, syncTekst()),
      el("div", { class: "beheer" }, knop("Nu bijwerken", synchroniseer),
        knop("Ontkoppelen", () => vraag("Dit toestel ontkoppelen?", "De gegevens blijven op dit toestel staan, maar worden niet meer gedeeld. De token wordt van dit toestel gewist.", "Ontkoppelen", ontkoppel))));
  }

  function ontkoppel() {
    koppeling = null;
    motor = null;
    clearTimeout(syncKlok);
    syncStatus = { soort: "uit", tijd: null };
    bewaarKoppeling();
    teken();
    toonSync();
  }

  function koppel(k) {
    koppeling = k;
    motor = null;
    syncStatus = { soort: "bezig", tijd: null };
    bewaarKoppeling();
    teken();
    toonSync();
    synchroniseer();
  }

  function openKoppelen() {
    const gastheer = location.hostname;
    $("koppelRepo").value = gastheer.endsWith(".github.io") ? `${gastheer.split(".")[0]}/vaste-kosten-data` : "";
    $("koppelToken").value = "";
    $("koppelFout").hidden = true;
    $("koppelVenster").showModal();
  }

  $("koppelNee").addEventListener("click", () => $("koppelVenster").close());
  $("koppelJa").addEventListener("click", async () => {
    const repo = $("koppelRepo").value.trim().replace(/^https:\/\/github\.com\//i, "").replace(/(\.git)?\/?$/, "");
    const token = $("koppelToken").value.trim();
    const mislukt = (tekst) => { $("koppelFout").textContent = tekst; $("koppelFout").hidden = false; };
    if (!/^[a-z\d-]{1,39}\/[\w.-]{1,100}$/i.test(repo)) return mislukt("Schrijf de repository als naam/repository, bijvoorbeeld jouwnaam/vaste-kosten-data.");
    if (!/^[\w-]{20,300}$/.test(token)) return mislukt("Plak de volledige token. Hij begint met github_pat_.");

    $("koppelJa").disabled = true;
    $("koppelFout").hidden = true;
    let extern;
    try {
      const opslag = maakOpslag({ repo, token });
      await opslag.controleer();
      extern = await opslag.lees();
      if (extern) extern.maanden = R.controleer({ ...extern.data, actief: null }).maanden;
    } catch (e) {
      return mislukt(SYNC_TEKST[e instanceof S.SyncFout ? e.soort : "bestand"]);
    } finally { $("koppelJa").disabled = false; }

    $("koppelToken").value = "";
    $("koppelVenster").close();
    if (!extern) return koppel({ repo, token, basis: null, revisie: 0 });

    const vat = (maanden) => {
      const laatste = Object.keys(maanden).sort().at(-1);
      return `${maandNaam(laatste)}, kosten ${R.alsEuro(R.bereken(maanden[laatste]).kosten)}`;
    };
    vraag("Er staan al gedeelde gegevens klaar",
      `Gedeeld: ${vat(extern.maanden)}. Op dit toestel: ${vat(staat.maanden)}. Welke wil je op alle toestellen gebruiken? De andere worden vervangen.`,
      "Gedeelde gebruiken", () => koppel({ repo, token, basis: null, revisie: 0 }),
      { tekst: "Die van dit toestel", actie: () => koppel({ repo, token, basis: extern.maanden, revisie: extern.data.revisie || 0 }) });
  });

  document.addEventListener("visibilitychange", () => {
    // Bij het sluiten eerst het open veld afronden, zodat de laatste invoer meegaat.
    if (document.hidden && typt()) document.activeElement.blur();
    synchroniseer();
  });
  window.addEventListener("online", synchroniseer);
  $("scherm").addEventListener("focusout", () => { if (syncStatus.soort === "uitgesteld") planSync(300); });
  setInterval(() => { if (!document.hidden) synchroniseer(); }, 30000);

  // ---------- Maanden ----------

  function naarMaand(sleutel) { staat.actief = sleutel; gewijzigd(true); }

  function startVolgendeMaand() {
    const vorige = maandSleutels().at(-1);
    const nieuw = R.volgendeMaand(vorige, 1);
    metHerstel(`${maandNaam(nieuw)} gestart met de vaste kosten van ${maandNaam(vorige)}`, () => {
      staat.maanden[nieuw] = R.nieuweMaand(staat.maanden[vorige]);
      staat.actief = nieuw;
    });
  }

  $("vorigeMaand").addEventListener("click", () => {
    const s = maandSleutels();
    const i = s.indexOf(staat.actief);
    if (i > 0) naarMaand(s[i - 1]);
  });
  $("volgendeMaand").addEventListener("click", () => {
    const s = maandSleutels();
    const i = s.indexOf(staat.actief);
    if (i < s.length - 1) naarMaand(s[i + 1]);
    else startVolgendeMaand();
  });

  function tekenKop() {
    const s = maandSleutels();
    const laatste = s.at(-1) === staat.actief;
    const volgende = R.volgendeMaand(staat.actief, 1);
    $("maandNaam").textContent = maandNaam(staat.actief);
    $("vorigeMaand").disabled = s[0] === staat.actief;
    $("volgendeMaand").textContent = laatste ? `+ ${maandNaam(volgende, true)}` : "›";
    $("volgendeMaand").classList.toggle("nieuw", laatste);
    $("volgendeMaand").setAttribute("aria-label", laatste ? `Start ${maandNaam(volgende)}` : "Volgende maand");
  }

  // ---------- Tekenen ----------

  function focusLaatste(selector) {
    const n = document.querySelector(selector);
    if (n) { n.focus(); n.scrollIntoView({ block: "center" }); }
  }

  function teken() {
    live = [];
    const s = scherm();
    const inhoud = { overzicht: tekenOverzicht, visa: tekenVisa, kosten: tekenKosten, loon: tekenLoon, maanden: tekenMaanden }[s]();
    $("scherm").replaceChildren(...[oudeMaandBalk(), ...inhoud].filter(Boolean));
    ververs();
    tekenKop();
    toonSync();
    for (const a of document.querySelectorAll(".tabs a")) {
      if (a.dataset.scherm === s) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    }
  }

  window.addEventListener("hashchange", () => { verbergMelding(); teken(); window.scrollTo(0, 0); $("scherm").focus({ preventScroll: true }); });
  // Staat de app nog in een ander tabblad open, dan niet met oude gegevens verder werken.
  window.addEventListener("storage", (e) => {
    if (e.key === SLEUTEL) { staat = laad(); teken(); }
    if (e.key === KOPPEL_SLEUTEL) { koppeling = laadKoppeling(); motor = null; teken(); toonSync(); planSync(300); }
  });

  // ---------- Installeren en offline ----------

  async function installeer() {
    const v = installVraag;
    installVraag = null;
    if (v) { v.prompt(); await v.userChoice; }
    teken();
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    installVraag = e;
    if (scherm() === "overzicht") teken();
  });
  window.addEventListener("appinstalled", () => { installVraag = null; teken(); });

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  teken();
  toonSync();
  synchroniseer();
})();
