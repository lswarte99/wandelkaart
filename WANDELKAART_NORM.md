# Wandelkaart — Normen & Architectuur

Dit document legt de vaste opzet vast voor alle wandelroutes in de centrale Wandelkaart-hub (`https://lswarte99.github.io/wandelkaart/`). Bij het aanmaken of aanpassen van een route worden deze afspraken gevolgd als bron van waarheid.

---

## 1. Mapstructuur
Elke nieuwe wandeling krijgt een eigen map in kleine letters onder de hoofdmap `wandelkaart/`:

```text
wandelkaart/
├── index.html          # Centrale hub met tegels naar alle routes
├── wandelkaart.css     # Gedeelde styling (HUD, knoppen, markers, popups)
├── wandelkaart.js      # Gedeelde kaart-, GPS-, kompas-, afstands- en POI-logica
├── WANDELKAART_NORM.md # Dit normbestand
└── <mapnaam>/
    ├── index.html      # Dunne route-pagina (configuratie + verwijzingen)
    └── <route>.gpx     # Opgeschoond GPX-bestand
```

---

## 2. Route-pagina (`<mapnaam>/index.html`)
Elke route-pagina gebruikt de gedeelde basis en bevat **geen** eigen inline kaart-CSS of losse GPS-/kompas-JavaScript.

- **Afhankelijkheden:**
  - `https://unpkg.com/leaflet@1.9.4/dist/leaflet.css`
  - `../wandelkaart.css`
  - `https://unpkg.com/leaflet@1.9.4/dist/leaflet.js`
  - `https://unpkg.com/leaflet-rotate@0.2.8/dist/leaflet-rotate-src.js`
  - `https://unpkg.com/lucide@latest`
  - `../wandelkaart.js`
- **Vaste HTML-elementen:**
  - `<div id="map"></div>`
  - `.route-hud` met `#hudText` en `#hudWarn` (toont totale routeafstand zonder GPS-fix, en schakelt naar **resterende afstand** zodra GPS actief is)
  - `.controls` rechtsonder met `#rotateBtn` (kompasknop, standaard `.active`, met `#compassIcon`) en `#gpsBtn` (vizierknop)
  - **Geen** standaard Leaflet `+`/`-`-zoomknoppen (`zoomControl: false`)
- **Configuratie (`window.WANDELKAART_CONFIG`):**
  ```html
  <script>
    window.WANDELKAART_CONFIG = {
      gpxFile: '<route>.gpx',
      lineColor: '#7e22ce',
      center: [52.244, 5.536],
      zoom: 14
    };
  </script>
  ```
- **Basiskaart:** Classic OpenStreetMap (`https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`).
- **Routelijn:** Duidelijk contrasterende kleur zonder halo, ingesteld via `lineColor` in `WANDELKAART_CONFIG`.

---

## 3. GPX-opschoning (`<mapnaam>/<route>.gpx`)
GPX-bestanden worden teruggebracht tot het absolute minimum:

- **Header:** Alleen `version="1.1"` en `xmlns="http://www.topografix.com/GPX/1/1"` (geen Garmin-, Power-, TrackPoint- of `gpx_style`-namespaces).
- **Verwijderen:** `<metadata>`, `<extensions>`, alle hoogtegegevens (`<ele>`) bij zowel waypoints als trackpoints, en dubbele `<cmt>`-tags.
- **Behouden:**
  - Alle relevante `<wpt>`-elementen met `lat`, `lon`, `<name>`, en indien aanwezig `<desc>`, `<sym>` en `<link href="..."/>`.
  - De volledige `<trk>` met `<name>` en `<trkseg>` met alle `<trkpt lat="..." lon="..."/>` (nodig voor de routelijn en de berekening van de resterende afstand).

---

## 4. POI-iconen & Styling
De mapping van waypoints wordt centraal geregeld in `wandelkaart.js`:

- **Bankje & Picnic bank:** Beide gebruiken het groene `armchair`-icoon (consistent met o.a. het Hanzestedenpad).
- **Parkeerplaats:** Blauw parkeer-icoon (`Parking Area` / `parkeer`).
- **Horeca / restaurant:** Bestek-icoon (`utensils`).
- **Overige bijzondere punten:** Eigen categorieën (zoals `kasteel`, `liberation`/audioverhalen met `link`) via duidelijke, contrastrijke kleuren.

---

## 5. Centrale Hub (`wandelkaart/index.html`)
Elke nieuwe route wordt als tegel toegevoegd aan `.card-list`:

```html
<!-- <Naam> Kaart -->
<a href="./<mapnaam>/" class="card <mapnaam>">
  <div>
    <h2 class="card-title"><Naam></h2>
    <p class="card-desc">Korte omschrijving van de wandeling.</p>
  </div>
  <div class="arrow">&rarr;</div>
</a>
```

- De koptekstkleur (`.card.<mapnaam> .card-title`) en hover-rand (`.card.<mapnaam>:hover`) worden **expliciet** in `<style>` ingesteld met bestaande CSS-variabelen (zoals `var(--test-color)`) of een eigen variabele.
- De titelkleur op de hub staat **los** van de `lineColor` op de kaart; ze hoeven niet gelijk te zijn.

---

## 6. Startprompt voor een nieuwe route
Kopieer onderstaande tekst in een nieuw gesprek en vul de haakjes in:

```text
Nieuwe route voor de Wandelkaart-hub: [NAAM], map [mapnaam]/.
Volg de afspraken uit WANDELKAART_NORM.md:
- Gebruik de gedeelde basis (../wandelkaart.css, ../wandelkaart.js, leaflet-rotate@0.2.8 en lucide) met alleen een compacte window.WANDELKAART_CONFIG.
- Geen losse inline kaart-CSS, geen Leaflet-zoomknoppen en geen vervangende GPS-/kompas- of afstandslogica.
- Houd de GPX minimaal (geen overbodige namespaces, <metadata>, <ele> of dubbele <cmt>), behoud <wpt> en <trk>.
- Lijnkleur op de kaart: [HEX]. Hub-titelkleur: [CSS-variabele of HEX].
Lever alleen:
1. [mapnaam]/index.html
2. [mapnaam]/[bestand].gpx (opgeschoond)
3. De nieuwe tegel en CSS-regels voor wandelkaart/index.html
```