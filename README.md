# Vaste kosten

Een rekenhulp voor twee personen met een gezamenlijke kostenrekening. Je ziet in één oogopslag wie wat naar welke rekening moet storten.

## Wat doet de app

- **Overzicht:** per persoon de bedragen voor de kostenrekening, de boodschappenrekening en (voor T) de persoonlijke rekening. Bovenaan staat wat nog ontbreekt of niet klopt.
- **Visa:** vul het totaal van de afrekening in en daaronder elk bedrag apart, telkens voor samen, A of T.
- **Kosten:** alle vaste en occasionele kosten, telkens voor samen, A of T. Het deel van Visa komt er vanzelf bij.
- **Loon T:** wat er na de kosten en de boodschappen nog naar de persoonlijke rekening mag.
- **Maanden:** een overzicht van alle maanden, met per maand wie wat stortte en alle kosten.

## Zo wordt er gerekend

- **Samen** wordt opgeteld, naar boven afgerond op een even bedrag in hele euro's en in twee gelijke helften gedeeld. Dat gebeurt één keer voor de kosten en één keer voor het gezamenlijke deel van Visa.
- Wat door de afronding extra gestort wordt, blijft als reserve op de kostenrekening staan.
- **A** of **T** betaalt het bedrag volledig zelf, exact tot op de cent. Ook de berekening van het loon is exact.
- Is de Visa-afrekening nog niet volledig verdeeld, dan telt de rest voorlopig als samen en meldt de app dat.

- De boodschappen zitten niet in het bedrag voor de kostenrekening. Die stort elk apart naar de boodschappenrekening.

## Een nieuwe maand

Tik rechtsboven op **+ (maand)**. De vaste kosten en de bedragen voor de boodschappen lopen door. Visa, loon en reeds gestort beginnen leeg, en de kosten onder **Soms** staan uit. Vorige maanden blijven bewaard.

## Installeren op je telefoon

**Android:** open de link in Chrome en tik op **Installeer als app**. Zie je die knop niet, tik dan op het menu (⋮) en kies **App installeren** of **Toevoegen aan startscherm**.

**iPhone:** open de link in Safari, tik op de deelknop en kies **Zet op beginscherm**.

## Samen gebruiken op meerdere toestellen

De app bewaart de gedeelde gegevens in een aparte **privé**-repository op GitHub. Een openbare repository wordt geweigerd.

1. Maak op GitHub een nieuwe repository, bijvoorbeeld `vaste-kosten-data`. Kies **Private** en vink **Add a README file** aan.
2. Open in de app **Overzicht › Dit toestel koppelen** en tik op **Nog geen token? Maak er een op GitHub**.
3. Kies bij **Repository access** voor **Only select repositories** en selecteer enkel die privé-repository. Bij **Permissions** moet **Contents** op **Read and write** staan. Klik op **Generate token** en kopieer de token.
4. Plak de token in de app en tik op **Koppelen**. Begin met het toestel waar de juiste gegevens op staan.
5. Doe hetzelfde op het andere toestel, met dezelfde repository en token.

Wijzigingen komen binnen een halve minuut op het andere toestel, of meteen als je de app opent. Zonder internet kun je gewoon verder werken: alles wordt later gedeeld. Wijzigen jullie tegelijk hetzelfde veld, dan telt de laatste wijziging. Op GitHub vind je in de geschiedenis van `vaste-kosten.json` elke vorige versie terug.

De token geeft toegang tot jullie gegevens. Behandel hem als een wachtwoord en zet hem nooit in een repository. Toestel kwijt? Verwijder de token op GitHub en maak een nieuwe.

## Privacy

In deze code staan geen bedragen. Alles wat je invult blijft op je eigen toestel, tenzij je het toestel koppelt: dan staat het ook in je eigen privé-repository. De app stuurt nergens anders iets naartoe. Zet een backup nooit in deze openbare repository.
