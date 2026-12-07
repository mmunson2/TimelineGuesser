"""Smoke-test the game in headless system Chrome, and take screenshots.

    .venv/bin/python tools/check.py [outdir]

Plays a medium run through window.TimelineGuesser: places every event
(some exactly, some off), locks in, checks the scoring adds up, opens the
results, and plays a placement by real clicks on the timeline. Then Explore:
labels within the cap, a span scored as one, a label clicked open, zoom
buttons that zoom without panning, and the scenery drawn. Fails on any page
error. Screenshots go to outdir (default build/shots/).
"""
import os
import pathlib
import sys

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from palette import PALETTE  # noqa: E402

# Every distinct colour on the scenery canvas, as '#rrggbb'.
CANVAS_COLOURS = """(() => {
    const c = document.getElementById('scenery'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4) seen.add('#' + ((1 << 24) | (d[i] << 16) | (d[i + 1] << 8) | d[i + 2]).toString(16).slice(1));
    return Array.from(seen);
})()"""

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / "build" / "shots")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=True)
        for name, size in (("desktop", (1360, 820)), ("phone", (390, 844)), ("landscape", (844, 390))):
            page = browser.new_page(viewport={"width": size[0], "height": size[1]})
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: m.type == "error" and errors.append(m.text))
            page.goto((ROOT / "index.html").as_uri())
            page.wait_for_timeout(300)
            page.screenshot(path=str(OUT / f"{name}-splash.png"))
            # The splash fits: every button on screen and the dev tile clear of the card.
            fits = page.evaluate("""(() => {
                const r = e => e.getBoundingClientRect(), card = r(document.querySelector('.splash-card')),
                      dev = r(document.getElementById('splash-dev'));
                const on = Array.from(document.querySelectorAll('.splash button')).every(b =>
                    r(b).top >= 0 && r(b).bottom <= innerHeight && r(b).left >= 0 && r(b).right <= innerWidth);
                const clear = dev.right <= card.left || dev.top >= card.bottom;
                return on && clear;
            })()""")
            assert fits, f"{name}: splash doesn't fit"

            # Dev art page: one row per sprite, then back to the splash.
            page.click("#splash-dev")
            rows = page.evaluate("document.querySelectorAll('#dev-list li').length")
            want = page.evaluate("ICON_INFO.titles.length + Object.keys(ICON_INFO.family).length + Object.keys(SCENERY.sprites).length"
                                 " + Object.keys(SCENERY.sky).length")
            assert rows == want, (rows, want)
            # Pixel editor: draw on a sprite, use it in the game, then revert.
            page.click("#dev-list li:has(code:text-is('scene-hut'))")
            box = page.locator("#pe-canvas").bounding_box()
            page.click("[data-tool=rectfill]")
            page.mouse.move(box["x"] + 2, box["y"] + 2)
            page.mouse.down()
            page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, steps=3)
            page.mouse.up()
            page.click("#pe-save")
            assert "scene-hut" in page.evaluate("JSON.parse(localStorage.getItem('tg-art-v1') || '{}')"), "editor save"
            page.click("#pe-revert")
            assert page.evaluate("localStorage.getItem('tg-art-v1')") == "{}", "editor revert"
            page.click("#pe-back")
            page.wait_for_timeout(400)
            page.screenshot(path=str(OUT / f"{name}-dev.png"))
            page.evaluate("document.querySelector('#dev-list h3:nth-of-type(3)').scrollIntoView()")
            page.screenshot(path=str(OUT / f"{name}-dev-scenery.png"))
            page.click("#dev-close")
            assert page.evaluate("document.getElementById('dev').hidden")

            page.evaluate("TimelineGuesser.start('medium')")
            page.wait_for_function("!TimelineGuesser.waiting && TimelineGuesser.rounds.length", timeout=6000)
            n = page.evaluate("TimelineGuesser.rounds.length")
            assert n == min(10, page.evaluate("TimelineGuesser.events.length")), n

            box = page.locator("#line").bounding_box()
            if name != "desktop":
                # One at a time: no list; the card is in the panel; a tap
                # places (and re-places) it; Lock in fixes it and deals the next.
                assert not page.is_visible("#tray") and page.is_visible("#now"), "phone: card, no list"
                assert not page.is_visible("#target"), "phone: no card over the line"
                assert not page.is_visible("#panel-go"), "phone: lock in waits for a guess"
                page.mouse.click(box["x"] + box["width"] * 0.3, box["y"] + box["height"] * 0.7)
                page.mouse.click(box["x"] + box["width"] * 0.6, box["y"] + box["height"] * 0.7)
                placed = page.evaluate("TimelineGuesser.rounds.filter(r => r.guess !== null).length")
                assert placed == 1, placed
                page.evaluate("TimelineGuesser.place(0, TimelineGuesser.rounds[0].ev.year)")   # exact, for the scoring checks
                page.click("#panel-go")
                assert page.evaluate("TimelineGuesser.rounds[0].fixed && !TimelineGuesser.rounds[1].fixed")
                fixed_at = page.evaluate("TimelineGuesser.rounds[0].guess")
                page.evaluate("TimelineGuesser.place(0, 1000)")
                assert page.evaluate("TimelineGuesser.rounds[0].guess") == fixed_at, "a fixed event stays put"
                for i in range(1, n):   # half placed exactly, the rest off by 40 years
                    page.evaluate(f"TimelineGuesser.place({i}, TimelineGuesser.rounds[{i}].ev.year + {40 if i % 2 else 0})")
                    if i < n - 1:
                        page.click("#panel-go")
                        assert page.evaluate(f"TimelineGuesser.rounds[{i}].fixed")
                page.wait_for_timeout(100)
                assert page.locator(".flag").count() == 1, "phones show only the guess being placed"
                sides = page.evaluate("TimelineGuesser.rounds.map(r => r.side)")
                assert all(a == -b for a, b in zip(sides, sides[1:])), sides
            else:
                # One by real clicks: pick the first event in the panel, click the line.
                page.click("#tray li >> nth=0")
                page.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + box["height"] * 0.7)
                placed = page.evaluate("TimelineGuesser.rounds.filter(r => r.guess !== null).length")
                assert placed == 1, placed

                # Half placed exactly, the rest off by 40 years.
                page.evaluate("""TimelineGuesser.rounds.forEach((r, i) =>
                    TimelineGuesser.place(i, r.ev.year + (i % 2 ? 40 : 0)))""")
                page.wait_for_timeout(100)
                # Guesses take turns above and below in placement order, and keep
                # their side when moved.
                sides = page.evaluate("TimelineGuesser.rounds.map(r => r.side)")
                assert all(a == -b for a, b in zip(sides, sides[1:])), sides
                page.evaluate("TimelineGuesser.place(1, TimelineGuesser.rounds[0].guess)")
                assert page.evaluate("TimelineGuesser.rounds[1].side") == sides[1], "side kept when moved"
                page.evaluate("TimelineGuesser.place(1, TimelineGuesser.rounds[1].ev.year + 40)")
            # Long names wrap: every pill fits on screen.
            wide = page.evaluate("Math.max(...Array.from(document.querySelectorAll('.flag-pill')).map(p => p.getBoundingClientRect().width))")
            assert wide <= size[0], wide
            page.wait_for_timeout(100)
            page.screenshot(path=str(OUT / f"{name}-placed.png"))
            if name == "landscape":   # no title bar; the line at the bottom, labels above it
                assert not page.is_visible(".bar h1.logo") and page.is_visible("#reset")
                line_y = page.evaluate("+document.getElementById('axis').getAttribute('y1')")
                assert line_y > size[1] - 60, line_y
                below = page.evaluate(f"Array.from(document.querySelectorAll('.flag-pill')).filter(p => +p.getAttribute('y') > {line_y}).length")
                assert below == 0, f"landscape: {below} flags under the line"
            if name != "desktop":
                page.click("#panel-go")      # the last one: locks in the run
            else:
                page.evaluate("TimelineGuesser.lockIn()")
            page.wait_for_timeout(800)
            assert page.evaluate("TimelineGuesser.rounds[0].points !== undefined"), "locked in"
            page.screenshot(path=str(OUT / f"{name}-locked.png"))
            if name != "desktop":   # no "Actual order": the first event's miss, picked
                assert not page.is_visible("#actual"), "phone: no Actual order banner"
                first = page.evaluate("TimelineGuesser.rounds.reduce((b, r, i, a) => r.ev.year < a[b].ev.year ? i : b, 0)")
                assert page.evaluate("TimelineGuesser.selected") == first, "phone: first event picked"
                assert page.locator(".miss").count() == 1
            else:
                assert page.locator(".flag").count() == 0, "results show answers only"
                assert page.is_visible("#actual"), "results: the Actual order banner"
            page.evaluate("TimelineGuesser.select(1)")
            page.wait_for_timeout(100)
            assert page.locator(".flag").count() == 1 and page.locator(".miss").count() == 1
            if name != "desktop":   # phones: the picked pair alone
                assert page.locator(".answer").count() == 1, "phone: only the picked answer"
            else:
                assert page.locator(".answer.faded").count() == n - 1
            assert not page.is_visible("#actual"), "banner hidden while an event is picked"
            if page.evaluate("!!TimelineGuesser.rounds[1].ev.read"):   # results: the card links to the article
                assert page.is_visible("#target-read"), "read more after lock-in"
            page.screenshot(path=str(OUT / f"{name}-picked.png"))
            page.evaluate("TimelineGuesser.select(-1)")
            page.wait_for_timeout(100)
            if name != "desktop":
                assert page.evaluate("TimelineGuesser.selected") == 1, "phone: a result stays picked"
            else:
                assert page.is_visible("#actual"), "banner back once unpicked"

            total = page.evaluate("TimelineGuesser.rounds.reduce((s, r) => s + r.points, 0)")
            exact = page.evaluate("TimelineGuesser.rounds.filter((r, i) => i % 2 === 0).every(r => r.points >= 500)")
            assert exact, "exact years should score full year points"
            assert 0 < total <= 1000 * n, total

            page.click("#panel-go")
            page.wait_for_timeout(300)
            assert page.is_visible("#results")
            shown = page.inner_text("#results-total").replace(",", "")
            assert int(shown) == total, (shown, total)
            page.screenshot(path=str(OUT / f"{name}-results.png"))
            print(f"{name}: {n} events, {total} points")

            # User testing: No deaths deals a full run with no death events.
            page.click("#results-again")
            page.wait_for_timeout(200)
            page.click("#splash-nodeaths")
            page.wait_for_timeout(200)
            kinds = page.evaluate("TimelineGuesser.rounds.map(r => r.ev.kind)")
            assert len(kinds) == n and "death" not in kinds, kinds
            page.click("#reset")
            page.wait_for_timeout(200)
            # Lifetimes: lives instead of births and deaths, and lives nowhere else.
            page.click("#splash-lifetimes")
            page.wait_for_timeout(200)
            kinds = page.evaluate("TimelineGuesser.rounds.map(r => r.ev.kind)")
            assert len(kinds) == n and not {"birth", "death"} & set(kinds), kinds
            assert not any(e["kind"] == "life" for e in page.evaluate("TimelineGuesser.events")), "a life outside its test"
            page.click("#reset")
            page.wait_for_timeout(200)

            # Explore.
            page.click("#splash-explore")
            page.wait_for_timeout(400)
            labels = page.evaluate("TimelineGuesser.shown.length")
            cap = page.evaluate("TimelineGuesser.exploreMax")
            assert 0 < labels <= cap, (labels, cap)
            off = page.evaluate("TimelineGuesser.yearsOff(1400, {year: 1337, end: '1453', span: true})")
            assert off == 0, off
            assert page.evaluate("TimelineGuesser.scenery.length") > 5
            page.evaluate("TimelineGuesser.setHour(12.5)")   # midday: the night tint is a palette swap
            for a, b in ((500, 1600), (1340, 1360), (1050, 1150), (1580, 1680)):   # art stays in the palette
                page.evaluate(f"TimelineGuesser.setView({a}, {b})")
                page.wait_for_timeout(150)
                off = sorted(set(page.evaluate(CANVAS_COLOURS)) - set(PALETTE))
                assert not off, f"scenery {a}-{b}: off-palette colours {off[:12]} ({len(off)})"
            spot = page.evaluate("""(() => {
                const r = Array.from(document.querySelectorAll('.spot-pill')).map(p => p.getBoundingClientRect())
                    .find(b => b.left > 0 && b.right < innerWidth && b.top > 0);
                return r && {x: r.left + r.width / 2, y: r.top + r.height / 2};
            })()""")
            assert spot, "no Explore label fully on screen"
            page.mouse.click(spot["x"], spot["y"])
            page.wait_for_timeout(200)
            assert page.is_visible("#target") and page.inner_text("#target-name"), "card"
            before = page.evaluate("TimelineGuesser.view")
            mid = (before["from"] + before["to"]) / 2
            page.click("#zoom-in")
            page.wait_for_timeout(500)
            after = page.evaluate("TimelineGuesser.view")
            assert after["to"] - after["from"] < before["to"] - before["from"], (before, after)
            assert abs((after["from"] + after["to"]) / 2 - mid) < 1, (before, after)
            page.screenshot(path=str(OUT / f"{name}-explore.png"))
            print(f"{name}: explore {labels} labels")
            missing = page.evaluate("TimelineGuesser.missingKeys")
            assert not missing, f"i18n keys missing from i18n/en.js: {missing}"
            page.close()
        browser.close()
    if errors:
        print("page errors:\n  " + "\n  ".join(errors))
        return 1
    print("ok; screenshots in", os.path.relpath(OUT, ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
