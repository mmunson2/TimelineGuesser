# -*- coding: utf-8 -*-
"""Compile the events the game asks about.

    python3 build/build_events.py               # writes data/events.js
    python3 build/build_events.py --strict      # ... and fails on any flag
    python3 build/build_events.py --offline     # no network at all
    python3 build/build_events.py --only 1000-people-a   # check one file only

Events are written by hand, one JSON file per century in build/events/
(0500.json holds 500-599; 1400.json also takes 1500, 1500.json 1501-1600). A century may also be
split into parts written in parallel (1000-people-a.json, 1000-other.json):
the name starts with the century. --only checks one file and writes its
review to build/review/<name>.csv, leaving data/events.js alone, so parallel
writers never trip over each other.

The fields are in
SCHEMA below. Researchers pick them from build/candidates.csv (made by
build/harvest.py) and write facts from the Wikipedia text that
tools/article.py prints.

For each event this script:

  * checks the entry: fields, kind, unique id, year in the era and in the
    right file, at least MIN_FACTS hints that name no number and not the
    event itself, at least MIN_SOURCES sources including a pinned
    Wikipedia revision and one source that is not Wikipedia, a place;
  * reads the year Wikidata gives the item the event is about (`qid`, by
    the property for its kind; `check` overrides) and flags disagreement
    beyond the event's `slack`;
  * scores its significance from build/candidates.csv (pageviews and
    sitelinks; see harvest.py). An event that is not a candidate is
    flagged and gets a default.

Every event, with what Wikidata said and anything flagged, goes to
build/events_review.csv.
"""
import csv
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import harvest  # noqa: E402

EVENTS_DIR = os.path.join(HERE, "events")
CANDIDATES = os.path.join(HERE, "candidates.csv")
REVIEW = os.path.join(HERE, "events_review.csv")
STRINGS = os.path.join(ROOT, "i18n", "en.js")
OUT = os.path.join(ROOT, "data", "events.js")

ERA = {"from": 500, "to": 1600, "name": "Medieval and Renaissance Europe"}
MIN_FACTS = 3
MAX_SLACK = 25      # c. dates: "c. 1200" works get up to this many years either side
MAX_SPAN = 100      # longer eras get anchored on a datable milestone instead
MIN_SOURCES = 2
DEFAULT_SCORE = 0.3

SCHEMA = {
    # field: (required, what it is)
    "id": (True, "stable slug, unique; never reused for a different event"),
    "qid": (True, "Wikidata item the event is about (the person, for births and deaths)"),
    "cid": (False, "the build/candidates.csv row it came from"),
    "name": (True, "what the player reads; must not give the year away"),
    "year": (True, "the true year, AD (0 = 1 BC)"),
    "date": (False, "as precise as sources give it: YYYY, YYYY-MM or YYYY-MM-DD (Julian before 1582)"),
    "circa": (False, "true when sources give the year only roughly ..."),
    "slack": (False, "... and the extra years either side that still score full marks"),
    "kind": (True, "one of the keys under \"kind\" in i18n/en.js"),
    "region": (True, "where, as the player reads it: England, France, Castile ..."),
    "country": (True, "the modern country it is in, for grouping and maps"),
    "realm": (True, "the historical state it happened in: Kingdom of England, Duchy of Normandy ..."),
    "end": (False, "when it ended, for wars, sieges, reigns: YYYY, YYYY-MM or YYYY-MM-DD"),
    "span": (False, "true for a process or era: any guess from year to end scores full year marks (needs end, at most MAX_SPAN years)"),
    "place": (True, "{name, qid, lat, lon}: where it happened (lat/lon null if unknown)"),
    "people": (True, "Wikidata ids of the main people involved ([] if none)"),
    "themes": (True, "one to three of THEMES"),
    "names": (False, "{fr, de}: Wikidata's labels for the qid (the person, for people's events), copied, never translated by us"),
    "group": (False, "events sharing a group never share a run (default: the qid, for people's events and anything about a person who has one)"),
    "facts": (True, "at least three hints; no numbers, not the event's name"),
    "sources": (True, "[{title, url}]: a pinned Wikipedia revision and one non-Wikipedia source"),
    "read": (False, "further-reading link for players (default: the Wikipedia article)"),
    "image": (False, "Wikimedia Commons file name"),
    "check": (False, "{prop} or {skip: reason}: how to read the year from Wikidata"),
    "note": (False, "anything a later researcher should know, e.g. why sources disagree"),
}

# The Wikidata property holding the year, by kind.
DATE_PROPS = dict((k, props) for k, _, props, _ in harvest.GROUPS)
DATE_PROPS.update({"birth": ["P569"], "death": ["P570"], "reign": ["P580"],
                   "coronation": ["P585"], "law": ["P571", "P585", "P577"],
                   "religion": ["P585", "P580", "P571"], "invention": ["P575", "P571", "P577"],
                   "exploration": ["P580", "P585"], "life": ["P569"]})
PERSON_KINDS = {"birth", "death", "accession"}
THEMES = {"monarchy", "war", "church", "learning", "art", "architecture", "law",
          "trade", "exploration", "science", "disaster", "society"}
NUMBER = re.compile(r"\d|\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|"
                    r"twelfth|thirteenth|fourteenth|fifteenth|sixteenth|seventeenth)[- ]centur", re.I)


def kinds_in_strings():
    with open(STRINGS, encoding="utf-8") as f:
        text = f.read()
    block = re.search(r'"kind":\s*\{(.*?)\}', text, re.S)
    return set(re.findall(r'"(\w+)":', block.group(1))) if block else set()


def load(only=None, drafts=False):
    """Every entry; a life still holding its `_pool` (build/lives.py) is a
    draft and left out unless `drafts`."""
    events = []
    pattern = (only + ".json") if only else "*.json"
    for path in sorted(glob.glob(os.path.join(EVENTS_DIR, pattern))):
        with open(path, encoding="utf-8") as f:
            for e in json.load(f):
                if "_pool" in e and not drafts:
                    continue
                e["_file"] = os.path.basename(path)
                events.append(e)
    return events


def century_file(year):
    # 1400.json also takes 1500; 1500.json takes 1501-1600.
    return "%04d.json" % (1400 if year == 1500 else min(year, 1599) // 100 * 100)


def is_wiki(url):
    return "wikipedia.org" in url or "wikidata.org" in url


def check_entry(e, kinds, seen):
    """(errors, flags) for one entry, before any lookup."""
    errors, flags = [], []
    name = e.get("id", "?")
    for field, (required, _) in SCHEMA.items():
        if required and field not in e:
            errors.append("missing " + field)
    for field in e:
        if field not in SCHEMA and not field.startswith("_"):
            errors.append("unknown field " + field)
    if errors:
        return errors, flags
    if name in seen:
        errors.append("duplicate id (also in %s)" % seen[name])
    seen[name] = e["_file"]
    if e["kind"] not in kinds:
        errors.append("kind %r has no label in i18n/en.js" % e["kind"])
    year = e["year"]
    # A life (the Lifetimes test) may start before the era; it is filed by
    # its birth clamped into the era, in <century>-lives.json.
    filed = min(max(year, ERA["from"]), ERA["to"]) if e["kind"] == "life" and isinstance(year, int) else year
    if not isinstance(year, int) or not ERA["from"] <= filed <= ERA["to"]:
        errors.append("year %r outside the era" % year)
    elif not e["_file"].startswith(century_file(filed)[:4]):
        errors.append("belongs in %s" % century_file(filed))
    elif e["kind"] == "life" and not (e["_file"].endswith("-lives.json") and e.get("span")):
        errors.append("a life is a span, in a -lives.json file")
    if e.get("date") and not str(e["date"]).startswith("%04d" % year):
        errors.append("date %s is not in year %s" % (e["date"], year))
    if not 1 <= len(e["themes"]) <= 3 or set(e["themes"]) - THEMES:
        errors.append("themes must be one to three of %s" % ", ".join(sorted(THEMES)))
    for q in e["people"]:
        if not re.match(r"^Q\d+$", str(q)):
            errors.append("people: %r is not a Wikidata id" % q)
    if e.get("end"):
        m = re.match(r"^(\d{4})(-\d\d){0,2}$", str(e["end"]))
        if not m or int(m.group(1)) < year:
            errors.append("end %r must be YYYY[-MM[-DD]] and not before the year" % e["end"])
    if e.get("span"):
        if not e.get("end"):
            errors.append("span needs an end")
        elif int(str(e["end"])[:4]) - year > MAX_SPAN:
            errors.append("span longer than %d years: anchor it on a milestone instead" % MAX_SPAN)
    if not isinstance(e.get("slack", 0), int) or not 0 <= e.get("slack", 0) <= MAX_SLACK:
        errors.append("slack must be a whole number from 0 to %d" % MAX_SLACK)
    if not re.match(r"^Q\d+$", str(e["qid"])):
        errors.append("qid %r is not a Wikidata id" % e["qid"])
    if not isinstance(e["facts"], list) or not all(isinstance(x, str) and x.strip() for x in e["facts"]):
        errors.append("facts must be a list of non-empty strings")
        return errors, flags
    if not isinstance(e["sources"], list):
        errors.append("sources must be a list")
        return errors, flags
    if not isinstance(e["place"], dict):
        errors.append("place must be an object with a name")
        return errors, flags
    if len(e["facts"]) < MIN_FACTS:
        errors.append("%d facts, needs %d" % (len(e["facts"]), MIN_FACTS))
    for fact in e["facts"]:
        if NUMBER.search(fact):
            flags.append("fact has a number: %r" % fact)
        if e["name"].lower() in fact.lower():
            flags.append("fact names the event: %r" % fact)
    if NUMBER.search(e["name"]):
        flags.append("name has a number in it")
    if len(e["sources"]) < MIN_SOURCES:
        errors.append("%d sources, needs %d" % (len(e["sources"]), MIN_SOURCES))
    for s in e["sources"]:
        if not isinstance(s, dict) or not s.get("title") or not str(s.get("url", "")).startswith("http"):
            errors.append("source needs a title and an http(s) url: %r" % (s,))
    urls = [s.get("url", "") for s in e["sources"] if isinstance(s, dict)]
    if not any("wikipedia.org" in u and "oldid=" in u for u in urls):
        errors.append("no pinned Wikipedia revision (?oldid=) among sources")
    if not any(not is_wiki(u) for u in urls):
        errors.append("no source outside Wikipedia")
    place = e["place"]
    if not place.get("name"):
        errors.append("place needs a name")
    if place.get("lat") is None or place.get("lon") is None:
        flags.append("place has no coordinates")
    elif not (-90 <= place["lat"] <= 90 and -180 <= place["lon"] <= 180):
        errors.append("place coordinates out of range")
    return errors, flags


def wikidata_years(e, item):
    """(years Wikidata gives, where from), or (None, why not)."""
    check = e.get("check") or {}
    if check.get("skip"):
        return None, "skipped: " + check["skip"]
    if not item:
        return None, "item not found"
    if e["kind"] == "accession" and not check.get("prop"):
        years = sorted({a["year"] for a in item["accessions"]})
        return (years, "P39 start") if years else (None, "no accession on item")
    props = [check["prop"]] if check.get("prop") else DATE_PROPS.get(e["kind"], ["P585", "P580", "P571", "P577"])
    for prop in props:
        values = item["dates"].get(prop) or []
        if values:
            return sorted({v["year"] for v in values}), prop
    return None, "no date in " + "/".join(props)


class Ranker:
    """Significance for a hand-added event, on the candidates' own scale:
    the percentiles of its article's pageviews and its item's sitelinks
    among all candidates, weighted and scaled as harvest.py does."""

    def __init__(self, rows, offline, only):
        self.views = sorted(int(r["views"] or 0) for r in rows)
        self.links = sorted(int(r["links"] or 0) for r in rows)
        self.offline, self.only, self.cached = offline, only, None

    @staticmethod
    def pct(order, v):
        import bisect
        return bisect.bisect_right(order, v) / max(1, len(order))

    def score(self, e, item):
        if not item or not self.views:
            return None
        title = item.get("enwiki")
        views = {}
        if title:
            if self.offline:
                if self.cached is None:
                    self.cached = {}
                    for p in sorted(glob.glob(os.path.join(harvest.CACHE, "pageviews_*.json"))):
                        self.cached.update(cache(os.path.basename(p)))
                views = self.cached
            else:
                views = harvest.pageviews_into([title], "pageviews_%s.json" % tag(self.only))
        v = views.get(title, 0) if title else 0
        s = 0.65 * self.pct(self.views, v) + 0.35 * self.pct(self.links, item.get("links", 0))
        p = e.get("place") or {}
        coord = [p["lon"], p["lat"]] if p.get("lat") is not None else None
        s *= harvest.SCALE[harvest.where(coord)] * (0.85 if e.get("circa") else 1)
        return s


def tag(only):
    """--only as a file-name part: a glob's '*' becomes 'all'."""
    return (only or "all").replace("*", "all").replace("?", "_")


def cache(name):
    path = os.path.join(harvest.CACHE, name)
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def main(argv):
    strict, offline = "--strict" in argv, "--offline" in argv
    only = argv[argv.index("--only") + 1] if "--only" in argv else None
    kinds = kinds_in_strings()
    events = load(only)
    seen, problems, flags = {}, False, {}
    for e in events:
        errs, f = check_entry(e, kinds, seen)
        flags[e.get("id", "?")] = f
        for err in errs:
            print("error: %s (%s): %s" % (e.get("id", "?"), e["_file"], err), file=sys.stderr)
            problems = True
    if problems:
        return 1

    qids = sorted({e["qid"] for e in events})
    # Items the harvest lacks (hand-added events) go in a cache of their own
    # per part, so parallel writers never share a file.
    items = cache("harvest_entities.json")
    if offline:
        for path in sorted(glob.glob(os.path.join(harvest.CACHE, "extra_entities_*.json"))):
            items.update(cache(os.path.basename(path)))
    missing = [q for q in qids if q not in items]
    if missing and not offline:
        items.update(harvest.entities(missing, "extra_entities_%s.json" % tag(only), False))

    candidates, best = {}, {}
    if os.path.exists(CANDIDATES):
        with open(CANDIDATES, encoding="utf-8") as f:
            for row in csv.DictReader(f):
                candidates[row["cid"]] = row
                if float(row["score"]) > float(best.get(row["qid"], {}).get("score", -1)):
                    best[row["qid"]] = row
    rank = Ranker(candidates.values(), offline, only)

    persons = {x["qid"] for x in events if x["kind"] in PERSON_KINDS}
    if only:   # people whose life events sit in other files
        persons |= {x["qid"] for x in load() if x["kind"] in PERSON_KINDS}
    rows, out = [], []
    for e in events:
        f = flags[e["id"]]
        years, source = wikidata_years(e, items.get(e["qid"]))
        if years is None:
            if not source.startswith("skipped"):
                f.append("Wikidata: " + source)
        elif e["year"] not in years and min(abs(e["year"] - y) for y in years) > e.get("slack", 0):
            f.append("Wikidata %s says %s" % (source, "/".join(map(str, years))))
        cand = candidates.get(e.get("cid", "")) or best.get(e["qid"])
        if cand:
            score = float(cand["score"])
        else:
            score = rank.score(e, items.get(e["qid"]))
            if score is None:
                f.append("no pageviews or sitelinks: significance defaulted")
                score = DEFAULT_SCORE
        # Anything about a person whose birth, death or accession is an event
        # shares that person's group (a saint's translation and his death).
        group = e.get("group") or (e["qid"] if e["kind"] in PERSON_KINDS or e["qid"] in persons else None)
        wiki = next((s["url"] for s in e["sources"] if "wikipedia.org" in s["url"]), None)
        # Only what js/app.js reads; place, sources, themes and the rest stay
        # in build/events/.
        o = {k: e[k] for k in ("id", "name", "year", "kind", "region", "facts")}
        for k in ("end", "span", "circa", "slack"):
            if e.get(k):
                o[k] = e[k]
        o["score"] = round(score, 4)
        if group:
            o["group"] = group
        o["read"] = e.get("read") or (wiki.split("?")[0] if wiki else None)
        out.append(o)
        rows.append([e["id"], e["year"], e["name"], e["kind"], e["qid"], "/".join(map(str, years or [])),
                     source, o["score"], e["_file"], "; ".join(f)])
    out.sort(key=lambda x: (x["year"], x["id"]))

    review = REVIEW
    if only:
        review = os.path.join(HERE, "review", tag(only) + ".csv")
        os.makedirs(os.path.dirname(review), exist_ok=True)
    else:
        data = {"era": ERA, "events": out}
        with open(OUT, "w", encoding="utf-8") as fh:
            fh.write("/* Generated by build/build_events.py - do not edit by hand. */\n")
            fh.write("window.EVENT_DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    with open(review, "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "year", "name", "kind", "qid", "wikidata_years", "from", "score", "file", "flags"])
        w.writerows(sorted(rows, key=lambda r: r[1]))

    flagged = [r for r in rows if r[-1]]
    for r in flagged:
        print("flag: %s: %s" % (r[0], r[-1]), file=sys.stderr)
    per = {}
    for o in out:
        per[o["year"] // 100] = per.get(o["year"] // 100, 0) + 1
    print("%d events -> %s (%d flagged; see %s)" % (len(out), "checked only" if only else "data/events.js",
                                                   len(flagged), os.path.relpath(review, ROOT)))
    print("  by century: " + "  ".join("%d00s %d" % (c, n) for c, n in sorted(per.items())))
    return 1 if strict and flagged else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
