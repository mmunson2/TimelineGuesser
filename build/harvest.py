# -*- coding: utf-8 -*-
"""Harvest candidate events from Wikidata, for the research phase.

    python3 build/harvest.py              # reuse build/cache/
    python3 build/harvest.py --refresh    # fetch everything again

Writes build/candidates.csv: every dated thing in the era that Wikidata
knows and English Wikipedia has an article on, as a draft event with its
year (and how precise it is), where it happened, and a significance score.
Researchers pick from it; nothing here goes into the game directly.

How:

  1. SPARQL (QLever's copy of Wikidata) finds items by class - battles,
     sieges, wars, revolts, treaties, councils, universities, orders,
     disasters, literary works, manuscripts, cathedrals, any other dated
     occurrence - and people born or dead in the era. GROUPS below.
  2. The Wikidata API gives each item's exact dates as stated (with
     precision, calendar and any "circa" qualifier, which SPARQL loses),
     its place, coordinates, country, image and sitelinks. People also give
     their accessions: a position held that is a monarchy or the papacy,
     with its start date.
  3. Places are looked up for coordinates and their modern country.
  4. English Wikipedia pageviews over twelve months.

Significance is CityGuesser's recipe: the percentile of pageviews (0.65)
and of sitelinks (0.35) among all candidates, then scaled by how sure the
year is and where it happened (FOCUS first, the rest of Europe after).
"""
import csv
import datetime
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")
OUT = os.path.join(HERE, "candidates.csv")
AGENT = "TimelineGuesser-build/1.0 (+https://www.mediawiki.org/wiki/API:Etiquette)"
SPARQL = "https://qlever.dev/api/wikidata"
WIKIDATA = "https://www.wikidata.org/w/api.php"
PAGEVIEWS = ("https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/"
             "en.wikipedia/all-access/user/{title}/monthly/{start}/{end}")
PREFIXES = """
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX schema: <http://schema.org/>
PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
"""
ENTITY = "http://www.wikidata.org/entity/"

FROM, TO = 500, 1600
OTHER_LANGS = ["fr", "de"]      # names kept for translation later
BIRTH_WEIGHT = 0.85             # medieval birth years are often disputed
EUROPE = (-25, 34, 45, 72)      # lon/lat box: Europe, with Iceland and the Canaries
FOCUS = (-11, 36, 19, 61)       # ... the UK and western Europe within it
SCALE = {"focus": 1.0, "europe": 0.8, "unknown": 0.7, "world": 0.4}
CIRCA_Q = "Q5727902"            # "circa", as a sourcing-circumstances qualifier
JULIAN = "Q1985786"

# (kind, classes, the date properties to read in order, min sitelinks).
# An item takes the first group it matches.
GROUPS = [
    ("siege", ["Q188055"], ["P585", "P580"], 6),
    ("battle", ["Q178561"], ["P585", "P580"], 6),
    ("revolt", ["Q124734"], ["P580", "P585"], 6),
    ("war", ["Q198"], ["P580", "P585"], 6),
    ("treaty", ["Q131569"], ["P585", "P571", "P580"], 5),
    ("council", ["Q51645", "Q111161"], ["P585", "P580", "P571"], 5),
    ("founding", ["Q3918", "Q2061186"], ["P571"], 8),
    ("disaster", ["Q44512", "Q7944", "Q168247", "Q8068"], ["P585", "P580"], 5),
    ("culture", ["Q7725634", "Q87167"], ["P577", "P571"], 15),
    ("building", ["Q2977"], ["P571", "P1619"], 20),
    ("other", ["Q1190554"], ["P585", "P580", "P571"], 10),
    # Added 2026-11-28 to fill the gaps the first harvest left (science,
    # art, music, trade, exploration, eras). Queried once each and merged
    # into the cached items; an item already found keeps its first kind.
    # No classes = any item with the date property (P575: time of
    # discovery or invention).
    ("invention", [], ["P575"], 5),
    ("exploration", ["Q2401485", "Q1135885"], ["P580", "P585", "P571"], 5),
    ("artwork", ["Q838948"], ["P571", "P577"], 15),
    ("music", ["Q105543609"], ["P571", "P577"], 8),
    ("treatise", ["Q384515", "Q55915575"], ["P577", "P571"], 8),
    ("founding", ["Q355813", "Q170161", "Q22687"], ["P571"], 8),
    ("disaster", ["Q7692360", "Q12184"], ["P585", "P580"], 5),
    ("period", ["Q11514315"], ["P580"], 15),
]
PEOPLE_MIN_LINKS = 25
MONARCHS = ["Q116", "Q19546"]   # monarch, pope: positions whose start is an accession
NOT_REIGN = re.compile(r"consort|dowager|emeritus|popes|prince of the|regent|pretender", re.I)


# ------------------------------------------------------------------ fetching
def fetch(url, data=None, tries=8):
    request = urllib.request.Request(url, data=data, headers={
        "User-Agent": AGENT, "Accept": "application/sparql-results+json, application/json"})
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(request, timeout=300) as response:
                return json.load(response)
        except urllib.error.HTTPError as err:
            if err.code == 404:
                return None
            if err.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if attempt == tries - 1:
                raise
        time.sleep(min(60, 2 ** attempt))


def sparql(query):
    body = urllib.parse.urlencode({"query": PREFIXES + query}).encode()
    rows = fetch(SPARQL, data=body)["results"]["bindings"]
    return [{k: v["value"].replace(ENTITY, "") for k, v in row.items()} for row in rows]


def cached(name, refresh, make):
    path = os.path.join(CACHE, name)
    if not refresh and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    value = make()
    os.makedirs(CACHE, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(value, f, ensure_ascii=False)
    return value


def in_range():
    return "BIND(YEAR(?date) AS ?y) FILTER(?y >= %d && ?y <= %d)" % (FROM - 1, TO + 1)


def group_key(group):
    kind, classes, props, links = group
    return "%s:%s:%s:%d" % (kind, "+".join(classes), "+".join(props), links)


def find_group(group):
    """The items one group's classes and date properties find."""
    kind, classes, props, links = group
    of_class = ("VALUES ?class { %s }\n  ?item wdt:P31/wdt:P279* ?class ." %
                " ".join("wd:" + c for c in classes)) if classes else ""
    rows = sparql("""
SELECT DISTINCT ?item WHERE {
  %s
  VALUES ?p { %s }
  ?item ?p ?date . %s
  ?item wikibase:sitelinks ?links . FILTER(xsd:integer(?links) >= %d)
  ?a schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> .
}""" % (of_class, " ".join("wdt:" + p for p in props), in_range(), links))
    return [r["item"] for r in rows]


def find_items():
    """qid -> kind, for every group and for people."""
    found = {}
    for group in GROUPS:
        new = [q for q in find_group(group) if q not in found]
        for q in new:
            found[q] = group[0]
        print("  %-9s %5d" % (group[0], len(new)), file=sys.stderr)
    rows = sparql("""
SELECT DISTINCT ?item WHERE {
  ?item wdt:P31 wd:Q5 ; wikibase:sitelinks ?links . FILTER(xsd:integer(?links) >= %d)
  VALUES ?p { wdt:P569 wdt:P570 }
  ?item ?p ?date . %s
  ?a schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> .
}""" % (PEOPLE_MIN_LINKS, in_range()))
    for r in rows:
        found.setdefault(r["item"], "person")
    print("  %-9s %5d" % ("person", len(rows)), file=sys.stderr)
    return found


def monarch_positions():
    rows = sparql("""
SELECT DISTINCT ?pos WHERE {
  VALUES ?root { %s }
  ?pos wdt:P279* ?root .
}""" % " ".join("wd:" + q for q in MONARCHS))
    return sorted({r["pos"] for r in rows})


# ----------------------------------------------------------------- entities
def parse_time(value, qualifiers=None):
    m = re.match(r"([+-])(\d+)-(\d\d)-(\d\d)", value["time"])
    year = int(m.group(2)) * (1 if m.group(1) == "+" else -1)
    circa = any(q.get("datavalue", {}).get("value", {}).get("id") == CIRCA_Q
                for q in (qualifiers or {}).get("P1480", []))
    return {"year": year, "month": int(m.group(3)), "day": int(m.group(4)),
            "precision": value.get("precision", 9), "circa": circa,
            "julian": value.get("calendarmodel", "").endswith(JULIAN)}


def summarise(item):
    """The parts of a Wikidata item the harvest needs."""
    claims = item.get("claims", {})

    def values(prop):
        out = []
        for st in claims.get(prop, []):
            if st.get("rank") == "deprecated":
                continue
            v = st.get("mainsnak", {}).get("datavalue", {}).get("value")
            if v is not None:
                out.append((v, st.get("qualifiers", {}), st.get("rank")))
        # Preferred statements first, as Wikidata's own "truthy" values do.
        return sorted(out, key=lambda x: x[2] != "preferred")

    def ids(prop):
        return [v["id"] for v, _, _ in values(prop) if isinstance(v, dict) and "id" in v]

    dates = {}
    for prop in ("P569", "P570", "P585", "P580", "P582", "P571", "P577", "P1619", "P575"):
        dates[prop] = [parse_time(v, q) for v, q, _ in values(prop) if isinstance(v, dict) and "time" in v]
    accessions = []
    for v, q, _ in values("P39"):
        start = q.get("P580", [{}])[0].get("datavalue", {}).get("value")
        if isinstance(v, dict) and start and "time" in start:
            t = parse_time(start, q)
            if FROM - 1 <= t["year"] <= TO + 1:
                accessions.append({"position": v["id"], **t})
    coord = None
    for v, _, _ in values("P625"):
        if isinstance(v, dict) and "latitude" in v:
            coord = [round(v["longitude"], 4), round(v["latitude"], 4)]
            break
    image = [v for v, _, _ in values("P18") if isinstance(v, str)]
    labels = item.get("labels", {})
    return {
        "label": labels.get("en", {}).get("value"),
        "names": {lang: labels[lang]["value"] for lang in OTHER_LANGS if lang in labels},
        "enwiki": item.get("sitelinks", {}).get("enwiki", {}).get("title"),
        "links": len(item.get("sitelinks", {})),
        "dates": dates, "accessions": accessions, "coord": coord,
        "location": ids("P276"), "born_at": ids("P19"), "died_at": ids("P20"),
        "admin": ids("P131"), "country": ids("P17"), "citizen": ids("P27"),
        "participants": ids("P710"), "image": image[0] if image else None,
    }


def entities(qids, name, refresh, props="labels|claims|sitelinks"):
    """qid -> summary, cached in build/cache/<name>, fetched 50 at a time."""
    path = os.path.join(CACHE, name)
    have = {}
    if os.path.exists(path) and not refresh:
        with open(path, encoding="utf-8") as f:
            have = json.load(f)
    todo = [q for q in qids if q not in have]
    chunks = [todo[i:i + 50] for i in range(0, len(todo), 50)]

    def one(chunk):
        url = WIKIDATA + "?" + urllib.parse.urlencode({
            "action": "wbgetentities", "ids": "|".join(chunk), "props": props,
            "languages": "|".join(["en"] + OTHER_LANGS), "format": "json"})
        reply = fetch(url) or {}
        return {q: summarise(e) for q, e in reply.get("entities", {}).items() if "missing" not in e}

    with ThreadPoolExecutor(4) as pool:
        for i, part in enumerate(pool.map(one, chunks)):
            have.update(part)
            if i % 20 == 19:
                print("  %s: %d / %d" % (name, (i + 1) * 50, len(todo)), file=sys.stderr)
    os.makedirs(CACHE, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(have, f, ensure_ascii=False)
    return have


def pageviews_into(titles, name):
    """pageviews() into a cache file of its own, for parallel writers."""
    return pageviews(titles, False, name)


def pageviews(titles, refresh, name="pageviews.json"):
    path = os.path.join(CACHE, name)
    have = {}
    if os.path.exists(path) and not refresh:
        with open(path, encoding="utf-8") as f:
            have = json.load(f)
    first = datetime.date.today().replace(day=1)
    end = first - datetime.timedelta(days=1)
    start = end.replace(year=end.year - 1) + datetime.timedelta(days=1)
    todo = [t for t in titles if t not in have]

    def one(title):
        url = PAGEVIEWS.format(title=urllib.parse.quote(title.replace(" ", "_"), safe=""),
                               start=start.strftime("%Y%m%d"), end=end.strftime("%Y%m%d"))
        return title, sum(i["views"] for i in (fetch(url) or {}).get("items", []))

    with ThreadPoolExecutor(6) as pool:
        for i, (title, n) in enumerate(pool.map(one, todo)):
            have[title] = n
            if i % 500 == 499:
                print("  pageviews: %d / %d" % (i + 1, len(todo)), file=sys.stderr)
                with open(path, "w", encoding="utf-8") as f:
                    json.dump(have, f, ensure_ascii=False)
    os.makedirs(CACHE, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(have, f, ensure_ascii=False)
    return have


# --------------------------------------------------------------- candidates
def inside(box, coord):
    return coord and box[0] <= coord[0] <= box[2] and box[1] <= coord[1] <= box[3]


def where(coord):
    if not coord:
        return "unknown"
    return "focus" if inside(FOCUS, coord) else "europe" if inside(EUROPE, coord) else "world"


def date_text(d):
    if d["precision"] >= 11:
        return "%04d-%02d-%02d" % (d["year"], d["month"], d["day"])
    if d["precision"] == 10:
        return "%04d-%02d" % (d["year"], d["month"])
    return str(d["year"])


def main(argv):
    refresh = "--refresh" in argv
    print("finding items", file=sys.stderr)
    kinds = cached("harvest_items.json", refresh, find_items)
    # Groups added since the items were cached: query just those and merge.
    done_path = os.path.join(CACHE, "harvest_groups.json")
    done = [group_key(g) for g in GROUPS] if refresh or not os.path.exists(done_path) \
        else json.load(open(done_path, encoding="utf-8"))
    for group in GROUPS:
        if group_key(group) in done:
            continue
        new = [q for q in find_group(group) if q not in kinds]
        for q in new:
            kinds[q] = group[0]
        done.append(group_key(group))
        print("  %-9s %5d (new group)" % (group[0], len(new)), file=sys.stderr)
        with open(os.path.join(CACHE, "harvest_items.json"), "w", encoding="utf-8") as f:
            json.dump(kinds, f, ensure_ascii=False)
        with open(done_path, "w", encoding="utf-8") as f:
            json.dump(done, f, ensure_ascii=False)
    positions = set(cached("harvest_positions.json", refresh, monarch_positions))
    items = entities(sorted(kinds), "harvest_entities.json", refresh)

    # Places: where things happened, where people were born and died, and
    # the positions held (for their names).
    places = set()
    for e in items.values():
        places.update(e["location"][:1] + e["born_at"][:1] + e["died_at"][:1] + e["admin"][:1]
                      + e["country"][:1] + e["citizen"][:1])
        places.update(a["position"] for a in e["accessions"] if a["position"] in positions)
    lookup = entities(sorted(places), "harvest_places.json", refresh, props="labels|claims")
    countries = {c for p in lookup.values() for c in p["country"][:1]}
    lookup.update(entities(sorted(countries - set(lookup)), "harvest_countries.json", refresh, props="labels"))

    def place_of(ids_):
        for q in ids_:
            p = lookup.get(q)
            if p and p["coord"]:
                country = lookup.get((p["country"] or [None])[0], {}).get("label")
                return q, p["label"], p["coord"], country
        return None

    views = pageviews(sorted({e["enwiki"] for e in items.values() if e["enwiki"]}), refresh)

    cands = []

    def label(q):
        return lookup.get(q, {}).get("label") or ""

    def add(qid, e, kind, d, name, place_ids, extra="", end=None):
        if not d or not FROM <= d["year"] <= TO or d["precision"] < 9:
            return
        own = e["coord"]
        at = place_of(place_ids) if place_ids else None
        coord = own or (at[2] if at else None)
        country = at[3] if at else ""
        # The realm as Wikidata has it: an event's country (often the
        # historical state) or a person's citizenship.
        realm = label((e["country"] or e["citizen"] or [""])[0])
        cands.append({
            "cid": "%s-%s%s" % (qid, kind, extra), "qid": qid, "kind": kind, "name": name,
            "year": d["year"], "date": date_text(d), "precision": d["precision"],
            "circa": int(d["circa"]), "julian": int(d["julian"]),
            "place": (at[1] if at else "") or "", "place_qid": at[0] if at else "",
            "lon": coord[0] if coord else "", "lat": coord[1] if coord else "",
            "country": country or "", "realm": realm, "where": where(coord),
            "end": end["year"] if end else "",
            "people": " ".join(e["participants"][:6]) if kind not in ("birth", "death", "accession") else qid,
            "name_fr": e["names"].get("fr", ""), "name_de": e["names"].get("de", ""),
            "links": e["links"], "views": views.get(e["enwiki"], 0),
            "enwiki": e["enwiki"] or "", "image": e["image"] or "",
        })

    by_kind = {}
    for g in GROUPS:
        # A kind in more than one group reads its dates the same way.
        assert by_kind.setdefault(g[0], g[2]) == g[2], g[0]
    for qid, kind in kinds.items():
        e = items.get(qid)
        if not e or not e["enwiki"]:
            continue
        name_ = e["label"] or e["enwiki"]
        if kind == "person":
            add(qid, e, "birth", (e["dates"]["P569"] or [None])[0], "Birth of " + name_, e["born_at"])
            add(qid, e, "death", (e["dates"]["P570"] or [None])[0], "Death of " + name_, e["died_at"])
            seen = set()
            for a in e["accessions"]:
                title = lookup.get(a["position"], {}).get("label") or ""
                if a["position"] not in positions or a["position"] in seen or NOT_REIGN.search(title):
                    continue
                seen.add(a["position"])
                # No place: a coronation is rarely where the person died.
                add(qid, e, "accession", a, "%s becomes %s" % (name_, title),
                    [], extra="-" + a["position"])
            continue
        if kind not in by_kind:       # a kind since dropped from GROUPS (cached items)
            continue
        d = next((v[0] for p in by_kind[kind] for v in [e["dates"][p]] if v), None)
        add(qid, e, kind, d, name_, e["location"] + e["admin"], end=(e["dates"]["P582"] or [None])[0])

    # Significance: percentiles of views and sitelinks, scaled by place and
    # by how sure the year is.
    def percentiles(key):
        order = sorted(c[key] for c in cands)
        n = max(1, len(order) - 1)
        rank = {}
        for i, v in enumerate(order):
            rank[v] = i / n            # ties take the highest rank
        return rank

    pv, pl = percentiles("views"), percentiles("links")
    for c in cands:
        s = 0.65 * pv[c["views"]] + 0.35 * pl[c["links"]]
        s *= SCALE[c["where"]] * (0.85 if c["circa"] else 1) * (BIRTH_WEIGHT if c["kind"] == "birth" else 1)
        c["score"] = round(s, 4)
    cands.sort(key=lambda c: -c["score"])

    fields = ["cid", "score", "kind", "year", "date", "precision", "circa", "julian", "name",
              "end", "place", "place_qid", "lon", "lat", "country", "realm", "where", "links",
              "views", "qid", "enwiki", "people", "name_fr", "name_de", "image"]
    with open(OUT, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=fields)
        w.writeheader()
        w.writerows(cands)

    tally = {}
    for c in cands:
        key = (c["where"], c["kind"])
        tally[key] = tally.get(key, 0) + 1
    print("%d candidates -> %s" % (len(cands), os.path.relpath(OUT, os.path.dirname(HERE))))
    for (w_, k), n in sorted(tally.items()):
        print("  %-8s %-10s %5d" % (w_, k, n))


if __name__ == "__main__":
    main(sys.argv)
