"""Print an English Wikipedia article as plain text, with its revision.

    python3 tools/article.py "Battle of Hastings"          # the lead
    python3 tools/article.py "Battle of Hastings" --full   # the whole text
    python3 tools/article.py "Battle of Hastings" --refs   # its cited works
    python3 tools/article.py "Battle of Hastings" --grep born died 1066
                                     # only the paragraphs with any of the words

Facts and years are written from the text at that revision, and the
revision goes into the event's source URL (…?oldid=N), so anyone can read
exactly what the fact was checked against. Cached in build/cache/articles/.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, "build", "cache", "articles")
API = "https://en.wikipedia.org/w/api.php"
AGENT = "TimelineGuesser-build/1.0 (+https://www.mediawiki.org/wiki/API:Etiquette)"


def get(params, tries=8):
    """One API call, waiting and retrying when Wikipedia says slow down."""
    url = API + "?" + urllib.parse.urlencode(dict(params, format="json", formatversion=2))
    req = urllib.request.Request(url, headers={"User-Agent": AGENT})
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as err:
            if err.code not in (429, 500, 502, 503, 504) or attempt == tries - 1:
                raise
            wait = err.headers.get("Retry-After")
            time.sleep(int(wait) if wait and wait.isdigit() else min(60, 2 ** attempt))
        except (urllib.error.URLError, TimeoutError):
            if attempt == tries - 1:
                raise
            time.sleep(min(60, 2 ** attempt))


def article(title):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, re.sub(r"[^\w.-]+", "_", title) + ".json")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            cached = json.load(f)
        if "qid" in cached:
            return cached
    page = get({"action": "query", "titles": title, "redirects": 1,
                "prop": "extracts|revisions|info|pageprops", "explaintext": 1, "rvprop": "ids",
                "ppprop": "wikibase_item",
                "inprop": "url"})["query"]["pages"][0]
    if page.get("missing"):
        raise SystemExit("no article: " + title)
    refs = get({"action": "parse", "pageid": page["pageid"], "prop": "externallinks"})
    out = {"title": page["title"], "revid": page["revisions"][0]["revid"],
           "url": page["fullurl"], "text": page.get("extract", ""),
           "qid": page.get("pageprops", {}).get("wikibase_item"),
           "links": refs.get("parse", {}).get("externallinks", [])}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False)
    return out


def main(argv):
    words = []
    if "--grep" in argv:
        i = argv.index("--grep")
        words = [w.lower() for w in argv[i + 1:]]
        argv = argv[:i]
    args = [a for a in argv[1:] if not a.startswith("--")]
    if not args:
        raise SystemExit(__doc__)
    a = article(" ".join(args))
    print("%s  (%s)\n%s?oldid=%d\n" % (a["title"], a.get("qid"), a["url"].split("?")[0], a["revid"]))
    if "--refs" in argv:
        for link in a["links"]:
            if "wikipedia.org" not in link and "wikimedia" not in link:
                print(link)
        return
    text = a["text"]
    if words:
        paras = [p for p in text.split("\n") if any(w in p.lower() for w in words)]
        print("\n\n".join(p.strip() for p in paras) or "(no paragraph mentions %s)" % " / ".join(words))
        return
    if "--full" not in argv:
        text = text.split("\n\n\n==", 1)[0]
    print(text.strip())


if __name__ == "__main__":
    main(sys.argv)
