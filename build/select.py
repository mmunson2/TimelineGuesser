# -*- coding: utf-8 -*-
"""Split build/candidates.csv into one worklist per century, by quota.

    python3 build/select.py

Writes build/worklist/<century>.csv (0500.csv ... 1400.csv, which also
takes 1500; 1500.csv takes 1501-1600): that century's candidates in Europe (or with no known place),
best first, in three families with a quota each:

  people    births, deaths, accessions                  PEOPLE_SHARE
  conflict  battles, sieges, wars, revolts              CONFLICT_SHARE
  other     treaties, councils, foundings, works, buildings, disasters, ...

Each family lists BACKUP times its quota, so a researcher can pass over a
candidate that will not make a good event (a vague date, a non-event, a
near-duplicate) and still fill the quota. The `quota` column says how many
of the family the century needs. Where a family runs short - "other" in the
early centuries - the researcher adds events by hand.

No person takes more than PER_PERSON slots: their best events only.
"""
import csv
import os
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
CANDIDATES = os.path.join(HERE, "candidates.csv")
OUT = os.path.join(HERE, "worklist")

# Events each century's file should end up with: 2,280 in all.
CENTURY_QUOTA = {500: 120, 600: 120, 700: 130, 800: 170, 900: 180,
                 1000: 220, 1100: 240, 1200: 260, 1300: 280, 1400: 280,
                 1500: 280}
PEOPLE_SHARE = 0.45
CONFLICT_SHARE = 0.25
BACKUP = 2.0
PER_PERSON = 2
FAMILY = {"birth": "people", "death": "people", "accession": "people",
          "battle": "conflict", "siege": "conflict", "war": "conflict", "revolt": "conflict"}
KEEP_WHERE = {"focus", "europe", "unknown"}


def century(year):
    # 1500 stays in 1400.csv (as before the era grew); 1600 goes to 1500.csv.
    year = int(year)
    return 1400 if year == 1500 else min(year, 1599) // 100 * 100


def main():
    with open(CANDIDATES, encoding="utf-8") as f:
        rows = [r for r in csv.DictReader(f) if r["where"] in KEEP_WHERE]
    rows.sort(key=lambda r: -float(r["score"]))
    pools = defaultdict(list)
    per_person = defaultdict(int)
    for r in rows:
        fam = FAMILY.get(r["kind"], "other")
        if fam == "people":
            if per_person[r["qid"]] >= PER_PERSON:
                continue
            per_person[r["qid"]] += 1
        pools[(century(r["year"]), fam)].append(r)

    os.makedirs(OUT, exist_ok=True)
    fields = ["family", "quota", "rank", "cid", "score", "kind", "year", "date", "end", "precision",
              "circa", "name", "place", "place_qid", "lat", "lon", "country", "realm", "qid",
              "enwiki", "people", "name_fr", "name_de"]
    print("century  quota  people  conflict  other   (candidates available)")
    for c, total in CENTURY_QUOTA.items():
        quotas = {"people": round(total * PEOPLE_SHARE), "conflict": round(total * CONFLICT_SHARE)}
        quotas["other"] = total - quotas["people"] - quotas["conflict"]
        out = []
        for fam, q in quotas.items():
            for i, r in enumerate(pools[(c, fam)][:int(q * BACKUP)]):
                out.append(dict({k: r.get(k, "") for k in fields}, family=fam, quota=q, rank=i + 1))
        with open(os.path.join(OUT, "%04d.csv" % c), "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields)
            w.writeheader()
            w.writerows(out)
        print("%5d   %5d  %3d/%-4d %3d/%-4d %3d/%-4d" % (
            c, total, quotas["people"], len(pools[(c, "people")]), quotas["conflict"],
            len(pools[(c, "conflict")]), quotas["other"], len(pools[(c, "other")])))


if __name__ == "__main__":
    main()
