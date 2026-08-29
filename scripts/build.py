"""Merge the sibling maps' data into ratio files for Visits vs Migration.

For each year 1995-2022 (and an all-years aggregate) writes
data/ratio_<y>.json = {A: {B: [visits, migrations]}} for corridors A->B
present in either dataset above thresholds. Sources are the already-built
files of ../world-travel-flows (GTMD 2.0 visitor flows) and ../rebuild
(World Migration Flows; Gaskin & Abel residence-based estimates 1990+).
"""
import json
import os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
TRAVEL = os.path.join(HERE, "..", "..", "world-travel-flows", "data")
MIG = os.path.join(HERE, "..", "..", "rebuild", "data")
OUT = os.path.join(HERE, "..", "data")
Y0, Y1 = 1995, 2022
MIN_VISITS = 20000   # keep corridor if visits/yr above this...
MIN_MIG = 2000       # ...or migrations/yr above this (migration-heavy corridors)


def load(path):
    with open(path, encoding="utf8") as f:
        return json.load(f)


def merge(travel, mig, vmin, mmin):
    out = defaultdict(dict)
    pairs = set()
    for a in travel:
        for b in travel[a]:
            if a != b:
                pairs.add((a, b))
    for a in mig:
        for b in mig[a]:
            if a != b:
                pairs.add((a, b))
    for a, b in pairs:
        v = travel.get(a, {}).get(b, 0)
        m = mig.get(a, {}).get(b, 0)
        if v >= vmin or m >= mmin:
            out[a][b] = [round(v), round(m)]
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    agg_v = defaultdict(lambda: defaultdict(float))
    agg_m = defaultdict(lambda: defaultdict(float))
    years = 0
    for y in range(Y0, Y1 + 1):
        t = load(os.path.join(TRAVEL, f"flows_{y}_{y+1}.json"))
        g = load(os.path.join(MIG, f"flows_{y}_{y+1}.json"))
        for src, acc in ((t, agg_v), (g, agg_m)):
            for a in src:
                for b, v in src[a].items():
                    if a != b:
                        acc[a][b] += v
        out = merge(t, g, MIN_VISITS, MIN_MIG)
        path = os.path.join(OUT, f"ratio_{y}.json")
        json.dump(out, open(path, "w", encoding="utf8"), separators=(",", ":"))
        years += 1
    out = merge(agg_v, agg_m, MIN_VISITS * 10, MIN_MIG * 10)
    path = os.path.join(OUT, "ratio_all.json")
    json.dump(out, open(path, "w", encoding="utf8"), separators=(",", ":"))
    total = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT) if f.startswith("ratio"))
    print(f"wrote {years} yearly files + all-years, {total//1024} KB total")


if __name__ == "__main__":
    main()
