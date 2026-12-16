# Vendored Offline Assets

All third-party assets are self-hosted locally in `vendor/` and `data/` with zero runtime CDN requests.

| File | Package & Version | Source | License | SHA-256 |
| :--- | :--- | :--- | :--- | :--- |
| `data/countries-110m.json` | `world-atlas@2` (Natural Earth 1:110m, 177 features) | jsDelivr (`npm/world-atlas@2/countries-110m.json`) | ISC / Public Domain (Natural Earth) | `2516c915867c7baf18ddec727aec46c315541a07cfb3d79a6559b05d5e94eee8` |
| `data/countries-50m.json` *(optional lazy pack)* | `world-atlas@2` (Natural Earth 1:50m, 241 features) | jsDelivr (`npm/world-atlas@2/countries-50m.json`) | ISC / Public Domain (Natural Earth) | `04342cdc1e3016bcd7db1630de95684d67b79fe3c8c460321e87aef469502394` |
| `vendor/d3-array.min.js` | `d3-array@3` | jsDelivr (`npm/d3-array@3/dist/d3-array.min.js`) | ISC | `468f7b9ed38d6322083da4d5ae9fa57d47784f964f16dcff96e413d16cc8f9d9` |
| `vendor/d3-geo.min.js` | `d3-geo@3.1.2` | jsDelivr (`npm/d3-geo@3/dist/d3-geo.min.js`) | ISC | `1ea4c9608d0998f6468df3ab313c473bebbe81ba2c542a456b49db90e3672f89` |
| `vendor/topojson-client.min.js` | `topojson-client@3.1.0` | jsDelivr (`npm/topojson-client@3/dist/topojson-client.min.js`) | ISC | `25cd02ae486cc5063e0215a4e4cfb15de83700c87ac48bac4d57dc6aaf3ebb89` |

Measured offline sizes:
- `data/countries-110m.json`: ~106 KB raw (~39 KB gzipped)
- `vendor/*.min.js` combined: ~60 KB raw (~21 KB gzipped)
