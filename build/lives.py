"""Draft a `life` event per person: their lifetime as a span, for the
Lifetimes user-testing mode (any guess from birth to death scores full year
marks).

    python3 build/lives.py            # or: make lives

For everyone with a birth, death or accession event in build/events/, this
writes a draft into build/events/<century>-lives.json (the century of the
birth, clamped into the era). Dates come from the person's birth / death
events, else Wikidata (build/cache/harvest_entities.json). A birth Wikidata
lacks, or gives only to the century, is estimated leniently (accession
minus ESTIMATE_ACCESSION, else death minus ESTIMATE_DEATH), marked circa and
`check: skip`, and noted with `_estimate` for a researcher to firm up.

Facts start empty, with `_pool`: every fact from the person's events, for a
researcher to turn into facts about the life (not the birth or death).
Entries already in a lives file keep their facts, dates and anything
else a researcher wrote; only new people are added. Fields starting with
`_` are working notes; the build ignores them.
"""
import collections
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_events as be  # noqa: E402

ESTIMATE_ACCESSION = 30   # years before taking a throne
ESTIMATE_DEATH = 60       # years before dying, with nothing else to go on
PREFIX = re.compile(r"^(Birth|Death) of (the )?")


def person_name(events, label):
    for e in events:
        if e["kind"] in ("death", "birth"):
            return PREFIX.sub(lambda m: m.group(2) or "", e["name"])
    return label


def year_of(date):
    return int(str(date)[:4])


def draft(qid, events, item):
    by = {e["kind"]: e for e in events}
    first = by.get("death") or by.get("birth") or by["accession"]
    item = item or {"dates": {"P569": [], "P570": []}, "label": None}
    e = {"id": "life-" + first["id"].split("-", 1)[1], "qid": qid,
         "name": "Life of " + person_name(events, item.get("label") or first["name"]),
         "kind": "life", "span": True}
    # Birth.
    born, note = None, None
    if "birth" in by:
        b = by["birth"]
        born = {"year": b["year"], "date": b.get("date"), "circa": b.get("circa"), "slack": b.get("slack")}
    else:
        wd = (item["dates"].get("P569") or [None])[0]
        if wd and wd["precision"] >= 9:
            born = {"year": wd["year"], "circa": wd["circa"], "slack": 5 if wd["circa"] else None,
                    "date": "%04d" % wd["year"] if wd["year"] >= 0 else None}
        elif wd and wd["precision"] == 8:      # a decade: lenient, from its start
            born = {"year": wd["year"] // 10 * 10, "circa": True, "slack": 5}
    # Death.
    if "death" in by:
        end = by["death"].get("date") or "%04d" % by["death"]["year"]
    else:
        wd = (item["dates"].get("P570") or [None])[0]
        end = "%04d" % wd["year"] if wd and wd["precision"] >= 8 and wd["year"] >= 0 else None
    if end is None:
        return None   # alive past the era with no death: no lifetime to give
    if born is None or born["year"] > year_of(end) or year_of(end) - born["year"] > be.MAX_SPAN:
        guess = (by["accession"]["year"] - ESTIMATE_ACCESSION) if "accession" in by else year_of(end) - ESTIMATE_DEATH
        note = "birth estimated: %s" % ("Wikidata has none" if born is None else "Wikidata's %s is implausible" % born["year"])
        born = {"year": max(guess, year_of(end) - be.MAX_SPAN), "circa": True, "slack": 10}
        e["check"] = {"skip": "birth year estimated (lenient)"}
        e["_estimate"] = note
    e["year"] = born["year"]
    if born.get("date"):
        e["date"] = born["date"]
    e["end"] = end
    if born.get("circa"):
        e["circa"] = True
    if born.get("slack"):
        e["slack"] = born["slack"]
    for k in ("region", "country", "realm", "place", "names", "image"):
        if first.get(k):
            e[k] = first[k]
    e["people"] = [qid]
    themes = []
    for x in events:
        themes += [t for t in x["themes"] if t not in themes]
    e["themes"] = themes[:3]
    sources, urls = [], set()
    for x in events:
        for s in x["sources"]:
            if s["url"] not in urls:
                urls.add(s["url"])
                sources.append(s)
    e["sources"] = sources
    e["facts"] = []
    e["_pool"] = {x["kind"]: x["facts"] for x in events}
    return e


def main():
    events = be.load(drafts=True)
    lives = {e["qid"]: e for e in events if e["kind"] == "life"}
    people = collections.defaultdict(list)
    for e in events:
        if e["kind"] in be.PERSON_KINDS:
            people[e["qid"]].append(e)
    items = be.cache("harvest_entities.json")
    for path in glob.glob(os.path.join(be.harvest.CACHE, "extra_entities_*.json")):
        items.update(be.cache(os.path.basename(path)))
    files = collections.defaultdict(list)
    for e in lives.values():
        files[e.pop("_file")].append(e)
    added = skipped = 0
    for qid, evs in sorted(people.items()):
        if qid in lives:
            continue
        e = draft(qid, evs, items.get(qid))
        if e is None:
            skipped += 1
            continue
        files[life_file(e["year"])].append(e)
        added += 1
    for name, evs in files.items():
        evs.sort(key=lambda x: (x["year"], x["id"]))
        with open(os.path.join(be.EVENTS_DIR, name), "w", encoding="utf-8") as f:
            json.dump(evs, f, ensure_ascii=False, indent=1)
            f.write("\n")
    print("%d lives added (%d already drafted, %d with no death skipped)" % (added, len(lives), skipped))


def life_file(year):
    return be.century_file(min(max(year, be.ERA["from"]), be.ERA["to"]))[:4] + "-lives.json"


if __name__ == "__main__":
    main()
