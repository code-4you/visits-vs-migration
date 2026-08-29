# Visits vs Migration

Which travel corridors are **pathways**, and which are just tourism?

Every corridor on Earth, colored by **migrations per 10,000 visits**
(1995–2022): cold blue = pure visiting (France–Spain: ~16 per 10k),
hot pink = migration corridor (India–UAE: ~4,000 per 10k; Bangladesh–Saudi
Arabia: essentially all migration). Circle size = corridor volume; color =
migration intensity. Click a country to isolate its corridors, or play
through the years.

**Live map: <https://code-4you.github.io/visits-vs-migration/>**

The third map of a family: [World Travel Flows](https://code-4you.github.io/world-travel-flows/)
(stays under 12 months) and [World Migration Flows](https://code-4you.github.io/world-migration-flows/)
(moves over 12 months). This map shows their *ratio* — the only encoding
that survives their 100:1 volume difference.

## Data

Merged from the sibling maps' published data:

- **Visits:** [Global Transnational Mobility Dataset 2.0](https://zenodo.org/records/18496028)
  (Recchi, Deutschmann & Vespe; CC BY 4.0) — international visitor flows by
  residence, any purpose under 12 months.
- **Migrations:** [Gaskin & Abel deep-learning estimates](https://arxiv.org/abs/2506.22821)
  — annual bilateral migration flows by previous residence.
- Neither dataset records duration of stay; the 12-month UN definition is
  the boundary between them. All values are model-based estimates.
- Corridors with essentially no recorded visits but real migration (e.g.
  Bangladesh→Saudi Arabia) display as "10,000+" intensity.
- Statistics quality is asymmetric: rich countries count both visits and
  migrants well, while corridors between weak-statistics countries lean on
  modeling. Part of why Africa runs hot on this map is that its *visits*
  data is patchiest, deflating the denominator — read hot corridors between
  weak-data countries as a sketch, not a figure.

Rebuild with `python scripts/build.py` (requires the two sibling repos
checked out alongside this one).

## Credits

- Datasets as above; basemap: [Natural Earth](https://www.naturalearthdata.com/);
  rendering: [MapLibre GL JS](https://maplibre.org/) (vendored)
- Creator: [Michael van Diermen](https://mvandiermen.com/)

Code is MIT licensed (see [LICENSE](LICENSE)).
