# RelativMap v9.2 — Atlas Geographical Data Attribution & Provenance

All Atlas geographical reference datasets are bundled locally for 100% offline use inside the RelativMap PWA & Android APK. The editable user anchor store (`data/gazetteer.json`, `30` entries) remains completely separate from read-only global datasets.

---

## Stage 5: `data/atlas-countries.json` (`253` entries, `152.9 KB`)

- **Coverage:** `193` UN Member States + `1` UN non-member observer state (`Vatican City`) = `194` sovereign countries, `51` dependent/overseas territories, and `8` special/disputed geographic entities (`Antarctica`, `Kosovo`, `Northern Cyprus`, `Palestine`, `Siachen Glacier`, `Somaliland`, `Taiwan`, `Western Sahara`).
- **TopoJSON Linkage:** `177/177` (`100%`) features matched in `data/countries-110m.json`; `240/241` (`99.6%`) features matched in `data/countries-50m.json` (only uninhabited reef `Ashmore and Cartier Is.` shares ISO numeric `036` with Australia in Natural Earth 50m).
- **Capital Coordinates:** `248` entries carry capital names; `245` carry verified GeoNames `PPLC` `(lat, lon)` coordinates (`3` tiny/disputed territories with `< 15,000` capital population left explicitly `null` rather than guessed).

| Source Dataset | Organization / Maintainer | Source URL | License | Fields Used |
| :--- | :--- | :--- | :--- | :--- |
| GeoNames `countryInfo.txt` | GeoNames | `https://download.geonames.org/export/dump/countryInfo.txt` | `CC BY 4.0` (`creativecommons.org/licenses/by/4.0`) | ISO-A2/A3/Numeric, country name, capital name, area (`km²`), population, continent, currency |
| GeoNames `cities15000.txt` | GeoNames | `https://download.geonames.org/export/dump/cities15000.zip` | `CC BY 4.0` | Verified political capital (`PPLC`) latitude, longitude, and capital IANA timezone |
| GeoNames `timeZones.txt` | GeoNames | `https://download.geonames.org/export/dump/timeZones.txt` | `CC BY 4.0` | UTC offset lists per country/territory |
| `mledoze/countries` | Mohammed Le Doze & contributors | `https://github.com/mledoze/countries` | `ODbL / MIT` | Official state names, `independent`, UN membership (`membership.un`), region, subregion, centroid `latlng` |
| Natural Earth 110m/50m (`world-atlas`) | Natural Earth | `https://www.naturalearthdata.com/` | `Public Domain` | Polygon feature names (`topoName110m`, `topoName50m`) and un-ID'd boundary labels (`Somaliland`, `N. Cyprus`, `Siachen Glacier`) |

### Neutrality & Disputed Political Status Policy
Every `territory` and `special` entry carries a concise, neutral `statusNote` distinguishing sovereign UN member states, observer states, dependent territories, international treaty zones (Antarctica), and disputed polities/borders. RelativMap does not present disputed political boundaries or sovereignty claims as universally agreed.

---

## Stage 6: `data/atlas-cities.json` (`950` entries, `249.8 KB`)

- **Coverage:** `950` major global cities across **`240` countries/territories**, including **`239` political capitals (`PPLC`)**, **`945/950`** with verified GeoNames DEM elevations (`5` coastal/unrated left explicitly `null`).
- **3-Tier Zoom-LOD Classification:** Tier 1 (`170` megacities `>= 3M` & major capitals `>= 1.5M`), Tier 2 (`530` remaining capitals & `>= 1M` hubs), Tier 3 (`250` regional cities).
- **Source & License:** GeoNames `cities15000.txt` (`CC BY 4.0`, `https://download.geonames.org/export/dump/cities15000.zip`).
- **Population Note:** Figures represent GeoNames **city-proper** administrative populations rather than metro-area totals, so rankings reflect administrative boundaries (e.g., Chongqing, Shanghai, Chengdu, Beijing).

---

## Stage 8: `data/atlas-jharkhand.json` (`24` districts, `256` towns, `99.4 KB`)

- **Coverage:** All **`24` official districts** across all `5` divisions (`Kolhan`, `North Chotanagpur`, `South Chotanagpur`, `Santhal Pargana`, `Palamu`), **`24/24` District Headquarters**, and **`256` GeoNames-verified towns/settlements** (`240` with GeoNames population, `256/256` with DEM elevation).
- **Source & License:** GeoNames `IN.txt` (`admin1 = 38 Jharkhand`) and `admin2Codes.txt` (`CC BY 4.0`, `https://download.geonames.org/export/dump/IN.zip`).
- **Regional Display Aliases:** Preserves canonical regional spellings alongside GeoNames source labels via `altName` (`Adityapur` / `Bhetia`, `Medininagar` / `Daltonganj`, `Koderma` / `Kodarma`, `Seraikela` / `Saraikela`, `Ghatsila` / `Ghatshila`, `Mushabani` / `Musabani`, `Jhumri Telaiya` / `Jhumri Tilaiya`).
- **Editable Gazetteer:** `data/gazetteer.json` (`30` anchors, incl. Jamshedpur, Ranchi, Dhanbad) remains completely untouched.
