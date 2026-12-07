# Timeline Guesser - build and check. `make help` lists the targets.
PY := .venv/bin/python

help:  ## list targets
	@grep -E '^[a-z-]+:.*##' $(MAKEFILE_LIST) | sed 's/:.*## /\t/'

setup:  ## create .venv with Playwright (uses system Chrome)
	python3 -m venv .venv && $(PY) -m pip install -q playwright

harvest:  ## Wikidata + pageviews -> build/candidates.csv (cached; add ARGS=--refresh)
	python3 build/harvest.py $(ARGS)

select:  ## candidates.csv -> build/worklist/<century>.csv by quota
	python3 build/select.py

data:  ## build/events/*.json -> data/events.js, flags in build/events_review.csv
	python3 build/build_events.py

lives:  ## draft a lifetime (span) per person -> build/events/<century>-lives.json (keeps finished ones)
	python3 build/lives.py

verify:  ## as data, but fail on any flagged event
	python3 build/build_events.py --strict

article:  ## print a Wikipedia article's lead and pinned revision: make article T="Battle of Hastings"
	@test -n "$(T)" || { echo 'usage: make article T="Battle of Hastings"'; exit 2; }
	python3 tools/article.py "$(T)"

icons:  ## pixel-art kind icons -> js/icons.js (art lives in tools/icons.py)
	python3 tools/icons.py

scenery:  ## pixel-art landscape -> js/scenery.js (art and era plan in tools/scenery.py)
	python3 tools/scenery.py

check:  ## smoke-test the game in headless Chrome; screenshots in build/shots/
	$(PY) tools/check.py

.PHONY: help setup harvest select data lives verify article icons scenery check
