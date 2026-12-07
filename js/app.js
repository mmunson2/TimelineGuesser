/* Timeline Guesser - put a handful of historical events in order, on a
 * timeline, as close to the right year as you can.
 *
 * Everything is client side. The events come from data/events.js (built by
 * build/build_events.py). A run deals ROUNDS of them into the panel; each is
 * placed on the timeline as a flag, moved until the player is happy, and
 * then all are locked in at once. Each event scores on two things: how many
 * of the others it sits on the right side of (order), and how far its flag
 * is from the true year (year).
 *
 * The splash and results sheet come from City Guesser; the camera is that game's idea in one dimension - a span of
 * years, zoomed about the pointer and dragged to pan.
 */
(function () {
  'use strict';

  var DATA = window.EVENT_DATA || { era: { from: 500, to: 1600 }, events: [] };
  var STRINGS = window.STRINGS || {};
  var NS = 'http://www.w3.org/2000/svg';
  var ROUNDS = 10;               // events in a run
  var PER_KIND = 6;              // at most this many battles (say) in a run
  var KIND_CAP = { death: 3 };   // tighter caps for kinds that would crowd a run
  var MAX_POINTS = 1000;         // per event: ...
  var ORDER_POINTS = 500;        // ... this much for order ...
  var YEAR_POINTS = 500;         // ... and this much for the year
  var FULL_YEARS = 3;            // full year points this close (plus an event's own `slack`) ...
  var FALLOFF_YEARS = 50;        // ... then e-fold every this many years further ...
  var ZERO_YEARS = 300;          // ... reaching nothing at all this far past it, where the
                                 // order points (fading as the square) are gone too
  var MARGIN = 50;               // the timeline runs this far past the era each side
  var MIN_SPAN = 12;             // the most zoomed-in view, in years
  var PAD = 28;                  // the axis stops this far short of each edge, px
  var TICK_PX = 120;             // labelled ticks at least this far apart
  var LANE = 28;                 // a row of flags, px ...
  var LANE_MIN = 17;             // ... squeezed no tighter than this
  var PILL_H = 22;
  var PILL_PAD = 8;
  var FLAG_TEXT_W = 230;         // guess and answer labels wrap past this width, px ...
  var FLAG_LINE_H = 15;          // ... each further line adding this to the pill
  var TOP_CLEAR = 118;           // flags stay under the event card at the top
  var BOTTOM_CLEAR = 76;         // ... and the answers above the round bar
  var ZOOM_STEP = 1.8;
  var ZOOM_MS = 260;             // the +/- glide
  var PAN_SPEED = 0.6;           // held arrow keys pan this share of the view per second (Shift: x3) ...
  var PAN_EASE = 0.12;           // ... reaching full speed / stopping over about this many seconds
  var TAP_SLOP = 6;
  var BRACKET = 9;               // results: a span's bracket runs this far out from its pill ...
  var MISS_RISE = 16;            // results: the guess-to-answer line runs this far above the axis
  var EXPLORE_MAX = 15;          // Explore: at most this many labels in view ...
  var EXPLORE_DOTS = 600;        // ... and this many unlabelled dots on the line
  var EXPLORE_MAX_PHONE = 5;     // phones: half the labels they had room for (10) ...
  var EXPLORE_DOTS_PHONE = 300;  // ... and half the dots
  var EXPLORE_BUCKETS = 8;       // ... shared out across this many stretches per screen
  var EXPLORE_ZOOM = 1.25;       // labels are laid out afresh only at zoom steps this far apart
  var XS = 1.5;                  // Explore labels are drawn this much larger than play's pills
  var EXPLORE_TEXT_W = 190 * XS; // label text wraps onto new lines past this width, px
  var LINE_H = 15 * XS;          // ... each further line adds this to the pill
  var LEVEL = 14 * XS;           // Explore stacks pills in levels this tall ...
  var LEVEL_GAP = 5 * XS;        // ... leaving at least this between pills
  var ICON_W = 18 * XS;          // a kind icon at the start of an Explore label
  var X_PILL_H = PILL_H * XS, X_PILL_PAD = PILL_PAD * XS, X_ICON = 16 * XS;
  var LEVELS = { easy: 150, medium: 600, hard: Infinity };   // a run draws from this many of the best-known events
  // User-testing modes (splash, under a beaker): a level's draw with some
  // kinds left out first (`skip`), or with each birth and death in the
  // level's pool swapped for that person's lifetime (`lives`: the same
  // people, so the same difficulty), and their own kind caps (`caps`).
  var TESTS = {
    nodeaths: { level: 'medium', skip: { death: true } },
    // A Medium run deals about five births and deaths: about as many lives.
    lifetimes: { level: 'medium', lives: true, caps: { life: 5 } }
  };
  var TEST_KINDS = { life: true };   // only in the TESTS: not in levels or Explore
  var FONT = '600 12.5px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  var ERA = DATA.era;
  var LO = ERA.from - MARGIN, HI = ERA.to + MARGIN;
  var ALL_EVENTS = DATA.events || [];
  var EVENTS = ALL_EVENTS.filter(function (e) { return !TEST_KINDS[e.kind]; });
  var BY_SCORE = EVENTS.slice().sort(function (a, b) { return b.score - a.score; });
  var LIFE_OF = {};              // a person's group -> their lifetime (Lifetimes test)
  ALL_EVENTS.forEach(function (e) { if (e.kind === 'life' && e.group) LIFE_OF[e.group] = e; });

  // ------------------------------------------------------------------ helpers
  function $(id) { return document.getElementById(id); }
  function el(name) { return document.createElementNS(NS, name); }
  function clamp(x, lo, hi) { return Math.max(lo, Math.min(hi, x)); }

  /** One line of wording, by dotted key, with its {tokens} filled in. A
   * missing key returns the key itself, so a gap in a translation shows. */
  var missingKeys = {};          // keys t() was asked for that en.js lacks (make check)
  function t(key, vars) {
    var text = key.split('.').reduce(function (node, part) {
      return node && typeof node === 'object' ? node[part] : undefined;
    }, STRINGS);
    if (typeof text !== 'string') { missingKeys[key] = true; return key; }
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, function (whole, name) {
      return vars[name] === undefined ? whole : vars[name];
    });
  }

  function num(n) { return n.toLocaleString(STRINGS.lang || 'en'); }

  /** A year to read: 1066, or 44 BC (year 0 is 1 BC, astronomers' style). */
  function yearName(y) {
    return y > 0 ? t('year.ad', { y: y }) : t('year.bc', { y: 1 - y });
  }

  /** The year an event ended, for one that is a span (`span` + `end`). */
  function endYear(ev) {
    return ev.span && ev.end ? parseInt(String(ev.end).slice(0, 4), 10) : ev.year;
  }

  /** How an event's true date reads: 1066, c. 1066, or 1337–1453. */
  function trueName(ev) {
    if (endYear(ev) !== ev.year) return t('year.range', { from: yearName(ev.year), to: yearName(endYear(ev)) });
    return ev.circa ? t('year.circa', { y: yearName(ev.year) }) : yearName(ev.year);
  }

  /** The last year an event covers: its end for wars, reigns and spans. */
  function lastYear(ev) {
    return ev.end ? Math.max(ev.year, parseInt(String(ev.end).slice(0, 4), 10)) : ev.year;
  }

  function exploring() { return mode === 'explore'; }

  /** Years from a guess to the event: 0 anywhere inside a span. */
  function yearsOff(guess, ev) {
    return guess < ev.year ? ev.year - guess : Math.max(0, guess - endYear(ev));
  }

  /** The true year to order a guess by: a span's own year is wherever in
   * it the guess sits (its nearer end if outside). */
  function truthFor(r) {
    return Math.min(Math.max(r.guess, r.ev.year), endYear(r.ev));
  }

  function kindName(kind) { return t('kind.' + (kind || 'other')); }

  // Pixel-art kind icons (js/icons.js, made by tools/icons.py): SVG symbols
  // put in the page once, then <use>d wherever a kind shows.
  var ICON_IDS = {};
  (function () {
    var holder = document.createElement('div');
    holder.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" ' +
      'style="position:absolute" aria-hidden="true">' + (window.ICONS || '') + '</svg>';
    document.body.insertBefore(holder.firstChild, document.body.firstChild);
    ((window.ICONS || '').match(/id="ico-[a-z]+"/g) || []).forEach(function (m) { ICON_IDS[m.slice(8, -1)] = true; });
  })();
  function iconRef(kind) { return '#ico-' + (ICON_IDS[kind] ? kind : 'other'); }

  /** A kind's icon as an <svg>, for HTML. */
  function iconNode(kind, cls) {
    var svgNode = document.createElementNS(NS, 'svg');
    svgNode.setAttribute('class', 'icon' + (cls ? ' ' + cls : ''));
    svgNode.setAttribute('aria-hidden', 'true');
    var use = document.createElementNS(NS, 'use');
    use.setAttribute('href', iconRef(kind));
    svgNode.appendChild(use);
    return svgNode;
  }

  function attrs(node, map) {
    Object.keys(map).forEach(function (k) {
      var v = map[k];
      node.setAttribute(k, typeof v === 'number' ? v.toFixed(1) : v);
    });
    return node;
  }

  var measure = document.createElement('canvas').getContext('2d');
  measure.font = FONT;
  function textWidth(s) { return measure.measureText(s).width; }
  function xTextWidth(s) { return textWidth(s) * XS; }   // at the Explore label size

  // -------------------------------------------------------------------- state
  var stage = $('stage');
  var svg = $('line');
  var view = { from: LO, to: HI };   // the years across the screen
  var vw = 1, vh = 1;
  var axisY = 0;
  var anim = null;

  var waiting = false;           // the splash is up
  var mode = 'play';             // 'play' or 'explore'
  var level = 'medium';          // 'easy', 'medium' or 'hard', or a TESTS key
  var exploreSel = null;         // Explore: the event picked ...
  var exploreFact = '';          // ... and the one fact drawn for it
  var exploreShown = [];         // Explore: the events labelled right now
  var rounds = [];               // this run: { ev, fact, guess (year or null), side (-1 above, 1 below), ... }
  var placeTurn = -1;            // the side the next guess placed goes on
  var selected = -1;             // the round picked in the panel or on the line

  // Phones (the CSS breakpoint) place one event at a time: no list, the
  // event's card in the panel, and Lock in fixes it (r.fixed) and deals the
  // next. The run locks in as usual after the last.
  var PHONE = window.matchMedia('(max-width: 820px), (orientation: landscape) and (max-height: 500px)');
  // Phones held sideways (the same query in css/styles.css): no title bar,
  // the line along the bottom and every label above it.
  var LANDSCAPE = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
  var FOOT = 44;                 // landscape: px under the line, for the year numbers
  function single() { return PHONE.matches && mode === 'play' && !locked; }
  /** The event being placed in single mode: the first not yet fixed. */
  function exploreMax() { return PHONE.matches ? EXPLORE_MAX_PHONE : EXPLORE_MAX; }
  function exploreDots() { return PHONE.matches ? EXPLORE_DOTS_PHONE : EXPLORE_DOTS; }
  function current() {
    for (var i = 0; i < rounds.length; i++) if (!rounds[i].fixed) return i;
    return -1;
  }
  var locked = false;            // the guesses are in and the answers showing

  // --------------------------------------------------------------- the camera
  function span() { return view.to - view.from; }
  function width() { return Math.max(1, vw - 2 * PAD); }
  function xOf(year) { return PAD + (year - view.from) / span() * width(); }
  function yearAtF(x) { return view.from + (x - PAD) / width() * span(); }
  function yearAt(x) { return clamp(Math.round(yearAtF(x)), LO, HI); }

  function clampView(v) {
    var s = clamp(v.to - v.from, MIN_SPAN, HI - LO);
    var from = clamp(v.from, LO, HI - s);
    return { from: from, to: from + s };
  }

  function setView(v) {
    view = clampView(v);
    draw();
  }

  /** Zoom about the point under x. At the zoom limits nothing moves: the
   * span is clamped before the view is placed, so a zoom never turns into
   * a pan. */
  function zoomAbout(x, factor) {
    var at = yearAtF(x), s = clamp(span() / factor, MIN_SPAN, HI - LO);
    if (Math.abs(s - span()) < 1e-9) return;
    var u = (x - PAD) / width();
    stopFly();
    setView({ from: at - u * s, to: at - u * s + s });
  }

  function fitView() { return { from: LO, to: HI }; }

  /** The view that shows these years with some room either side. */
  function viewFor(years) {
    if (!years.length) return fitView();
    var lo = Math.min.apply(null, years), hi = Math.max.apply(null, years);
    var pad = Math.max(10, (hi - lo) * 0.08);
    return { from: lo - pad, to: hi + pad };
  }

  var flyTarget = null;          // where the running flyTo is heading

  /** Stop a running flyTo, so the next glide starts from where the view is. */
  function stopFly() {
    if (anim) cancelAnimationFrame(anim);
    anim = flyTarget = null;
  }

  function flyTo(target, ms) {
    var a = { from: view.from, to: view.to }, b = clampView(target);
    var t0 = performance.now(), dur = ms === undefined ? 450 : ms;
    if (anim) cancelAnimationFrame(anim);
    flyTarget = b;
    function step(now) {
      var u = dur > 0 ? Math.min(1, (now - t0) / dur) : 1;
      var e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
      view = { from: a.from + (b.from - a.from) * e, to: a.to + (b.to - a.to) * e };
      render();
      if (u < 1) anim = requestAnimationFrame(step);
      else anim = flyTarget = null;
    }
    anim = requestAnimationFrame(step);
  }

  /** Zoom about x as a short glide (buttons and keys). Presses during a
   * glide build on where it is heading, so they add up. */
  function zoomGlide(x, factor) {
    var base = anim && flyTarget ? flyTarget : view;
    var u = (x - PAD) / width(), baseSpan = base.to - base.from;
    var at = base.from + u * baseSpan, s = clamp(baseSpan / factor, MIN_SPAN, HI - LO);
    if (Math.abs(s - baseSpan) < 1e-9) return;
    flyTo({ from: at - u * s, to: at - u * s + s }, ZOOM_MS);
  }

  function resize() {
    var box = stage.getBoundingClientRect();
    vw = Math.max(1, box.width);
    vh = Math.max(1, box.height);
    svg.setAttribute('viewBox', '0 0 ' + vw + ' ' + vh);
    draw();
  }

  // ----------------------------------------------------------------- scenery
  /* The landscape the timeline stands on: pixel-art buildings, ships and
   * trees (js/scenery.js, made by tools/scenery.py) at the years they
   * belong to, standing on the axis, with the earth cut away below it.
   * Like Explore's labels, what shows is worked out over the whole
   * era per zoom step, so panning only slides it. */
  var SCENE = window.SCENERY || { palette: {}, sprites: {} };
  var SCENE_SCALE = 2;           // screen px per art pixel
  /* Zoomed out, the land shrinks: the art comes in tiers (full, 1/2, 1/3
   * size; tools/scenery.py makes the small ones) and every px distance in
   * the layout shrinks with it, so a wide view shows many tiny villages.
   * [view span in years from which, shrink]. Crossing into another tier
   * (or any zoom step) dissolves the old layout into the new over MORPH_MS. */
  var SCENE_TIERS = [[0, 1], [260, 2], [600, 3]];
  var MORPH_MS = 260;
  var T = 0;                     // the tier being laid out
  function tpx(v) { return v / SCENE_TIERS[T][1]; }   // a layout distance in px, at tier T
  var SCENE_GAP = 10;            // px kept clear between sprites
  var SCENE_REPEAT = 240;        // px within which a landmark kind does not repeat
  var TOWN_EVERY = [40, 90];     // years between towns early on (halving by 1500) ...
  var CITY_FROM = 1600;          // ... and from here, one continuous city:
  /* The city's street, dealt once: runs of three to six houses between
   * Renaissance and late-Gothic landmarks. */
  var CITY_LANE_EVERY = 3;       // about one building in this many has open ground after it ...
  var CITY_LANE = [12, 36];      // ... this many px wide
  var CITY_STREET = (function () {
    var rnd = seededRandom('city'), out = [];
    var landmarks = ['baroque', 'palazzo', 'dome', 'gothic', 'palazzo', 'baroque', 'tudor_manor'];
    var houses = ['townhouse', 'gabled_house', 'townhouse', 'stone_house', 'gabled_house', 'timber_house'];
    for (var k = 0; k < 60; k++) {
      out.push(landmarks[Math.floor(rnd() * landmarks.length)]);
      for (var h = 3 + Math.floor(rnd() * 4); h > 0; h--) {
        var next;                                            // never the same house twice running
        do { next = houses[Math.floor(rnd() * houses.length)]; } while (next === out[out.length - 1]);
        out.push(next);
      }
    }
    return out.filter(function (n) { return SCENE.sprites[n]; });
  })();
  var TOWN_SPACE = 120;          // ... px of open country kept between two towns
  var TOWN_GAP = 2;              // ... px between buildings in a town
  var SEA_CHANCE = 0.35;         // share of gaps between towns that hold a sea ...
  var SEA_SHARE = 0.45;          // ... taking this much of the gap, in years ...
  var SEA_PX = [150, 460];       // ... but this wide in px at least and at most
  var SEA_EDGE = 26;             // px of open water kept at either end, free of boats
  var SEA_SHORE = 24;            // ... with this much land kept clear round it
  var COUNTRY_EVERY = [0.3, 1.2]; // years between candidate clumps of countryside ...
  var COUNTRY_PX = 90;           // ... of which those at least this far apart show
  var BOAT_SINK = 8;             // px a boat's hull sits below the waterline
  var UNDER_EVERY = [5, 16];     // years between candidate finds deep in the earth ...
  var UNDER_GAP = 18;            // px kept clear between things underground ...
  var DEEP_GAP = 40;             // ... and between finds in the deep earth, where a
  var DEEP_REPEAT = 320;         // ... kind does not repeat within this many px
  var HOSTS = SCENE.hosts || {}; // surface kind -> what it has beneath / beside it
  var ART_CLEAR = 104;           // labels start this far above the line, clear of the buildings ...
  var ART_CLEAR_LANDSCAPE = 64;  // ... (sideways phones: less, the screen is short; tall art may reach the labels)
  function artClear() { return LANDSCAPE.matches ? ART_CLEAR_LANDSCAPE : ART_CLEAR; }
  var GROUND_CLEAR = 80;         // ... and this far below it, clear of the art underground and seas
  var SKY_BANDS = 16;            // flat colour bands in the sky
  var SEA_DEPTH = 64;            // px a sea basin reaches below the line
  var TOWN_CUT = 6;              // px past a town's outer buildings that still counts as under it
  var sceneCanvas = $('scenery');
  var sceneCtx = sceneCanvas.getContext('2d');
  var sceneArt = {};             // name -> a 1x canvas of the sprite ...
  var sceneMini = {};            // ... and of its smaller tiers, [1/2, 1/3]

  var SKY_ART = SCENE.sky || {};
  function spriteCanvas(sp) {
    var c = document.createElement('canvas');
    c.width = sp.w;
    c.height = sp.h;
    var cx = c.getContext('2d');
    for (var i = 0; i < sp.px.length; i++) {
      var ch = sp.px.charAt(i);
      if (ch === '.') continue;
      cx.fillStyle = SCENE.palette[ch];
      cx.fillRect(i % sp.w, Math.floor(i / sp.w), 1, 1);
    }
    return c;
  }
  [SCENE.sprites, SKY_ART].forEach(function (set) { Object.keys(set).forEach(function (name) {
    sceneArt[name] = spriteCanvas(set[name]);
    sceneMini[name] = (set[name].tiers || []).map(spriteCanvas);
  }); });
  /** A sprite's art at tier t: its size in art px and its canvas. */
  function tierArt(name, t) {
    var sp = SCENE.sprites[name];
    return t && sp.tiers ? sp.tiers[t - 1] : sp;
  }
  function tierCanvas(name, t) { return t && sceneMini[name].length ? sceneMini[name][t - 1] : sceneArt[name]; }

  /* The land is dealt once from a fixed seed as towns and countryside.
   *
   * A town sits at one year: a landmark of its era (church, castle,
   * cathedral...) with houses packed either side, and sometimes a second
   * landmark or a ship at the quay. Its members are laid out in screen px
   * round that year, so a town looks the same at any zoom. Between towns,
   * the country: small clumps of trees, haystacks, sheep and (later)
   * windmills at their own years, thinly spread.
   *
   * Each place: { name, year, dx (px from the year's x to the sprite's
   * left), rank, group }. When things crowd, rank decides: bigger towns'
   * landmarks first, then their houses from the middle out, then the
   * country. Towns keep TOWN_SPACE px of open country between them, so
   * at every zoom the line reads as towns with farmland in between. */
  function kindsFor(role, year) {
    return Object.keys(SCENE.sprites).filter(function (n) {
      var sp = SCENE.sprites[n];
      return sp.role === role && year >= sp.from && year <= sp.to;
    });
  }

  function pickKind(names, rnd, avoid) {
    var pool = names.filter(function (n) { return (avoid || []).indexOf(n) < 0; });
    if (!pool.length) pool = names;
    var total = pool.reduce(function (t, n) { return t + SCENE.sprites[n].weight; }, 0);
    var roll = rnd() * total;
    for (var i = 0; i < pool.length; i++) {
      roll -= SCENE.sprites[pool[i]].weight;
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  function spriteW(name) { return tierArt(name, T).w * SCENE_SCALE; }
  function spriteH(name) { return tierArt(name, T).h * SCENE_SCALE; }
  function placeW(p) { return p.w || spriteW(p.name); }

  /** The land at tier T (the same seed, so the same towns and kinds at
   * every tier; only the px offsets differ). Cached per tier. */
  var placesByTier = [];
  function scenePlacesAt(t) {
    T = t;
    return placesByTier[t] || (placesByTier[t] = buildPlaces());
  }
  function buildPlaces() {
    var rnd = seededRandom('scenery'), rndU = seededRandom('underground'), out = [], group = 0, recent = [];
    // Towns come closer together and grow as the centuries pass (growth
    // 0 before 700 .. 1 by 1500); from CITY_FROM the land is one city.
    function growth(year) { return Math.max(0, Math.min(1, (year - 700) / 800)); }
    var townYears = [];
    for (var y = LO + 10 + rnd() * 20; y < CITY_FROM - 12; ) {
      townYears.push(y);
      var g = growth(y);
      y += (TOWN_EVERY[0] + rnd() * (TOWN_EVERY[1] - TOWN_EVERY[0])) * (1 - 0.35 * g);
    }
    townYears.forEach(function (year) {
      group += 1;
      var g = growth(year);
      var size = rnd();                                     // 0 hamlet .. 1 city
      var landmarks = kindsFor('landmark', year);
      if (!landmarks.length) return;
      var main = pickKind(landmarks, rnd, recent);
      recent = [main].concat(recent).slice(0, 2);
      var members = [{ name: main, rank: 100 + size * 20 }];
      var yards = kindsFor('yard', year);
      if (hosts('yard', main) && yards.length && rndU() < 0.75) {
        members.push({ name: pickKind(yards, rndU), rank: 96 + size * 20 });
      }
      if (size > 0.6 - 0.4 * g) {                           // a big town: a second landmark
        var second = pickKind(landmarks, rnd, [main]);
        if (second !== main) members.push({ name: second, rank: 90 + size * 20 });
      }
      var houses = kindsFor('house', year);
      var n = 1 + Math.round(size * 4) + Math.round(g * size * 5);
      for (var h = 0; h < n && houses.length; h++) {
        members.push({ name: pickKind(houses, rnd), rank: 60 + size * 20 - h * 2 });
      }
      // Lay out: the main landmark centred on the year, the rest added
      // alternately to whichever side is shorter.
      var left = -spriteW(main) / 2, right = spriteW(main) / 2;
      members.forEach(function (m, k) {
        var w = spriteW(m.name);
        if (k === 0) { m.dx = left; return; }
        if (right - 0 <= -left) { m.dx = right + tpx(TOWN_GAP); right += tpx(TOWN_GAP) + w; }
        else { left -= tpx(TOWN_GAP) + w; m.dx = left; }
      });
      var mainPlace = null;
      members.forEach(function (m) {
        var place = { name: m.name, year: year, dx: m.dx, rank: m.rank, group: group, growth: g,
                      landmark: SCENE.sprites[m.name].role === 'landmark' };
        if (!mainPlace) mainPlace = place;
        else if (SCENE.sprites[m.name].role === 'yard') place.host = mainPlace;   // no yard without its church
        out.push(place);
        // Beneath it: a crypt under a church, graves under its yard, now
        // and then a cellar under a stone house.
        var role = hosts('crypt', m.name) ? 'crypt' : SCENE.sprites[m.name].role === 'yard' ? 'grave'
          : hosts('cellar', m.name) && rndU() < 0.35 ? 'cellar' : null;
        var below = role ? kindsFor(role, year) : [];
        if (below.length && (role !== 'crypt' || rndU() < 0.8)) {
          var u = pickKind(below, rndU);
          out.push({ name: u, year: year, dx: m.dx + (spriteW(m.name) - spriteW(u)) / 2, depth: 0,
                     rank: m.rank - 200, group: group, under: true, host: place });
        }
      });
    });
    // Seas: in some of the gaps between towns, a stretch of water let into
    // the land (SEA_SHARE of the gap in years, SEA_PX wide at most) with a
    // few boats of the age on it, spread across it.
    for (var ti = 0; ti + 1 < townYears.length; ti++) {
      var gapYears = townYears[ti + 1] - townYears[ti];
      if (rnd() > SEA_CHANCE) continue;
      group += 1;
      var sy = townYears[ti] + gapYears / 2;
      out.push({ name: 'sea', year: sy, years: gapYears * SEA_SHARE, rank: 79 + rnd(), group: group, sea: true });
      var boats = kindsFor('ship', sy), nb = 1 + Math.floor(rnd() * 3);
      for (var bt = 0; bt < nb && boats.length; bt++) {
        out.push({ name: pickKind(boats, rnd), year: sy, frac: (bt + 0.4 + rnd() * 0.2) / nb, rank: 78 - bt, group: group, boat: true });
      }
    }
    // The country: candidate clumps closely spaced in years; how many show
    // is set in px (COUNTRY_PX), so it looks equally sparse at every zoom.
    for (var cy = LO; cy < CITY_FROM - 4; cy += COUNTRY_EVERY[0] + rnd() * (COUNTRY_EVERY[1] - COUNTRY_EVERY[0])) {
      group += 1;
      var farm = kindsFor('farm', cy), kind = pickKind(farm, rnd);
      var count = SCENE.sprites[kind].w > 20 ? 1 : 1 + Math.floor(rnd() * 3), x = 0;
      for (var c = 0; c < count; c++) {
        var name = c && (kind === 'oak' || kind === 'pine') ? (rnd() < 0.5 ? 'oak' : 'pine') : kind;
        out.push({ name: name, year: cy, dx: x, rank: rnd() * 10 - c, group: group, landmark: false, country: true });
        x += spriteW(name) - SCENE_SCALE * 2;               // clumped: just touching
      }
    }
    // Deep in the earth, at their own years: catacombs, old burials,
    // hoards, plague pits, wells and pits from the surface.
    for (var uy = LO; uy < HI; uy += UNDER_EVERY[0] + rndU() * (UNDER_EVERY[1] - UNDER_EVERY[0])) {
      var finds = kindsFor('deep', uy);
      if (!finds.length) continue;
      group += 1;
      var f = pickKind(finds, rndU), top = SCENE.sprites[f].top;
      out.push({ name: f, year: uy, dx: -spriteW(f) / 2, rank: -300 + rndU() * 10 + (SCENE.sprites[f].boost || 0), group: group, under: true,
                 depth: 0, top: !!top });
    }
    return out.sort(function (a, b) { return b.rank - a.rank; });
  }

  function hosts(what, name) { return (HOSTS[what] || []).indexOf(name) >= 0; }

  var sceneCache = { key: '', shown: [] };

  /** Boxes [x0, x1, ...] bucketed by x in BOX_CELL px cells: near() calls
   * test(box) on each box that comes within reach px of x0..x1 (a box may
   * be tested more than once) and says whether any test was true. */
  var BOX_CELL = 256;
  function boxIndex() {
    var cells = new Map();
    return {
      add: function (box) {
        for (var c = Math.floor(box[0] / BOX_CELL), c1 = Math.floor(box[1] / BOX_CELL); c <= c1; c++) {
          var list = cells.get(c);
          if (list) list.push(box); else cells.set(c, [box]);
        }
      },
      near: function (x0, x1, reach, test) {
        for (var c = Math.floor((x0 - reach) / BOX_CELL), c1 = Math.floor((x1 + reach) / BOX_CELL); c <= c1; c++) {
          var list = cells.get(c);
          if (list) for (var i = 0; i < list.length; i++) if (test(list[i])) return true;
        }
        return false;
      }
    };
  }

  /** The places that show at this zoom step: best rank first, each kept
   * only if it clears what is already kept (members of one town or clump
   * may touch; different groups keep SCENE_GAP apart) and, for landmarks,
   * is not the same kind as another town's within SCENE_REPEAT px. */
  function scenePlacesShown() {
    var step = Math.ceil(Math.log(span()) / Math.log(EXPLORE_ZOOM));
    var perYear = width() / Math.pow(EXPLORE_ZOOM, step);
    var tier = 0;
    SCENE_TIERS.forEach(function (t, i) { if (Math.pow(EXPLORE_ZOOM, step) >= t[0]) tier = i; });
    var key = step + ':' + Math.round(width());
    if (sceneCache.key === key) { T = sceneCache.tier; return sceneCache.shown; }
    var scenePlaces = scenePlacesAt(tier);
    var kept = [], seaKept = {}, under = [], keptSet = new Set(), seas = [];
    // Spatial indexes over the kept boxes, so each place is tested only
    // against those within the widest gap or repeat distance of it.
    var keptNear = boxIndex(), underNear = boxIndex();
    var keptReach = Math.max(tpx(SCENE_REPEAT), TOWN_SPACE, tpx(SEA_SHORE), tpx(COUNTRY_PX), tpx(SCENE_GAP), SCENE_SCALE) + 1;
    var underReach = Math.max(tpx(DEEP_REPEAT), tpx(DEEP_GAP), tpx(UNDER_GAP), SCENE_SCALE) + 1;
    /** Keeps an underground place if it is clear of those already kept. */
    function keepUnder(p, x0, dx, w) {
      var y0 = p.depth, y1 = y0 + spriteH(p.name), x1 = x0 + w;
      for (var s = 0; s < seas.length; s++) {               // nothing under a sea
        if (x0 < seas[s][1] + tpx(SEA_SHORE) && x1 > seas[s][0] - tpx(SEA_SHORE)) return;
      }
      if (underNear.near(x0, x1, underReach, function (k) {
        var deep = !p.host && !k[2].host && p.group >= 0 && k[2].group >= 0;
        var gap = k[2].group === p.group ? -SCENE_SCALE : tpx(deep ? DEEP_GAP : UNDER_GAP);
        if (x0 < k[1] + gap && x1 > k[0] - gap && y0 < k[6] + gap && y1 > k[5] - gap) return true;
        return deep && k[2].name === p.name && x0 < k[1] + tpx(DEEP_REPEAT) && x1 > k[0] - tpx(DEEP_REPEAT);
      })) return;
      var u = [x0, x1, p, dx, w, y0, y1];
      under.push(u);
      underNear.add(u);
    }
    scenePlaces.forEach(function (p) {
      if (p.host && !keptSet.has(p.host)) return;            // only with its host
      if (p.under) {
        keepUnder(p, p.year * perYear + p.dx, p.dx, placeW(p));
        return;
      }
      // Where it goes at this step: most places sit at a fixed px offset;
      // a sea's width follows its years (clamped), and boats spread on it.
      var dx = p.dx, w = p.sea ? 0 : placeW(p);
      if (p.sea) {
        w = Math.min(tpx(SEA_PX[1]), Math.max(tpx(SEA_PX[0]), p.years * perYear));
        dx = -w / 2;
      } else if (p.boat) {
        var sea = seaKept[p.group];
        if (!sea) return;                                    // boats only on a sea that shows
        var edge = tpx(SEA_EDGE), lip = tpx(8);
        if (w > sea.w - 2 * edge && p.name !== 'rowboat') {
          p = { name: 'rowboat', year: p.year, frac: p.frac, rank: p.rank, group: p.group, boat: true };
          w = placeW(p);                                     // a narrow sea gets a fishing boat
        }
        var room = sea.w - 2 * edge;
        dx = sea.dx + edge + p.frac * room - w / 2;
        dx = Math.max(sea.dx + lip, Math.min(dx, sea.dx + sea.w - lip - w));
        if (w > sea.w - 2 * lip) return;
      }
      var x0 = p.year * perYear + dx, x1 = x0 + w;
      if (keptNear.near(x0, x1, keptReach, function (k) {
        if (p.boat && (k[2].sea || k[2].group !== p.group)) return false;   // its sea already made room
        var gap = k[2].group === p.group ? -SCENE_SCALE
          : tpx(p.sea || k[2].sea ? SEA_SHORE
          : p.country && k[2].country ? COUNTRY_PX
          : !p.country && !k[2].country
            ? TOWN_SPACE * (1 - 0.7 * Math.min(p.growth || 0, k[2].growth || 0))   // later towns sit closer
          : SCENE_GAP);
        if (x0 < k[1] + gap && x1 > k[0] - gap) return true;
        return p.landmark && k[2].landmark && k[2].name === p.name && k[2].group !== p.group &&
          x0 < k[1] + tpx(SCENE_REPEAT) && x1 > k[0] - tpx(SCENE_REPEAT);
      })) return;
      var box = [x0, x1, p, dx, w];
      kept.push(box);
      keptNear.add(box);
      keptSet.add(p);
      if (p.sea) { seaKept[p.group] = { dx: dx, w: w }; seas.push(box); }
    });
    // The city: from CITY_FROM to the end of the line, one built-up street
    // laid mostly edge to edge with an odd lane or yard (a landmark every
    // few houses), in px, so it looks the same at every zoom. Anything from before that runs into it goes.
    // The street is in px from CITY_FROM, so it must reach the line's end
    // at the step's closest zoom (span down to 1/EXPLORE_ZOOM of the layout's).
    var start = CITY_FROM * perYear, end = start + (HI - CITY_FROM) * perYear * EXPLORE_ZOOM + PAD + 40;
    kept = kept.filter(function (k) { return k[1] < start - tpx(SCENE_GAP); });
    under = under.filter(function (k) { return k[1] < start - tpx(SCENE_GAP) || !k[2].host && !k[2].top; });
    seas = seas.filter(function (k) { return k[1] < start - tpx(SCENE_GAP); });
    underNear = boxIndex();                               // the city's crypts test against what is left
    under.forEach(function (k) { underNear.add(k); });
    var shown = kept.map(function (k) { return { p: k[2], dx: k[3], w: k[4] }; });
    var x = start, i = 0, crypts = kindsFor('crypt', CITY_FROM), cellars = kindsFor('cellar', CITY_FROM);
    while (x < end) {
      var name = CITY_STREET[i % CITY_STREET.length], w = spriteW(name);
      shown.push({ p: { name: name, year: CITY_FROM, landmark: false }, dx: x - start, w: w });
      // The city's crypts and cellars, from the street's own sequence.
      var hash = Math.imul(i ^ 0x2c1b3c6d, 2654435761) >>> 0;
      var below = hosts('crypt', name) ? crypts : hosts('cellar', name) && hash % 3 === 0 ? cellars : [];
      if (below.length) {
        var u = below[hash % below.length], uw = spriteW(u);
        var up = { name: u, year: CITY_FROM, depth: 0, group: -1 - i, under: true };
        keepUnder(up, x + (w - uw) / 2, x - start + (w - uw) / 2, uw);
      }
      // Now and then a gap: a yard or lane between buildings.
      var lane = (hash >>> 8) % CITY_LANE_EVERY === 0;
      x += w + tpx(lane ? CITY_LANE[0] + ((hash >>> 12) % 4) * (CITY_LANE[1] - CITY_LANE[0]) / 3 : TOWN_GAP);
      i += 1;
    }
    // Where the towns (and the city) stand: things underground show only
    // wholly beneath one.
    var towns = {}, spans = [];
    kept.forEach(function (k) {
      var p = k[2];
      if (p.sea || p.boat || p.country) return;
      var t = towns[p.group] || (towns[p.group] = { x0: k[0], x1: k[1] });
      t.x0 = Math.min(t.x0, k[0]); t.x1 = Math.max(t.x1, k[1]);
    });
    var cut = tpx(TOWN_CUT);
    Object.keys(towns).forEach(function (g) { spans.push({ x0: towns[g].x0 - cut, x1: towns[g].x1 + cut }); });
    spans.push({ x0: start - cut, x1: end });
    under.forEach(function (k) {                          // only under a town, just below it
      if (spans.some(function (t) { return k[0] >= t.x0 && k[1] <= t.x1; })) shown.push({ p: k[2], dx: k[3], w: k[4] });
    });
    sceneCache = { key: key, shown: shown, tier: tier };
    return sceneCache.shown;
  }

  /* The whole stage is a landscape: a banded pixel sky with sun and
   * clouds, two rows of distant hills, the buildings on the line, then
   * the earth below. Sky, clouds and hills drift at a fraction of
   * the pan (parallax) and do not zoom. Day and night follow the player's
   * clock (skyTime): night is the same scene multiplied by DUSK_TINT, with
   * stars and a moon. */
  // Every colour here is in the art palette (tools/palette.py, 32 colours);
  // in-between shades are ordered dithers of two palette colours.
  var DAY = {
    sky: ['#6fa3d6', '#a9cbe8', '#d6e4ea'],
    farHills: '#a9cbe8', nearHills: '#8fb86a'
  };
  var WATER = ['#6fa3d6', '#4a7cc4', '#294d86'];   // surface to deep
  var DUSK_TINT = '#5b6aa0';       // multiplied over the day scene in dark mode ...
  var EARTH_DUSK = '#a8a2b4';      // ... and over the earth below the line
  /* Day and night by the player's clock. Sunrise and sunset are for about
   * 50N on today's date (8h of day at midwinter, 16.5h at midsummer). The
   * light changes over TWILIGHT hours centred on each; the sun crosses the
   * sky by day, the moon by night. Night falls in NIGHT_STEPS even steps
   * of the multiply tint (each a palette swap, like full night), and the
   * sky warms by swapping its ramp stops - never a dither of day over
   * night, which reads as a grid of dark dots. */
  var TWILIGHT = 1.2;              // hours the light takes to change
  var NIGHT_STEPS = 6;             // the light dims in this many steps
  var WARM_SKIES = [               // the sky's ramp, top to horizon, warming towards sunrise and sunset
    ['#6fa3d6', '#a9cbe8', '#d6e4ea'],
    ['#6fa3d6', '#a9cbe8', '#d6e4ea', '#e8b88e'],
    ['#6fa3d6', '#a9cbe8', '#e8b88e', '#e2762a']
  ];
  var SUN_NOON = 12.2;             // local clock hour of midday (an hour later in summer time)
  var CLOCK_MS = 60000;            // the sky is redrawn this often
  var clockHour = null;            // a fixed hour (TimelineGuesser.setHour), else the clock
  function skyTime() {
    var now = new Date();
    var h = clockHour != null ? clockHour : now.getHours() + now.getMinutes() / 60;
    var doy = (now - new Date(now.getFullYear(), 0, 0)) / 864e5;
    var dayLen = 12.25 + 4.25 * Math.cos(2 * Math.PI * (doy - 172) / 365);
    var y = now.getFullYear();
    var std = Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset());
    var noon = SUN_NOON + (now.getTimezoneOffset() < std ? 1 : 0);
    var rise = noon - dayLen / 2, set = noon + dayLen / 2;
    var night = h < noon ? clamp(0.5 - (h - rise) / TWILIGHT, 0, 1) : clamp(0.5 + (h - set) / TWILIGHT, 0, 1);
    var warm = clamp(1 - Math.min(Math.abs(h - rise), Math.abs(h - set)) / TWILIGHT, 0, 1);
    return {
      night: night, warm: warm,
      sun: (h - rise) / dayLen,                                  // 0..1 while up
      moon: (((h - set) % 24) + 24) % 24 / (24 - dayLen)         // 0..1 while up
    };
  }
  /* The earth under the line, cut away like a dig's section: a strip of
   * trodden dirt, then topsoil, subsoil, clay and rock in wavy strata, flecked
   * with stones. Crypts, graves and finds (role crypt/grave/cellar/deep)
   * are drawn into it. */
  var EARTH_TURF = 4;              // px of turf at the top of the cut
  var STRATA = [                   // [px below the turf, colour]: each runs to the next
    [0, '#8a5a32'], [34, '#6a4321'], [130, '#4a331f']
  ];
  var earthNoise = (function () {  // a tile of pebbles and darker flecks
    var t = document.createElement('canvas'), rnd = seededRandom('earth');
    t.width = t.height = 64;
    var cx = t.getContext('2d');
    for (var i = 0; i < 70; i++) {
      var r = rnd();
      cx.fillStyle = r < 0.45 ? '#2e2119' : r < 0.85 ? '#8a5a32' : '#857e71';
      var big = r >= 0.85 ? 4 : 2;
      cx.fillRect(Math.floor(rnd() * 32) * 2, Math.floor(rnd() * 32) * 2, big, 2);
    }
    return t;
  })();

  /* Bedrock: below ROCK_DEPTH px (under the turf) the dirt gives way to
   * fractured grey stone with a craggy top, on its own tile (no dirt
   * flecks). */
  var ROCK_DEPTH = 230;
  var rockTile = (function () {
    // Fractured stone: 2px cells grouped round random seeds on a 64px
    // torus (so the tile repeats seamlessly); where a cell's nearest seed
    // differs from the one above or left of it is a crack, and each stone
    // catches light on its upper edge. 128px, so the repeat doesn't show.
    var t = document.createElement('canvas'), rnd = seededRandom('rock');
    var N = 64, seeds = [];
    t.width = t.height = N * 2;
    for (var i = 0; i < 52; i++) seeds.push({ x: rnd() * N, y: rnd() * N * 0.9, tone: rnd() });
    function owner(x, y) {
      var best = 0, bd = Infinity;
      seeds.forEach(function (sd, k) {
        var dx = Math.abs(x - sd.x), dy = Math.abs(y - sd.y);
        dx = Math.min(dx, N - dx); dy = Math.min(dy, N - dy);
        var d = dx * dx + dy * dy * 1.8;            // stones lie flatter than tall
        if (d < bd) { bd = d; best = k; }
      });
      return best;
    }
    var own = [];
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) own[y * N + x] = owner(x + 0.5, y + 0.5);
    var cx = t.getContext('2d');
    for (y = 0; y < N; y++) for (x = 0; x < N; x++) {
      var o = own[y * N + x];
      var up = own[((y + N - 1) % N) * N + x], left = own[y * N + (x + N - 1) % N];
      var below = own[((y + 1) % N) * N + x];
      cx.fillStyle = o !== up || o !== left ? '#2e2119'                 // crack
        : below !== o ? '#4a5664'                                       // shadowed underside
        : own[((y + N - 2) % N) * N + x] !== o ? (seeds[o].tone < 0.6 ? '#857e71' : '#b8b1a3')   // lit top edge
        : seeds[o].tone < 0.6 ? '#5e584e' : '#857e71';
      cx.fillRect(x * 2, y * 2, 2, 2);
    }
    for (i = 0; i < 60; i++) {                      // a few specks
      x = Math.floor(rnd() * N); y = Math.floor(rnd() * N);
      if (own[y * N + x] === own[((y + N - 1) % N) * N + x]) {
        cx.fillStyle = rnd() < 0.5 ? '#b8b1a3' : '#4a5664';
        cx.fillRect(x * 2, y * 2, 2, 2);
      }
    }
    return t;
  })();

  function drawEarth(c, top, drift) {
    c.fillStyle = '#6a4321';                         // a trodden dirt surface
    c.fillRect(0, top, vw, EARTH_TURF);
    c.fillStyle = '#4a331f';
    c.fillRect(0, top + EARTH_TURF - 2, vw, 2);
    var y0 = top + EARTH_TURF;
    for (var si = 0; si < STRATA.length; si++) {
      var d = STRATA[si][0];
      if (y0 + d > vh) break;
      c.fillStyle = STRATA[si][1];
      for (var x = 0; x < vw; x += 2) {
        var wave = si ? Math.round(hillHeight(x + drift, si * 1.9) / 4) * 2 : 0;
        c.fillRect(x, y0 + d + wave, 2, vh - y0 - d - wave);
      }
    }
    c.save();
    c.fillStyle = c.createPattern(earthNoise, 'repeat');
    c.translate(Math.round(-drift) % 64, y0);
    c.fillRect(-64, 0, vw + 128, vh - y0);
    c.restore();
    // Bedrock, over the dirt: a craggy top in 2px columns (stepped, with an
    // ink edge), then the stone.
    var ry = y0 + ROCK_DEPTH;
    if (ry - 30 < vh) {
      var rock = c.createPattern(rockTile, 'repeat');
      for (var rx = 0; rx < vw; rx += 2) {
        var u = rx + drift;
        var crag = Math.round((hillHeight(u * 1.7, 5.3) + 6 * Math.abs(((u / 14) % 2 + 2) % 2 - 1)) / 4) * 4;
        var yy = ry - crag;
        c.fillStyle = '#1c130c';
        c.fillRect(rx, yy - 2, 2, 2);
        c.save();
        c.translate(Math.round(-drift) % 128, ry);
        c.fillStyle = rock;
        c.fillRect(rx - Math.round(-drift) % 128, yy - ry, 2, vh - yy);
        c.restore();
      }
    }
  }
  var skyBits = (function () {     // clouds and stars, at fixed spots in a wide loop
    var rnd = seededRandom('sky'), names = Object.keys(SKY_ART), clouds = [], stars = [];
    for (var i = 0; i < 9; i++) clouds.push({ name: names[i % names.length], u: rnd(), v: 0.08 + rnd() * 0.5, depth: 0.15 + rnd() * 0.2 });
    for (var k = 0; k < 90; k++) stars.push({ u: rnd(), v: rnd() * 0.75, big: rnd() < 0.15 });
    return { clouds: clouds, stars: stars };
  })();

  setInterval(function () { draw(); }, CLOCK_MS);

  /** A crescent in 2px steps: a disc of radius r with a disc of radius
   * r2, offset by (ox, oy), taken out of it. */
  function pixelCrescent(c, cx, cy, r, ox, oy, r2, colour) {
    c.fillStyle = colour;
    for (var dy = -r; dy < r; dy += 2) {
      var half = Math.round(Math.sqrt(Math.max(0, r * r - (dy + 1) * (dy + 1))) / 2) * 2;
      var sy = dy + 1 - oy, sh = sy * sy < r2 * r2 ? Math.round(Math.sqrt(r2 * r2 - sy * sy) / 2) * 2 : -1;
      var a = cx - half, b = cx + half;
      if (sh < 0) { c.fillRect(a, cy + dy, b - a, 2); continue; }
      var s0 = cx + ox - sh, s1 = cx + ox + sh;
      if (s0 > a) c.fillRect(a, cy + dy, Math.min(b, s0) - a, 2);
      if (s1 < b) c.fillRect(Math.max(a, s1), cy + dy, b - Math.max(a, s1), 2);
    }
  }

  /** A filled circle in 2px steps. */
  function pixelDisc(c, cx, cy, r, colour) {
    c.fillStyle = colour;
    for (var dy = -r; dy < r; dy += 2) {
      var half = Math.round(Math.sqrt(Math.max(0, r * r - (dy + 1) * (dy + 1))) / 2) * 2;
      c.fillRect(cx - half, cy + dy, half * 2, 2);
    }
  }

  /** A fill a share t of the way from palette colour a to b: a 4x4 ordered
   * (Bayer) dither in 2px cells, so no new colour appears. Cached. */
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  var ditherCache = {};
  function dither(c, a, b, t) {
    var lv = Math.max(0, Math.min(16, Math.round(t * 16)));
    if (lv === 0) return a;
    if (lv === 16) return b;
    // The tile is drawn at device pixels and the pattern scaled back down,
    // so it lands 1:1 on the screen: a pattern stretched by the canvas's
    // dpr transform is smoothed, which smears the cells (and, multiplied
    // over the scene, leaves a dark grid where clear cells meet tinted).
    var d = Math.max(1, Math.round(window.devicePixelRatio || 1));
    var key = a + b + lv + '@' + d;
    if (!ditherCache[key]) {
      var tile = document.createElement('canvas');
      tile.width = tile.height = 8 * d;
      var tx = tile.getContext('2d');
      tx.fillStyle = a;
      tx.fillRect(0, 0, 8 * d, 8 * d);
      tx.fillStyle = b;
      for (var i = 0; i < 16; i++) if (BAYER[i] < lv) tx.fillRect((i % 4) * 2 * d, (i >> 2) * 2 * d, 2 * d, 2 * d);
      var pat = c.createPattern(tile, 'repeat');
      if (d > 1 && pat.setTransform) pat.setTransform(new DOMMatrix().scale(1 / d));
      ditherCache[key] = pat;
    }
    return ditherCache[key];
  }
  /** A share t (0..1) down a ramp of palette colours, dithered between stops. */
  function ramp(c, stops, t) {
    var at = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    var lo = Math.min(stops.length - 2, Math.floor(at));
    return dither(c, stops[lo], stops[lo + 1], at - lo);
  }

  /** '#rrggbb' a share t of the way from a to b (a tint to multiply by). */
  function mixHex(a, b, t) {
    var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), out = '#';
    for (var sh = 16; sh >= 0; sh -= 8) {
      var v = Math.round(((x >> sh) & 255) * (1 - t) + ((y >> sh) & 255) * t);
      out += (v < 16 ? '0' : '') + v.toString(16);
    }
    return out;
  }

  /** A sea let into the land: sandy shelving shores, water from the line
   * down through the field band, a lighter surface and a few wave flecks
   * fixed to the water. */
  function drawSea(c, it, ground, band, k) {
    var p = it.p, x0 = Math.round(xOf(p.year) + it.dx), w = Math.round(it.w), x1 = x0 + w;
    if (x0 > vw || x1 < 0) return;
    k = k || 1;
    function px(v) { return Math.max(2, Math.round(v / k / 2) * 2); }   // a distance at this tier, even px
    // A basin: sandy banks shelving in, the water narrowing as it deepens.
    var depth = Math.max(12, Math.round((band + 10) / k / 4) * 4);
    function inset(y) { return Math.round(Math.pow(y / depth, 2.2) * w * 0.32 / 2) * 2; }
    for (var y = 0; y < depth; y += 4) {
      var t = y / depth, e = inset(y);
      c.fillStyle = '#d6c38a';                                 // sand
      c.fillRect(x0 + e - px(6), ground + 2 + y, w - 2 * e + 2 * px(6), 4);
      c.fillStyle = ramp(c, WATER, t);                          // water, deepening
      c.fillRect(x0 + e, ground + 2 + y, w - 2 * e, 4);
    }
    c.fillStyle = '#a9cbe8';                                   // surface
    c.fillRect(x0 + px(8), ground + 2, w - 2 * px(8), 2);
    c.fillStyle = '#d6e4ea';                                   // wave flecks
    for (var i = 0; i < w / px(26); i++) {
      var h = Math.imul((p.group * 131 + i) ^ 0x5bd1e995, 2654435761) >>> 0;
      var wy = ground + px(8) + ((h >>> 8) % Math.max(1, depth - px(24))), e2 = inset(wy - ground) + px(6);
      var wx = x0 + e2 + (h % Math.max(1, w - 2 * e2 - px(6)));
      c.fillRect(wx, wy, px(6), 2);
    }
  }

  // How far behind the line each hill row (far, near) stands, as a share of
  // the camera's distance at the whole-era view. Fully zoomed out they pan
  // at 1/(1+d) of the line's pace (0.4, 0.67); zoomed right in they grow
  // to (1+d)/d their height (1.67x, 3x).
  var HILL_DEPTH = [1.5, 0.5];

  function hillHeight(u, seed) {
    return 10 + 9 * Math.sin(u / 97 + seed) + 6 * Math.sin(u / 41 + seed * 2) + 3 * Math.sin(u / 17 + seed * 3);
  }

  var morph = { key: '', shown: [], tier: 0, from: null, t0: 0 };
  var morphLayers = [];
  /** A cleared offscreen layer the size of the scene canvas, in CSS px. */
  function morphLayer(i, dpr) {
    var l = morphLayers[i] || (morphLayers[i] = document.createElement('canvas').getContext('2d'));
    if (l.canvas.width !== sceneCanvas.width || l.canvas.height !== sceneCanvas.height) {
      l.canvas.width = sceneCanvas.width;
      l.canvas.height = sceneCanvas.height;
    }
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.clearRect(0, 0, l.canvas.width, l.canvas.height);
    l.setTransform(dpr, 0, 0, dpr, 0, 0);
    l.imageSmoothingEnabled = false;
    return l;
  }

  /** The places of one layout at tier t: things underground, seas over
   * the earth, buildings and trees on the line, boats in the water. */
  function drawPlaces(c, shown, t, ground, band) {
    var k = SCENE_TIERS[t][1], sinkPx = Math.max(2, Math.round(BOAT_SINK / k / 2) * 2);
    shown.forEach(function (it) {
      var p = it.p;
      if (!p.under) return;
      var sp = tierArt(p.name, t), w = sp.w * SCENE_SCALE, h = sp.h * SCENE_SCALE;
      var x = Math.round(xOf(p.year) + it.dx), y = ground + EARTH_TURF;
      if (x > vw || x + w < 0 || y > vh) return;
      c.drawImage(tierCanvas(p.name, t), x, y, w, h);
    });
    shown.forEach(function (it) { if (it.p.sea) drawSea(c, it, ground, band, k); });
    shown.forEach(function (it) {
      var p = it.p;
      if (p.sea || p.under) return;
      var sp = tierArt(p.name, t), w = sp.w * SCENE_SCALE, h = sp.h * SCENE_SCALE;
      var x = Math.round(xOf(p.year) + it.dx);
      if (x > vw || x + w < 0) return;
      var sink = p.boat ? sinkPx : -SCENE_SCALE;
      c.drawImage(tierCanvas(p.name, t), x, ground - h + sink, w, h);
    });
  }

  /** How far the earth's texture has scrolled, px. It is fixed to the
   * line, not a distant layer, so a pan moves it 1:1 with the surface; but
   * it doesn't zoom, so anchoring it to a year would send it racing when
   * zoomed in. Instead it follows whatever was at the middle of the
   * screen last frame: exact for pans, small and smooth for zooms. */
  var earth = { shift: 0, from: null, to: null };
  function earthShift() {
    if (earth.from !== null) {
      var mid = (view.from + view.to) / 2;
      var before = PAD + (mid - earth.from) / (earth.to - earth.from) * width();
      earth.shift += before - (PAD + width() / 2);
    }
    earth.from = view.from; earth.to = view.to;
    return earth.shift;
  }

  function drawScenery() {
    var dpr = window.devicePixelRatio || 1;
    if (sceneCanvas.width !== Math.round(vw * dpr) || sceneCanvas.height !== Math.round(vh * dpr)) {
      sceneCanvas.width = Math.round(vw * dpr);
      sceneCanvas.height = Math.round(vh * dpr);
    }
    var c = sceneCtx, P = DAY;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.imageSmoothingEnabled = false;
    var ground = Math.round(axisY);
    // How far the scene has panned, in px at the whole-era zoom: parallax
    // layers move by a share of this, so they drift but never zoom.
    var drift = (view.from + view.to) / 2 * (width() / (HI - LO));

    // Sky: SKY_BANDS flat bands blended between the colour stops,
    // lightest at the horizon.
    var bandH = Math.max(4, Math.ceil(ground / SKY_BANDS / 2) * 2);
    var sky = skyTime(), top = Math.round(Math.min(70, ground * 0.25));
    var skyStops = WARM_SKIES[Math.min(WARM_SKIES.length - 1, Math.round(sky.warm * (WARM_SKIES.length - 1)))];
    for (var bi = 0; bi * bandH < ground; bi++) {
      c.fillStyle = ramp(c, skyStops, bi * bandH / ground);
      c.fillRect(0, bi * bandH, vw, bandH);
    }
    /** Where a body u (0..1) of the way across its arc sits: low at the
     * ends (behind the hills), highest at the middle. */
    function arc(u, low) {
      return { x: Math.round(vw * (0.06 + 0.88 * u) / 2) * 2,
               y: Math.round((low - (low - top) * Math.sin(Math.PI * u)) / 2) * 2 };
    }
    // The sun, before the clouds and hills, so it sets behind them.
    if (sky.sun > -0.05 && sky.sun < 1.05) {
      var sp = arc(clamp(sky.sun, 0, 1), ground + 6);
      pixelDisc(c, sp.x, sp.y, 14, sky.warm > 0.5 ? '#e2762a' : '#f4d77a');
    }
    // Clouds, looping round a strip wider than the screen.
    var loop = vw + 300;
    skyBits.clouds.forEach(function (cl) {
      var art = sceneArt[cl.name], w = art.width * 3, h = art.height * 3;
      var x = ((cl.u * loop - drift * cl.depth) % loop + loop) % loop - 150;
      c.drawImage(art, Math.round(x), Math.round(cl.v * (ground - 60)), w, h);
    });
    // Hills: far and pale, then nearer and greener, 2px columns. Each row
    // stands HILL_DEPTH x the whole-era camera distance behind the line, so
    // zooming in (the camera closing on the line) grows them, the near row
    // more, spreading from the screen's middle; and they pan at a share of
    // the line's pace that shrinks as it zooms, as at a real distance.
    var zoomIn = (HI - LO) / span();
    [[P.farHills, HILL_DEPTH[0], 1.7, 26], [P.nearHills, HILL_DEPTH[1], 4.1, 12]].forEach(function (layer) {
      c.fillStyle = layer[0];
      var r = layer[1], grow = (1 + r) / (1 / zoomIn + r);
      var off = drift / (1 + r);                   // the camera, in the row's own units
      for (var x = 0; x < vw; x += 2) {
        var u = off + (x - vw / 2) / grow;
        var h = Math.round((hillHeight(u, layer[2]) + layer[3]) * grow / 2) * 2;
        c.fillRect(x, ground - h, 2, h);
      }
    });

    // Ground: the earth cut away right from the line down.
    var band = Math.min(SEA_DEPTH, vh - ground);
    drawEarth(c, ground, Math.round(earthShift()));
    var shown = scenePlacesShown(), tier = sceneCache.tier;
    if (morph.key !== sceneCache.key) {               // a new layout: dissolve into it
      if (morph.key) morph.from = { shown: morph.shown, tier: morph.tier };
      morph.key = sceneCache.key; morph.shown = shown; morph.tier = tier;
      morph.t0 = morph.from ? performance.now() : 0;
    }
    var mt = morph.from ? (performance.now() - morph.t0) / MORPH_MS : 1;
    if (mt >= 1) {
      morph.from = null;
      drawPlaces(c, shown, tier, ground, band);
    } else {
      // Old and new layouts each on a layer, cut by the same Bayer mask so
      // every pixel is wholly one or the other (no blending, no new colours).
      var lv = Math.round(mt * 16), mask = dither(c, 'rgba(0,0,0,0)', '#000', lv / 16);
      var a = morphLayer(0, dpr), b = morphLayer(1, dpr);
      drawPlaces(a, morph.from.shown, morph.from.tier, ground, band);
      drawPlaces(b, shown, tier, ground, band);
      a.globalCompositeOperation = 'destination-out';
      b.globalCompositeOperation = 'destination-in';
      [a, b].forEach(function (l) {
        l.fillStyle = mask;
        l.fillRect(0, 0, vw, vh);
        l.globalCompositeOperation = 'source-over';
      });
      c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(a.canvas, 0, 0);
      c.drawImage(b.canvas, 0, 0);
      c.restore();
      draw();                                          // keep going until the morph is done
    }

    // Night: the same scene, darkened (over a dither while the light
    // changes), with stars and a moon.
    if (sky.night > 0) {
      // The earth is lit the same by day or night: dimmed a little, not tinted.
      var earthTop = ground + EARTH_TURF;
      c.globalCompositeOperation = 'multiply';
      var q = Math.round(sky.night * NIGHT_STEPS) / NIGHT_STEPS;
      c.fillStyle = mixHex('#ffffff', DUSK_TINT, q);
      c.fillRect(0, 0, vw, earthTop);
      c.fillStyle = mixHex('#ffffff', EARTH_DUSK, q);
      c.fillRect(0, earthTop, vw, vh - earthTop);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = '#d6e4ea';
      var stars = skyBits.stars, nStars = Math.round(stars.length * sky.night * sky.night);
      stars.slice(0, nStars).forEach(function (st) {
        var x = ((st.u * loop - drift * 0.05) % loop + loop) % loop - 150, yy = st.v * (ground - 70);
        c.fillRect(Math.round(x), Math.round(yy), st.big ? 3 : 2, st.big ? 3 : 2);
      });
      // The moon rides above the hills (it is drawn over them, untinted).
      if (sky.night >= 0.5 && sky.moon >= 0 && sky.moon <= 1) {
        var mp = arc(sky.moon, ground - 72);
        pixelCrescent(c, mp.x, mp.y, 12, 7, -4, 10, '#efe4c4');
      }
    }
  }

  // ------------------------------------------------------------------ drawing
  var pending = false;
  function draw() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; render(); });
  }

  /** A tick step that keeps labels TICK_PX apart: 1, 2, 5, 10, 20, 25, 50... */
  function tickStep() {
    var perYear = width() / span();
    var steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000];
    for (var i = 0; i < steps.length; i++) if (steps[i] * perYear >= TICK_PX) return steps[i];
    return steps[steps.length - 1];
  }

  function renderTicks() {
    var g = $('ticks');
    g.textContent = '';
    var step = tickStep();
    var minor = step % 5 === 0 ? step / 5 : step / 2;
    var first = Math.ceil(view.from / minor) * minor;
    // Outside the era the line is still there, but dimmed.
    [[LO, ERA.from], [ERA.to, HI]].forEach(function (r) {
      var x0 = Math.max(0, xOf(r[0])), x1 = Math.min(vw, xOf(r[1]));
      if (x1 > x0) g.appendChild(attrs(el('rect'), { class: 'outside', x: x0, y: 0, width: x1 - x0, height: vh }));
    });
    for (var y = first; y <= view.to; y += minor) {
      var x = xOf(y), major = Math.abs(y / step - Math.round(y / step)) < 1e-6;
      if (major) {
        var label = attrs(el('text'), { class: 'tick-label', x: x, y: axisY + 34 });
        label.textContent = yearName(Math.round(y));
        g.appendChild(label);
      }
      g.appendChild(attrs(el('line'), {
        class: 'tick', x1: x, x2: x, y1: axisY - (major ? 7 : 3.5), y2: axisY + (major ? 7 : 3.5)
      }));
    }
  }

  /** A play label (guess flag or answer) at x: its text wrapped to
   * FLAG_TEXT_W, and its box anchored at the stem, flipped to the stem's
   * left near the right edge (but not past the left one). */
  function flagItem(x, name, tail) {
    var maxW = Math.min(FLAG_TEXT_W, vw - 2 * PILL_PAD - 12);
    var lines = wrapLabel(name, tail, maxW, textWidth);
    var w = Math.max.apply(null, lines.map(textWidth)) + 2 * PILL_PAD;
    var x0 = x + w > vw - 6 ? Math.max(6, x - w) : x - 1;
    return { x: x, lines: lines, x0: x0, x1: x0 + w, w: w, h: PILL_H + (lines.length - 1) * FLAG_LINE_H };
  }

  /** Stacks labels out from the line, each on its own side (it.side: -1
   * above, 1 below), in rows laneH px deep: left to right, each takes the
   * nearest rows clear of those already there (a wrapped label takes
   * more than one). Rows tighten, down to LANE_MIN, until each side fits
   * its room (px). Returns each label's distance out from its side's base. */
  function stack(items, room) {
    // A span's answer claims its whole bracket (reach), not just its pill.
    function lo(it) { return it.reach ? Math.min(it.x0, it.reach[0]) : it.x0; }
    function hi(it) { return it.reach ? Math.max(it.x1, it.reach[1]) : it.x1; }
    var order = items.map(function (it, i) { return i; })
      .sort(function (a, b) { return lo(items[a]) - lo(items[b]); });
    for (var laneH = LANE; ; laneH = Math.max(LANE_MIN, laneH - 2)) {
      var rows = { '-1': [], '1': [] }, off = [], over = false;
      order.forEach(function (i) {
        var it = items[i], st = rows[it.side], h = it.h + (it.reach ? BRACKET : 0);
        var need = Math.ceil((h + 4) / laneH), a = lo(it), b = hi(it);
        function clear(k) {
          for (var l = k; l < k + need; l++) {
            if ((st[l] || []).some(function (o) { return a < o[1] + 4 && b > o[0] - 4; })) return false;
          }
          return true;
        }
        var k = 0;
        while (!clear(k)) k++;
        for (var l = k; l < k + need; l++) (st[l] = st[l] || []).push([a, b]);
        off[i] = k * laneH;
        if (off[i] + h > room[it.side]) over = true;
      });
      if (!over || laneH <= LANE_MIN) return off;
    }
  }

  /** A label's pill and its lines of text. */
  function pillText(g, it, top, pillCls, textCls) {
    g.appendChild(attrs(el('rect'), { class: pillCls, x: it.x0, y: top, width: it.w, height: it.h, rx: 6 }));
    it.lines.forEach(function (line, j) {
      var label = attrs(el('text'), { class: textCls, x: it.x0 + PILL_PAD, y: top + PILL_H / 2 + 4.5 + j * FLAG_LINE_H });
      label.textContent = line;
      g.appendChild(label);
    });
  }

  function grade(points) {
    var share = points / MAX_POINTS;
    return share >= 0.9 ? 'g1' : share >= 0.7 ? 'g2' : share >= 0.4 ? 'g3' : 'g4';
  }

  /** Where the line crosses a sea it runs blue, not dirt brown, and is cut
   * where a boat sits on it, so the hull shows whole. */
  function renderAxisWater() {
    var g = $('axis-water'), cuts = $('axis-cut-boats');
    g.textContent = '';
    cuts.textContent = '';
    attrs($('axis-cut-all'), { x: 0, y: 0, width: vw, height: vh });
    scenePlacesShown().forEach(function (it) {
      if (!it.p.sea && !it.p.boat) return;
      var x0 = Math.round(xOf(it.p.year) + it.dx), x1 = x0 + Math.round(it.w);
      if (x0 > vw || x1 < 0) return;
      if (it.p.boat) cuts.appendChild(attrs(el('rect'), { x: x0, y: axisY - 4, width: x1 - x0, height: 8, fill: '#000' }));
      else g.appendChild(attrs(el('line'), { class: 'axis-water', x1: x0, x2: x1, y1: axisY, y2: axisY }));
    });
  }

  /** Results: "Actual order" in pixel letters, centred in the open sky
   * between the event card (if shown) and the labels' zone over the art.
   * Only while no event is picked: picking one shows its miss instead. */
  function placeActual() {
    // Hidden while a picked event shows its guess and years off.
    var b = $('actual'), show = locked && !exploring() && rounds.length > 0 && !rounds[selected] && !PHONE.matches && !LANDSCAPE.matches;
    b.hidden = !show;
    if (!show) return;
    var s = vw < 600 ? 2 : 3, w = ICON_INFO.actual.w * s, h = ICON_INFO.actual.h * s;
    var svgEl = b.firstChild;
    svgEl.setAttribute('width', w); svgEl.setAttribute('height', h);
    svgEl.setAttribute('viewBox', '0 0 ' + ICON_INFO.actual.w + ' ' + ICON_INFO.actual.h);
    var card = $('target'), above = card.hidden ? 8 : card.offsetTop + card.offsetHeight + 8;
    var below = axisY - artClear() - PILL_H - 8;
    b.style.top = Math.round(Math.max(above, (above + below - h) / 2)) + 'px';
  }

  /** How far down the screen labels must stay: under the event card. */
  function topClear() {
    if (!LANDSCAPE.matches) return TOP_CLEAR;
    var card = $('target');
    return card.hidden ? 52 : card.offsetTop + card.offsetHeight + 8;
  }

  /** Results: a span's answer (a lifetime, say) shows its whole range, not
   * a point: its pill centred under the stretch of it on screen, or null
   * for an event that is a single year. `reach` is the range in px. */
  function spanItem(ev) {
    if (endYear(ev) === ev.year) return null;
    var a = xOf(ev.year), b = xOf(endYear(ev));
    var ca = clamp(a, 6, vw - 6), cb = clamp(b, 6, vw - 6), mid = (ca + cb) / 2;
    var it = flagItem(mid, ev.name, trueName(ev));
    it.x0 = clamp(mid - it.w / 2, 6, Math.max(6, vw - it.w - 6));
    it.x1 = it.x0 + it.w;
    it.reach = [ca, cb];
    it.ends = [a, b];
    return it;
  }

  /** A span's answer: a band along the line from its first year to its
   * last, with a dot at each end, dashed drops from both ends to a bracket
   * that spans the range, and a short tick from the bracket's middle to
   * the pill (top: the pill's top edge). */
  function spanBracket(g, it, top) {
    var a = it.ends[0], b = it.ends[1], ca = it.reach[0], cb = it.reach[1];
    var below = it.side > 0, by = below ? top - BRACKET : top + it.h + BRACKET;
    var mid = clamp((ca + cb) / 2, it.x0 + 8, it.x1 - 8);
    g.appendChild(attrs(el('line'), { class: 'span-halo', x1: a, x2: b, y1: axisY, y2: axisY }));
    g.appendChild(attrs(el('line'), { class: 'span', x1: a, x2: b, y1: axisY, y2: axisY }));
    [a, b].forEach(function (x) {
      if (x < -8 || x > vw + 8) return;   // an end off screen: the band just runs off
      g.appendChild(attrs(el('line'), { class: 'answer-drop', x1: x, x2: x, y1: axisY, y2: by }));
      g.appendChild(attrs(el('circle'), { class: 'answer-foot', cx: x, cy: axisY, r: 4 }));
    });
    var d = 'M' + ca + ' ' + by + 'H' + cb + 'M' + mid + ' ' + by + 'V' + (below ? top : top + it.h);
    g.appendChild(attrs(el('path'), { class: 'answer-bracket', d: d }));
  }

  function render() {
    axisY = Math.round(LANDSCAPE.matches ? vh - FOOT
      : exploring() ? vh / 2 : clamp(vh * 0.5, TOP_CLEAR + 60, vh - BOTTOM_CLEAR - 60));
    attrs($('axis'), { x1: 0, x2: vw, y1: axisY, y2: axisY });
    drawScenery();
    renderAxisWater();
    renderTicks();
    $('span-readout').textContent =
      t('line.span', { from: yearName(Math.round(view.from)), to: yearName(Math.round(view.to)) });
    renderExplore();
    placeActual();

    // The guesses, as flags above the line.
    var flags = $('flags');
    flags.textContent = '';
    // Once locked in, only the picked event's guess shows; phones placing
    // one at a time show only the current one (fixed guesses leave the line).
    var one = single();
    var placed = rounds.filter(function (r, i) { return r.guess !== null && (!locked || i === selected) && !(one && r.fixed); });
    // Each guess keeps the side it was given when placed (they take turns,
    // above and below); once locked in, the one guess shown sits above.
    var items = placed.map(function (r) {
      var it = flagItem(xOf(r.guess), r.ev.name, yearName(r.guess));
      it.r = r; it.side = locked || one || LANDSCAPE.matches ? -1 : r.side || -1;
      return it;
    });
    var room = { '-1': axisY - artClear() - topClear(), '1': vh - BOTTOM_CLEAR - axisY - GROUND_CLEAR };
    var off = stack(items, room);
    // Landscape: the answers stack above the guess flags.
    var flagsUp = items.reduce(function (m, it, i) { return Math.max(m, off[i] + it.h + 6); }, 0);
    items.forEach(function (it, i) {
      var r = it.r, under = it.side > 0;
      var top = under ? axisY + GROUND_CLEAR + off[i] : axisY - artClear() - off[i] - it.h;
      var g = el('g');
      var cls = 'flag';
      if (rounds.indexOf(r) === selected) cls += ' selected';
      if (locked) cls += ' ' + grade(r.points);
      g.setAttribute('class', cls);
      g.setAttribute('data-i', rounds.indexOf(r));
      g.appendChild(attrs(el('line'), { class: 'flag-stem', x1: it.x, x2: it.x, y1: under ? top : top + it.h, y2: axisY }));
      g.appendChild(attrs(el('circle'), { class: 'flag-foot', cx: it.x, cy: axisY, r: 4 }));
      pillText(g, it, top, 'flag-pill', 'flag-text');
      flags.appendChild(g);
    });

    // Once locked in: the true years below the line. Picking one fades the
    // rest and joins it to its guess with a dotted line, labelled in years.
    var answers = $('answers');
    answers.textContent = '';
    if (!locked) return;
    var truths = rounds.map(function (r) {
      var it = spanItem(r.ev) || flagItem(xOf(truthFor(r)), r.ev.name, trueName(r.ev));
      it.r = r; it.side = LANDSCAPE.matches ? -1 : 1;
      return it;
    });
    // Phones: a picked event shows alone with its guess (the rest hidden,
    // not faded), sitting right under the line.
    if (PHONE.matches && selected >= 0) truths = truths.filter(function (it) { return rounds.indexOf(it.r) === selected; });
    var offs = stack(truths, { '-1': axisY - artClear() - topClear() - flagsUp, '1': vh - BOTTOM_CLEAR - axisY - GROUND_CLEAR });
    var unders = document.createDocumentFragment();   // spans' bands and brackets, behind every pill
    truths.forEach(function (it, i) {
      var r = it.r, gap = it.reach ? BRACKET : 0;
      var top = it.side < 0 ? axisY - artClear() - flagsUp - offs[i] - it.h - gap : axisY + GROUND_CLEAR + offs[i] + gap;
      var g = el('g');
      var picked = rounds.indexOf(r) === selected;
      g.setAttribute('class', 'answer ' + grade(r.points) + (picked ? ' selected' : selected >= 0 ? ' faded' : ''));
      g.setAttribute('data-i', rounds.indexOf(r));
      if (it.reach) {
        var under = el('g');
        under.setAttribute('class', g.getAttribute('class'));
        under.setAttribute('data-i', rounds.indexOf(r));
        spanBracket(under, it, top);
        unders.appendChild(under);
      } else {
        g.appendChild(attrs(el('line'), { class: 'answer-stem', x1: it.x, x2: it.x, y1: axisY, y2: it.side < 0 ? top + it.h : top }));
        g.appendChild(attrs(el('circle'), { class: 'answer-foot', cx: it.x, cy: axisY, r: 4.5 }));
      }
      pillText(g, it, top, 'answer-pill', 'answer-text');
      answers.appendChild(g);
    });
    answers.insertBefore(unders, answers.firstChild);
    var r = rounds[selected];
    if (!r) return;
    var gx = xOf(r.guess), tx = xOf(truthFor(r)), my = axisY - MISS_RISE;
    var m = el('g');
    m.setAttribute('class', 'miss ' + grade(r.points));
    m.appendChild(attrs(el('line'), { class: 'miss-line', x1: gx, x2: tx, y1: my, y2: my }));
    [gx, tx].forEach(function (x) {
      m.appendChild(attrs(el('line'), { class: 'miss-end', x1: x, x2: x, y1: my - 5, y2: axisY }));
    });
    var text = offText(r.err), w = textWidth(text) + 2 * PILL_PAD;
    var cx = clamp((gx + tx) / 2, w / 2 + 6, vw - w / 2 - 6), top = my - PILL_H - 6;
    m.appendChild(attrs(el('rect'), { class: 'miss-pill', x: cx - w / 2, y: top, width: w, height: PILL_H, rx: 6 }));
    var lab = attrs(el('text'), { class: 'miss-text', x: cx, y: top + PILL_H / 2 + 4.5, 'text-anchor': 'middle' });
    lab.textContent = text;
    m.appendChild(lab);
    answers.appendChild(m);
  }

  var exploreCache = { key: '', labels: [] };
  var exploreWraps = { maxText: null, by: new Map() };   // event -> { lines, textW } at that wrap width

  /** A label's text in lines no wider than maxW px, words kept whole (a
   * word longer than a line gets a line to itself). The name's last word
   * and the year stay together ("Elder · 924"), so a year never sits alone. */
  function wrapLabel(name, tail, maxW, measure) {
    var words = name.split(' ');
    words[words.length - 1] += t('fmt.join') + tail;
    var lines = [], line = '';
    words.forEach(function (w) {
      var next = line ? line + ' ' + w : w;
      if (line && measure(next) > maxW) { lines.push(line); line = w; }
      else line = next;
    });
    if (line) lines.push(line);
    return lines;
  }

  /** A pill's height for this many lines of text. */
  function pillHeight(lines) { return X_PILL_H + (lines - 1) * LINE_H; }

  /** Explore: the labels for one zoom level, laid out over the whole era
   * at once, so panning only slides them - a label is whole as it comes on
   * screen and as it goes off. The zoom is stepped (EXPLORE_ZOOM apart) and
   * each step is laid out at its widest span, so zooming in within a step
   * only spreads the labels apart.
   *
   * Long names wrap onto more lines rather than being cut. Each side of the
   * line is a stack of LEVEL px levels; a pill takes as many levels as its
   * height needs, on one side, as near the line as it fits (trying both
   * sides at each distance). Each label: { e, side (-1 above, 1 below),
   * level, dx (its pill starts dx px from its stem), w, h, lines }. */
  function exploreLabels(levelsAbove, levelsBelow) {
    var step = Math.ceil(Math.log(span()) / Math.log(EXPLORE_ZOOM));
    var layoutSpan = Math.pow(EXPLORE_ZOOM, step);
    var cap = exploreMax();
    var key = [step, Math.round(width()), levelsAbove, levelsBelow, cap].join(':');
    if (exploreCache.key === key) return exploreCache.labels;

    var perYear = width() / layoutSpan;          // px per year at this step
    var maxText = Math.min(EXPLORE_TEXT_W, vw - 2 * X_PILL_PAD - ICON_W - 24);
    // The line's two ends (where the screen edges sit when panned all the
    // way): pills slide along their stems to stay inside them, so nothing
    // is ever cut off where it cannot be scrolled into view. Laid out at the
    // step's widest span, they stay inside at every zoom within the step.
    var leftEnd = LO * perYear - PAD + 6, rightEnd = HI * perYear + PAD - 6;
    // At most EXPLORE_MAX labels touching any screenful: the line is cut
    // into bins an eighth of a screen wide, each bin lists the labels whose
    // pill touches it, and no nine running bins (all a screen can touch)
    // may share more than that many.
    // windows[s]: how many labels touch the nine bins from s (a label over
    // bins b0..b1 touches the windows starting b0 - 8 .. b1).
    var bin = width() / 8, windows = {};
    function crowded(b0, b1) {
      for (var s = b0 - 8; s <= b1; s++) if ((windows[s] | 0) >= cap) return true;
      return false;
    }
    var taken = { '-1': [], '1': [] };           // per side, per level: [x0, x1] boxes
    for (var a = 0; a < levelsAbove; a++) taken['-1'].push([]);
    for (var b = 0; b < levelsBelow; b++) taken['1'].push([]);
    function free(side, from, n, x0, x1) {
      var stack = taken[side];
      if (from + n > stack.length) return false;
      for (var l = from; l < from + n; l++) {
        if (stack[l].some(function (o) { return x0 < o[1] + 4 && x1 > o[0] - 4; })) return false;
      }
      return true;
    }
    var labels = [];
    // An event's wrapped text depends only on the wrap width: kept between steps.
    if (exploreWraps.maxText !== maxText) exploreWraps = { maxText: maxText, by: new Map() };
    balanced(EVENTS, layoutSpan).forEach(function (e) {
      var wrap = exploreWraps.by.get(e);
      if (!wrap) {
        var wrapped = wrapLabel(e.name, yearName(e.year), maxText, xTextWidth);
        wrap = { lines: wrapped, textW: Math.max.apply(null, wrapped.map(xTextWidth)) };
        exploreWraps.by.set(e, wrap);
      }
      var lines = wrap.lines;
      var w = wrap.textW + 2 * X_PILL_PAD + ICON_W, h = pillHeight(lines.length);
      var need = Math.ceil((h + LEVEL_GAP) / LEVEL);
      var x = e.year * perYear;
      var x0 = Math.max(leftEnd, Math.min(x - 1, rightEnd - w)), x1 = x0 + w;
      var b0 = Math.floor(x0 / bin), b1 = Math.floor(x1 / bin);
      if (crowded(b0, b1)) return;
      var most = Math.max(levelsAbove, levelsBelow);
      for (var level = 0; level < most; level++) {
        for (var si = 0; si < 2; si++) {
          var side = si ? 1 : -1;
          if (!free(side, level, need, x0, x1)) continue;
          for (var l = level; l < level + need; l++) taken[side][l].push([x0, x1]);
          for (var k = b0 - 8; k <= b1; k++) windows[k] = (windows[k] | 0) + 1;
          labels.push({ e: e, side: side, level: level, dx: x0 - x, w: w, h: h, lines: lines });
          return;
        }
      }
    });
    exploreCache = { key: key, labels: labels };
    return labels;
  }

  /** Explore: the labels from exploreLabels that touch the screen, and a
   * dot on the line for every other event in view. The line sits mid-screen;
   * levels count out from it on both sides (below, under the year numbers).
   * Picking an event only highlights it. */
  function renderExplore() {
    var g = $('explore');
    g.textContent = '';
    if (!exploring()) return;
    var aboveBase = axisY - artClear(), belowBase = axisY + GROUND_CLEAR;
    var levelsAbove = Math.max(1, Math.floor((aboveBase - (LANDSCAPE.matches ? 52 : 16) + LEVEL_GAP) / LEVEL));
    var levelsBelow = Math.max(0, Math.floor((vh - 16 - belowBase + LEVEL_GAP) / LEVEL));
    var shown = [], labelled = {};
    exploreLabels(levelsAbove, levelsBelow).forEach(function (l) {
      var x = xOf(l.e.year), x0 = x + l.dx;
      if (x0 + l.w < 0 || x0 > vw) return;
      var top = l.side < 0 ? aboveBase - l.level * LEVEL - l.h : belowBase + l.level * LEVEL;
      shown.push({ e: l.e, x: x, x0: x0, w: l.w, h: l.h, top: top, under: l.side > 0, lines: l.lines });
      labelled[l.e.id] = true;
    });
    // Past the cap the best-known get dots, so they spread over the whole
    // view rather than stopping partway (EVENTS is in year order).
    var dots = 0;
    BY_SCORE.forEach(function (e) {
      if (labelled[e.id] || e.year < view.from || e.year > view.to) return;
      if (dots >= exploreDots() && e !== exploreSel) return;
      dots += 1;
      g.appendChild(attrs(el('circle'), {
        class: 'spot-dot' + (e === exploreSel ? ' picked' : ''), cx: xOf(e.year), cy: axisY, r: e === exploreSel ? 4.5 : 2.2
      }));
    });
    // Least significant first, so the famous sit on top where boxes meet.
    shown.slice().reverse().forEach(function (it) {
      var e = it.e, y = it.top;
      var node = el('g');
      node.setAttribute('class', 'spot' + (e === exploreSel ? ' selected' : ''));
      node.setAttribute('data-e', EVENTS.indexOf(e));
      // Bars for spans, wars and eras (and the picked event), not every reign.
      if (lastYear(e) !== e.year && (e.span || e.kind === 'war' || e.kind === 'period' || e === exploreSel)) {
        node.appendChild(attrs(el('line'), { class: 'spot-span', x1: it.x, x2: xOf(lastYear(e)), y1: axisY, y2: axisY }));
      }
      node.appendChild(attrs(el('line'), { class: 'spot-stem', x1: it.x, x2: it.x, y1: it.under ? y : y + it.h, y2: axisY }));
      node.appendChild(attrs(el('circle'), { class: 'spot-foot', cx: it.x, cy: axisY, r: 3.5 }));
      node.appendChild(attrs(el('rect'), { class: 'spot-pill', x: it.x0, y: y, width: it.w, height: it.h, rx: 6 * XS }));
      var icon = attrs(el('use'), { x: it.x0 + 3 * XS, y: y + (X_PILL_H - X_ICON) / 2, width: X_ICON, height: X_ICON });
      icon.setAttribute('href', iconRef(e.kind));
      node.appendChild(icon);
      it.lines.forEach(function (line, i) {
        var label = attrs(el('text'), { class: 'flag-text spot-text', x: it.x0 + ICON_W + X_PILL_PAD - 2 * XS, y: y + X_PILL_H / 2 + 4.5 * XS + i * LINE_H });
        label.textContent = line;
        node.appendChild(label);
      });
      g.appendChild(node);
    });
    exploreShown = shown.map(function (it) { return it.e; });
  }

  /** Explore order: the era is cut into stretches of whole years about
   * 1/EXPLORE_BUCKETS of a screen wide (fixed to the calendar), and events
   * are dealt round by round - each stretch's best, then each one's second
   * best... - so a crowded century cannot take every label from a thin
   * one. Within a round the better-known go first. A stretch only partly
   * inside the era deals more slowly. */
  function balanced(events, screenYears) {
    var steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500];
    var size = steps.filter(function (s) { return s >= screenYears / EXPLORE_BUCKETS; })[0] || 500;
    var buckets = {};
    events.forEach(function (e) {
      var k = Math.floor(e.year / size);
      (buckets[k] = buckets[k] || []).push(e);
    });
    var lo = ERA.from, hi = ERA.to + 1;
    var dealt = [];
    Object.keys(buckets).forEach(function (k) {
      var share = Math.max(0.05, (Math.min(hi, (+k + 1) * size) - Math.max(lo, k * size)) / size);
      buckets[k].sort(function (a, b) { return b.score - a.score; }).forEach(function (e, i) {
        dealt.push({ e: e, round: Math.floor(i / share) });
      });
    });
    dealt.sort(function (a, b) { return a.round - b.round || b.e.score - a.e.score; });
    return dealt.map(function (d) { return d.e; });
  }

  /** Explore: pick an event (or null), bringing it into view if it is off screen. */
  function exploreSelect(e) {
    exploreSel = e;
    var facts = (e && e.facts) || [];
    exploreFact = facts[Math.floor(Math.random() * facts.length)] || '';
    showTarget();
    if (e && (e.year < view.from || e.year > view.to)) {
      var s = span();
      flyTo({ from: e.year - s / 2, to: e.year + s / 2 });
    } else {
      draw();
    }
  }

  // --------------------------------------------------------------------- game
  /** Points for being this many years off: full within FULL_YEARS (wider
   * for an event dated only roughly), then falling away - 25 years off is
   * worth ~350 of 500, 100 years ~80. */
  function yearPoints(err, ev) { return YEAR_POINTS * nearness(err, ev); }

  /** 1 within FULL_YEARS (+ slack), then an exponential falloff shifted
   * down to reach 0 at ZERO_YEARS past that. */
  function nearness(err, ev) {
    var past = err - FULL_YEARS - (ev.slack || 0);
    if (past <= 0) return 1;
    var floor = Math.exp(-ZERO_YEARS / FALLOFF_YEARS);
    return Math.max(0, (Math.exp(-past / FALLOFF_YEARS) - floor) / (1 - floor));
  }

  /** The order points kept at this distance: all when close, fading as a
   * square to none at ZERO_YEARS, so a far-off guess scores nothing even
   * when it happens to sit on the right side of the others. */
  function orderGate(err, ev) {
    var past = Math.max(0, err - FULL_YEARS - (ev.slack || 0));
    var left = Math.max(0, 1 - past / ZERO_YEARS);
    return left * left;
  }

  /** How well each guess is ordered against all the others: of the pairs
   * it is in (leaving out pairs from the same year), the share placed the
   * right way round. Two flags on the same year count half. */
  function orderShares() {
    var pairs = 0, right = 0;
    var shares = rounds.map(function (a) {
      var n = 0, ok = 0;
      rounds.forEach(function (b) {
        var ta = truthFor(a), tb = truthFor(b);
        if (a === b || ta === tb) return;
        n += 1;
        var truth = Math.sign(ta - tb), guess = Math.sign(a.guess - b.guess);
        ok += guess === 0 ? 0.5 : guess === truth ? 1 : 0;
      });
      pairs += n;
      right += ok;
      return n ? ok / n : 1;
    });
    return { shares: shares, pairs: pairs / 2, right: right / 2 };
  }

  /** ROUNDS events, no repeats, no two from the same year (so the order
   * always has an answer) and none sharing a `group` (a person's birth and
   * death, say). Better-known events come up more often (weighted by score
   * squared) and no kind gets more than PER_KIND (KIND_CAP for some). Easier levels draw only
   * from the LEVELS[level] best-known events. */
  function pickEvents(random) {
    var test = TESTS[level] || {}, skip = test.skip || {}, caps = test.caps || {};
    var pool = BY_SCORE.filter(function (e) { return !skip[e.kind]; }).slice(0, LEVELS[test.level || level]);
    if (test.lives) {
      var seen = {};
      pool = pool.map(function (e) { return e.kind === 'birth' || e.kind === 'death' ? LIFE_OF[e.group] : e; })
        .filter(function (e) { return e && !seen[e.id] && (seen[e.id] = true); })
        .sort(function (a, b) { return b.score - a.score; });
    }
    var chosen = [], perKind = {}, years = {}, groups = {};
    while (chosen.length < ROUNDS && pool.length) {
      pool = pool.filter(function (e) { return !years[e.year] && !(e.group && groups[e.group]); });
      var open = pool.filter(function (e) { return (perKind[e.kind] || 0) < (caps[e.kind] || KIND_CAP[e.kind] || PER_KIND); });
      if (!open.length) open = pool;
      if (!open.length) break;
      var total = open.reduce(function (s, e) { return s + e.score * e.score; }, 0);
      var roll = random() * total, pick = open[open.length - 1];
      for (var i = 0; i < open.length; i++) {
        roll -= open[i].score * open[i].score;
        if (roll <= 0) { pick = open[i]; break; }
      }
      chosen.push(pick);
      perKind[pick.kind] = (perKind[pick.kind] || 0) + 1;
      years[pick.year] = true;
      if (pick.group) groups[pick.group] = true;
      pool.splice(pool.indexOf(pick), 1);
    }
    // Dealt in a shuffled order: the pick above favours famous events, and
    // the panel should not hint at anything.
    for (var j = chosen.length - 1; j > 0; j--) {
      var k = Math.floor(random() * (j + 1)), tmp = chosen[j];
      chosen[j] = chosen[k];
      chosen[k] = tmp;
    }
    return chosen;
  }

  var LEVEL_ICONS = { easy: 'easy', medium: 'battle', hard: 'death', nodeaths: 'beaker', lifetimes: 'beaker' };   // as on the splash buttons

  function modeName() {
    if (mode === 'explore') return t('mode.explore');
    return t('level.' + level);
  }

  /** Same text, same numbers: cyrb53's mixing into a mulberry32 seed. */
  function seededRandom(text) {
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < text.length; i++) {
      var ch = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    var a = h1 >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }

  function newRun() {
    var random = Math.random;
    rounds = pickEvents(random).map(function (ev) {
      var facts = ev.facts || [];
      return { ev: ev, fact: facts[Math.floor(random() * facts.length)], guess: null };
    });
    selected = -1;
    locked = false;
    placeTurn = -1;
    flyTo(fitView(), 0);
    select(0);
  }

  function placedCount() {
    return rounds.filter(function (r) { return r.guess !== null; }).length;
  }

  /** Put round i at a year (or take it off the line with null). */
  function placeAt(i, year) {
    if (locked || i < 0 || single() && i !== current()) return;
    var r = rounds[i], was = r.guess;
    r.guess = year === null ? null : clamp(Math.round(year), LO, HI);
    // Newly placed guesses take turns above and below the line, wherever
    // they land, and keep that side while moved; one taken off forgets it.
    if (r.guess === null) r.side = null;
    else if (was === null) { r.side = placeTurn; placeTurn = -placeTurn; }
    refresh();
  }

  /** The next event still to place, after round i, or -1. */
  function nextUnplaced(i) {
    for (var k = 1; k <= rounds.length; k++) {
      var j = (i + k) % rounds.length;
      if (rounds[j].guess === null) return j;
    }
    return -1;
  }

  function lockIn() {
    if (locked || placedCount() < rounds.length) return;
    var order = orderShares();
    rounds.forEach(function (r, i) {
      r.err = yearsOff(r.guess, r.ev);
      r.orderShare = order.shares[i];
      r.points = Math.round(ORDER_POINTS * r.orderShare * orderGate(r.err, r.ev) + yearPoints(r.err, r.ev));
    });
    locked = true;
    selected = -1;
    if (PHONE.matches) {   // phones: no "Actual order", straight to the first event's miss
      select(firstByYear());
      return;
    }
    refresh();
    var years = [];
    rounds.forEach(function (r) { years.push(r.guess, r.ev.year, endYear(r.ev)); });
    flyTo(viewFor(years), 600);
  }

  function go() {
    if (waiting || !rounds.length) return;
    if (single()) lockCurrent();
    else if (!locked) lockIn();
    else showResults();
  }

  /** Single mode: fix the current event where it is and move on; after the
   * last, lock in the run. */
  function lockCurrent() {
    var i = current();
    if (i < 0 || rounds[i].guess === null) return;
    rounds[i].fixed = true;
    if (current() < 0) lockIn();
    else select(current());
  }
  $('panel-go').addEventListener('click', go);

  function totalPoints() {
    return rounds.reduce(function (s, r) { return s + (r.points || 0); }, 0);
  }


  function select(i) {
    // Phones keep one result picked (no "Actual order" view to go back to),
    // and fly to show its guess and true year together.
    if (locked && PHONE.matches && mode === 'play') {
      if (i < 0) return;
      var r = rounds[i];
      flyTo(viewFor([r.guess, r.ev.year, endYear(r.ev)]), 450);
    }
    selected = single() ? current() : i;
    refresh();
  }
  /** The round whose event comes first in true order. */
  function firstByYear() {
    var best = 0;
    rounds.forEach(function (r, i) { if (r.ev.year < rounds[best].ev.year) best = i; });
    return best;
  }
  LANDSCAPE.addEventListener('change', function () { draw(); });
  PHONE.addEventListener('change', function () {
    if (exploring()) draw();
    if (locked && PHONE.matches && selected < 0) { select(firstByYear()); return; }
    if (mode === 'play' && rounds.length) select(single() ? current() : selected);
  });

  /** Everything that follows the state: the card, the bar, the panel, the line. */
  function refresh() {
    showTarget();
    showTray();
    draw();
  }

  function showTarget() {
    $('target').classList.toggle('exploring', exploring());
    $('target').classList.remove('linked');
    if (exploring()) {
      var e = exploreSel;
      $('target').hidden = !e;
      if (!e) return;
      var when = lastYear(e) !== e.year
        ? t('year.range', { from: yearName(e.year), to: yearName(lastYear(e)) })
        : e.circa ? t('year.circa', { y: yearName(e.year) }) : yearName(e.year);
      $('target-count').textContent = t('explore.head', { kind: kindName(e.kind), region: e.region, when: when });
      $('target-icon').setAttribute('href', iconRef(e.kind));
      $('target-name').textContent = e.name;
      $('hint').hidden = !exploreFact;
      $('hint').textContent = exploreFact;
      $('target-read').hidden = !e.read;
      if (e.read) $('target-read').href = e.read;
      return;
    }
    $('target-read').hidden = true;
    var r = rounds[selected];
    $('now').hidden = !(single() && r);
    if (single() && r) {      // the card goes in the panel instead
      $('target').hidden = true;
      $('now-head').textContent = t('panel.kindRegion', { kind: kindName(r.ev.kind), region: r.ev.region });
      $('now-icon').setAttribute('href', iconRef(r.ev.kind));
      $('now-name').textContent = r.ev.name;
      $('now-fact').textContent = r.fact || '';
      return;
    }
    $('target').hidden = !r;
    if (!r) return;
    $('target-count').textContent = t('panel.kindRegion', { kind: kindName(r.ev.kind), region: r.ev.region });
    $('target-icon').setAttribute('href', iconRef(r.ev.kind));
    $('target-name').textContent = r.ev.name;
    $('hint').hidden = !r.fact;
    $('hint').textContent = r.fact || '';
    // Once locked in, the answer is out: the card links to the article.
    var read = locked && r.ev.read;
    $('target').classList.toggle('linked', !!read);
    $('target-read').hidden = !read;
    if (read) $('target-read').href = read;
  }

  // -------------------------------------------------------------------- panel
  /* Before lock-in: the events still to place, as dealt (a placed one
   * leaves the list; its flag is on the line). After: all of them in true
   * order, with the year and the points. */
  function showTray() {
    if (exploring()) return;
    var tray = $('tray');
    var focused = tray.contains(document.activeElement);
    tray.textContent = '';
    $('panel-title').textContent = t(locked ? 'panel.byYear' : 'panel.events');
    var all = rounds.length && placedCount() === rounds.length, one = single();
    $('placed').textContent = !rounds.length ? ''
      : locked ? ''
      : one ? t('panel.nth', { n: current() + 1, total: rounds.length })
      : t('panel.placed', { n: placedCount(), total: rounds.length });
    // In the panel, not over the line: lock in once all are placed (one at a
    // time: once this one is), then the results sheet (to get back to it
    // after looking at the line).
    $('panel-go').hidden = !(locked || all || one && current() >= 0 && rounds[current()].guess !== null);
    tray.hidden = one;
    $('panel-go').textContent = t(locked ? 'round.results' : 'round.lock');
    var list = rounds.map(function (r, i) { return i; });
    if (!locked) list = list.filter(function (i) { return rounds[i].guess === null; });   // placed ones leave the list
    if (locked) list.sort(function (a, b) { return rounds[a].ev.year - rounds[b].ev.year; });
    list.forEach(function (i) {
      var r = rounds[i];
      var li = document.createElement('li');
      li.tabIndex = 0;
      li.setAttribute('data-i', i);
      li.className = (i === selected ? 'selected ' : '') + (r.guess !== null ? 'placed ' : '') +
        (locked ? grade(r.points) : '');
      li.innerHTML = '<span class="name"></span><span class="year"></span><span class="sub"></span>';
      li.querySelector('.name').textContent = r.ev.name;
      var sub = li.querySelector('.sub');
      sub.appendChild(iconNode(r.ev.kind));
      sub.appendChild(document.createTextNode(locked
        ? t('fmt.points', { text: t('results.guess', { guess: yearName(r.guess) }), points: num(r.points) })
        : t('panel.kindRegion', { kind: kindName(r.ev.kind), region: r.ev.region })));
      li.querySelector('.year').textContent = locked ? trueName(r.ev)
        : r.guess !== null ? yearName(r.guess) : '—';
      tray.appendChild(li);
      if (focused && i === selected) li.focus();
    });
  }

  function trayIndex(node) {
    var li = node && node.closest && node.closest('#tray li');
    return li ? +li.getAttribute('data-i') : -1;
  }

  /* A tap on an event picks it. With a mouse or pen it can also be dragged
   * straight out onto the line; on touch the tray has to scroll, so touch
   * picks then taps the line. */
  var trayDrag = null, trayTouch = false;   // trayTouch: the last press was a finger

  $('tray').addEventListener('pointerdown', function (ev) {
    var i = trayIndex(ev.target);
    trayTouch = ev.pointerType === 'touch';
    if (i < 0) return;
    if (ev.pointerType !== 'touch' && !locked) {
      trayDrag = { i: i, x: ev.clientX, y: ev.clientY, moved: false, was: rounds[i].guess };
      ev.preventDefault();
    }
  });

  document.addEventListener('pointermove', function (ev) {
    if (!trayDrag) return;
    if (!trayDrag.moved && Math.hypot(ev.clientX - trayDrag.x, ev.clientY - trayDrag.y) <= TAP_SLOP) return;
    trayDrag.moved = true;
    document.body.classList.add('dragging');
    var p = toStage(ev.clientX, ev.clientY);
    var over = p.x >= 0 && p.x <= vw && p.y >= 0 && p.y <= vh;
    selected = trayDrag.i;
    placeAt(trayDrag.i, over ? yearAt(p.x) : trayDrag.was);
  });

  document.addEventListener('pointerup', function () {
    if (!trayDrag) return;
    var d = trayDrag;
    trayDrag = null;
    document.body.classList.remove('dragging');
    if (!d.moved) select(d.i);
    else if (d.was === null && rounds[d.i].guess !== null) {   // dropped from the list: on to the next
      var next = nextUnplaced(d.i);
      if (next >= 0) select(next);
    }
  });

  $('tray').addEventListener('click', function (ev) {
    var i = trayIndex(ev.target);
    if (i >= 0 && (trayTouch || locked || !ev.detail)) select(i);   // click has no pointerType on older Safari
  });

  $('tray').addEventListener('keydown', function (ev) {
    var i = trayIndex(ev.target);
    if (i >= 0 && (ev.key === 'Enter' || ev.key === ' ')) {
      ev.preventDefault();
      ev.stopPropagation();
      select(i);
    }
  });

  // ------------------------------------------------------------------- input
  function toStage(cx, cy) {
    var b = svg.getBoundingClientRect();
    return { x: cx - b.left, y: cy - b.top };
  }

  svg.addEventListener('wheel', function (ev) {
    ev.preventDefault();
    var p = toStage(ev.clientX, ev.clientY);
    // A sideways swipe pans; up and down zooms.
    if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) {
      var dy = ev.deltaX / width() * span();
      setView({ from: view.from + dy, to: view.to + dy });
      return;
    }
    var step = ev.deltaMode === 1 ? ev.deltaY * 0.1 : ev.deltaY * 0.0048;
    zoomAbout(p.x, Math.exp(-step));
  }, { passive: false });

  var touches = new Map();
  var panFrom = null, pinchFrom = null, tapFrom = null, flagDrag = null;

  function pinchState() {
    var pts = Array.from(touches.values());
    return { dist: Math.max(1, Math.abs(pts[0].x - pts[1].x)), mid: (pts[0].x + pts[1].x) / 2 };
  }

  function flagIndex(node) {
    var g = node && node.closest && node.closest('.flag, .answer');
    return g ? +g.getAttribute('data-i') : -1;
  }

  svg.addEventListener('pointerdown', function (ev) {
    if (waiting || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* uncaptured */ }
    if (touches.size === 1) {
      var i = flagIndex(ev.target);
      var spot = ev.target.closest && ev.target.closest('.spot');
      tapFrom = { x: ev.clientX, y: ev.clientY, i: i, e: spot ? EVENTS[+spot.getAttribute('data-e')] : null };
      if (i >= 0 && !locked && ev.target.closest('.flag') && !(single() && rounds[i].fixed)) {
        flagDrag = { i: i, moved: false };
        if (selected !== i) select(i);
      } else {
        panFrom = { x: ev.clientX };
      }
      svg.classList.add('dragging');
    } else if (touches.size === 2) {
      panFrom = flagDrag = tapFrom = null;
      pinchFrom = pinchState();
    }
  });

  svg.addEventListener('pointermove', function (ev) {
    if (!touches.has(ev.pointerId)) return;
    touches.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (tapFrom && Math.hypot(ev.clientX - tapFrom.x, ev.clientY - tapFrom.y) > TAP_SLOP) tapFrom = null;
    if (touches.size === 2 && pinchFrom) {
      var now = pinchState();
      zoomAbout(toStage(now.mid, 0).x, now.dist / pinchFrom.dist);
      pinchFrom = now;
      return;
    }
    if (flagDrag && !tapFrom) {
      flagDrag.moved = true;
      placeAt(flagDrag.i, yearAt(toStage(ev.clientX, ev.clientY).x));
    } else if (panFrom && !tapFrom) {
      var dy = (ev.clientX - panFrom.x) / width() * span();
      panFrom = { x: ev.clientX };
      stopFly();
      setView({ from: view.from - dy, to: view.to - dy });
    }
  });

  function endPointer(ev) {
    touches.delete(ev.pointerId);
    if (touches.size < 2) pinchFrom = null;
    if (!touches.size) {
      panFrom = flagDrag = null;
      svg.classList.remove('dragging');
    } else if (touches.size === 1) {
      panFrom = { x: Array.from(touches.values())[0].x };
    }
  }

  /** A tap: on a flag or an answer, pick it; on the line, put the picked
   * event there, then move on to the next one still to place. */
  svg.addEventListener('pointerup', function (ev) {
    var tap = tapFrom;
    tapFrom = null;
    endPointer(ev);
    if (!tap || touches.size) return;
    if (exploring()) { exploreSelect(tap.e); return; }
    if (locked) { select(tap.i === selected ? -1 : tap.i); return; }   // results: pick one, or none
    if (tap.i >= 0 && !single()) { select(tap.i); return; }
    if (selected < 0) return;
    var first = rounds[selected].guess === null;
    placeAt(selected, yearAt(toStage(ev.clientX, ev.clientY).x));
    if (first && !single()) {
      var next = nextUnplaced(selected);
      if (next >= 0) select(next);
    }
  });

  svg.addEventListener('pointercancel', function (ev) { tapFrom = null; endPointer(ev); });

  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
    stage.addEventListener(type, function (ev) { ev.preventDefault(); });
  });

  svg.addEventListener('dblclick', function (ev) {
    zoomAbout(toStage(ev.clientX, ev.clientY).x, 2);
  });

  $('zoom-in').addEventListener('click', function () { zoomGlide(vw / 2, ZOOM_STEP); });
  $('zoom-out').addEventListener('click', function () { zoomGlide(vw / 2, 1 / ZOOM_STEP); });

  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage);
  else window.addEventListener('resize', resize);

  // Held arrow keys pan smoothly: velocity eases toward the keys' direction
  // (PAN_SPEED of the view per second) and eases out when they're let go.
  var panKeys = {}, panFast = false, panVel = 0, panLoop = 0;
  function startKeyPan() {
    if (panLoop) return;
    stopFly();
    var last = performance.now();
    function step(now) {
      var dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      var dir = (panKeys.ArrowRight ? 1 : 0) - (panKeys.ArrowLeft ? 1 : 0);
      var want = dir * PAN_SPEED * (panFast ? 3 : 1);
      panVel += (want - panVel) * Math.min(1, dt / PAN_EASE);
      if (!dir && Math.abs(panVel) < 0.01) { panVel = 0; panLoop = 0; return; }
      var by = panVel * span() * dt;
      view = clampView({ from: view.from + by, to: view.to + by });
      render();
      panLoop = requestAnimationFrame(step);
    }
    panLoop = requestAnimationFrame(step);
  }
  window.addEventListener('keyup', function (ev) {
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') panKeys[ev.key] = false;
    if (ev.key === 'Shift') panFast = false;
  });
  window.addEventListener('blur', function () { panKeys = {}; });

  window.addEventListener('keydown', function (ev) {
    if (waiting) return;
    if (!results.hidden) {
      if (ev.key === 'Escape') results.hidden = true;
      return;
    }
    var r = rounds[selected];
    if (ev.key === '+' || ev.key === '=') zoomGlide(vw / 2, ZOOM_STEP);
    else if (ev.key === '-') zoomGlide(vw / 2, 1 / ZOOM_STEP);
    else if (ev.key === '0') flyTo(fitView());
    else if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && r && !locked && !exploring()) {
      ev.preventDefault();
      var by = (ev.key === 'ArrowLeft' ? -1 : 1) * (ev.shiftKey ? 10 : 1);
      placeAt(selected, r.guess === null ? Math.round((view.from + view.to) / 2) : r.guess + by);
    } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
      ev.preventDefault();
      panKeys[ev.key] = true;
      panFast = ev.shiftKey;
      startKeyPan();
    } else if ((ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && rounds.length) {
      ev.preventDefault();
      var n = rounds.length;
      select(((selected < 0 ? 0 : selected) + (ev.key === 'ArrowUp' ? n - 1 : 1)) % n);
    } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && r && !locked) {
      ev.preventDefault();
      placeAt(selected, null);
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      if (ev.target.tagName === 'BUTTON') return;
      ev.preventDefault();
      go();
    } else if (ev.key === 'Escape') {
      if (exploring()) exploreSelect(null);
      else select(-1);
    }
  });

  // ------------------------------------------------------------------ results
  var results = $('results');

  function showResults() {
    var list = $('results-list');
    list.textContent = '';
    rounds.slice().sort(function (a, b) { return a.ev.year - b.ev.year; }).forEach(function (r) {
      var li = document.createElement('li');
      li.innerHTML = '<span class="name"></span><span class="km"></span><b class="points"></b>';
      li.querySelector('.name').textContent = r.ev.name + t('fmt.join') + trueName(r.ev);
      li.querySelector('.km').textContent = t('results.guess', { guess: yearName(r.guess) }) + t('fmt.join') + offText(r.err);
      li.querySelector('.points').textContent = t('results.points', { points: num(r.points) });
      list.appendChild(li);
    });
    $('results-total').textContent = num(totalPoints());
    $('results-max').textContent = t('results.outOf', { max: num(MAX_POINTS * rounds.length) });
    // The level as on the splash: its icon, named for screen readers.
    $('results-level-icon').setAttribute('href', '#ico-' + LEVEL_ICONS[level]);
    $('results-level').setAttribute('aria-label', modeName());
    var title = $('results-title').firstChild, fin = ICON_INFO.final;
    title.setAttribute('width', fin.w * 2); title.setAttribute('height', fin.h * 2);
    title.setAttribute('viewBox', '0 0 ' + fin.w + ' ' + fin.h);
    results.hidden = false;
    $('results-again').focus();
  }

  function offText(err) {
    return err === 0 ? t('results.exact') : err === 1 ? t('results.offOne') : t('results.off', { years: num(err) });
  }

  $('results-look').addEventListener('click', function () { results.hidden = true; });

  $('results-again').addEventListener('click', function () {
    results.hidden = true;
    waiting = false;
    reset();
  });

  // ------------------------------------------------------------------ splash
  var splash = $('splash');

  function arm() {
    waiting = true;
    Object.keys(LEVELS).forEach(function (l) {      // how many events each level draws from
      $('splash-' + l + '-n').textContent = t('splash.count', { n: num(Math.min(LEVELS[l], EVENTS.length)) });
    });
    splash.hidden = false;
    $('splash-' + level).focus();
  }

  /** Explore: every event on the line, no run and no score. */
  function explore() {
    if (!waiting) return;
    mode = 'explore';
    splash.hidden = true;
    waiting = false;
    exploreSel = null;
    document.body.classList.add('exploring');
    flyTo(fitView(), 0);
    refresh();
  }

  /** Into a run at a level ('easy', 'medium', 'hard'), a TESTS mode, or 'explore'. */
  function begin(which) {
    if (which === 'explore') { explore(); return; }
    if (!waiting || !(LEVELS[which] || TESTS[which])) return;
    mode = 'play';
    level = which;
    splash.hidden = true;
    waiting = false;
    newRun();
  }

  Object.keys(LEVELS).concat(Object.keys(TESTS)).forEach(function (k) {
    $('splash-' + k).addEventListener('click', function () { begin(k); });
  });
  $('splash-explore').addEventListener('click', explore);

  // ------------------------------------------------------------- dev art
  // A page listing every sprite (icons, logo, scenery, sky) with its size and
  // the file name a replacement should use (<title>.png). Built from
  // js/icons.js and js/scenery.js, so it always matches the game. Clicking a
  // sprite opens the pixel editor below.
  var dev = $('dev');

  /* ---- Art as data: { w, h, px } with px an Int8Array of palette indices
   * (tools/palette.py, 32 colours; -1 clear). Every sprite has an original
   * (from the generated files) and may have an override drawn in the
   * editor, kept in localStorage and applied over the game's art. */
  var CODES = '0123456789abcdefghijklmnopqrstuv';
  var COLOURS = SCENE.colours || (window.ICON_INFO || {}).colours || [];
  var INK = 0;                    // COLOURS[0], the outline
  var ART_KEY = 'tg-art-v1';
  var ICON_INFO = window.ICON_INFO || { family: {}, logo: { w: 0, h: 0 }, px: {}, tiles: {} };

  function blankArt(w, h) { var px = new Int8Array(w * h); px.fill(-1); return { w: w, h: h, px: px }; }
  function artFromCodes(w, h, codes) {
    var a = blankArt(w, h);
    for (var i = 0; i < a.px.length; i++) a.px[i] = codes.charAt(i) === '.' ? -1 : CODES.indexOf(codes.charAt(i));
    return a;
  }
  function artToCodes(a) {
    var s = '';
    for (var i = 0; i < a.px.length; i++) s += a.px[i] < 0 ? '.' : CODES.charAt(a.px[i]);
    return s;
  }
  function artFromSprite(sp) {    // a scenery/sky sprite: keys into SCENE.palette
    var a = blankArt(sp.w, sp.h);
    for (var i = 0; i < sp.px.length; i++) {
      var ch = sp.px.charAt(i);
      a.px[i] = ch === '.' ? -1 : COLOURS.indexOf(SCENE.palette[ch]);
    }
    return a;
  }
  function copyArt(a) { return { w: a.w, h: a.h, px: new Int8Array(a.px) }; }
  function artCanvas(a, scale) {
    var c = document.createElement('canvas'), g;
    scale = scale || 1;
    c.width = a.w * scale; c.height = a.h * scale;
    g = c.getContext('2d');
    for (var i = 0; i < a.px.length; i++) {
      if (a.px[i] < 0) continue;
      g.fillStyle = COLOURS[a.px[i]];
      g.fillRect((i % a.w) * scale, Math.floor(i / a.w) * scale, scale, scale);
    }
    return c;
  }
  /** An ink pixel on the art's edge (touching clear or the border): outline. */
  function isOutline(a, x, y) {
    if (a.px[y * a.w + x] !== INK) return false;
    return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) {
      var xx = x + d[0], yy = y + d[1];
      return xx < 0 || yy < 0 || xx >= a.w || yy >= a.h || a.px[yy * a.w + xx] < 0;
    });
  }
  /** The zoomed-out tier at 1/k, close to tools/scenery.py's shrink(): the
   * block's most common colour (outline left out) if k of its pixels are filled,
   * aligned to the bottom row, then outlined again unless soft. */
  function shrinkArt(a, k, soft) {
    var w = Math.ceil(a.w / k), h = Math.ceil(a.h / k), out = blankArt(w + 2, h + 1), oy = h * k - a.h;
    for (var by = 0; by < h; by++) {
      for (var bx = 0; bx < w; bx++) {
        var cnt = {}, n = 0, best = -1;
        for (var yy = 0; yy < k; yy++) {
          for (var xx = 0; xx < k; xx++) {
            var x = bx * k + xx, y = by * k + yy - oy;
            if (x >= a.w || y < 0 || y >= a.h) continue;
            var c = a.px[y * a.w + x];
            if (c < 0 || isOutline(a, x, y)) continue;
            cnt[c] = (cnt[c] || 0) + 1; n++;
            if (best < 0 || cnt[c] > cnt[best]) best = c;
          }
        }
        if (n >= k) out.px[(by + 1) * out.w + bx + 1] = best;
      }
    }
    if (!soft) {
      var src = new Int8Array(out.px);
      for (var i = 0; i < src.length; i++) {
        if (src[i] >= 0) continue;
        var ox = i % out.w, oy2 = Math.floor(i / out.w);
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(function (d) {
          var nx = ox + d[0], ny = oy2 + d[1];
          return nx >= 0 && ny >= 0 && nx < out.w && ny < out.h && src[ny * out.w + nx] >= 0 && src[ny * out.w + nx] !== INK;
        })) out.px[i] = INK;
      }
    }
    return out;
  }
  /** SVG paths for the art, one per colour, as runs along each row. */
  function artPaths(a, ox, oy) {
    var by = {};
    for (var y = 0; y < a.h; y++) {
      for (var x = 0; x < a.w; ) {
        var c = a.px[y * a.w + x];
        if (c < 0) { x++; continue; }
        var s = x;
        while (x < a.w && a.px[y * a.w + x] === c) x++;
        (by[c] = by[c] || []).push('M' + (s + ox) + ' ' + (y + oy) + 'h' + (x - s) + 'v1h-' + (x - s) + 'z');
      }
    }
    return Object.keys(by).map(function (c) { return '<path fill="' + COLOURS[c] + '" d="' + by[c].join('') + '"/>'; }).join('');
  }
  function iconMarkup(a, family) {   // as tools/icons.py's symbol(): bevelled tile, art inset 1px
    var tile = ICON_INFO.tiles[family] || ICON_INFO.tiles.other;
    return '<rect width="18" height="18" fill="' + tile[2] + '"/><rect width="17" height="17" fill="' + tile[1] + '"/>' +
      '<rect x="1" y="1" width="16" height="16" fill="' + tile[0] + '"/>' + artPaths(a, 1, 1);
  }

  /** Every editable sprite: id (the file name) -> its original art. */
  var ART_ORIGINAL = {};
  var TITLE_IDS = (window.ICON_INFO || {}).titles || [];   // the pixel titles (TITLES in tools/icons.py)
  TITLE_IDS.forEach(function (k) {
    if (ICON_INFO[k] && ICON_INFO[k].px) ART_ORIGINAL[k] = artFromCodes(ICON_INFO[k].w, ICON_INFO[k].h, ICON_INFO[k].px);
  });
  Object.keys(ICON_INFO.px || {}).forEach(function (k) { ART_ORIGINAL['icon-' + k] = artFromCodes(16, 16, ICON_INFO.px[k]); });
  Object.keys(SCENE.sprites).forEach(function (k) { ART_ORIGINAL['scene-' + k] = artFromSprite(SCENE.sprites[k]); });
  Object.keys(SKY_ART).forEach(function (k) { ART_ORIGINAL['sky-' + k] = artFromSprite(SKY_ART[k]); });

  function loadArt() {
    try { return JSON.parse(localStorage.getItem(ART_KEY)) || {}; } catch (e) { return {}; }
  }
  function storeArt(id, a) {
    var all = loadArt();
    if (a) all[id] = { w: a.w, h: a.h, px: artToCodes(a) }; else delete all[id];
    try { localStorage.setItem(ART_KEY, JSON.stringify(all)); } catch (e) { /* kept for this visit only */ }
    artOverrides[id] = a ? copyArt(a) : undefined;
  }
  var artOverrides = {};
  function currentArt(id) { return copyArt(artOverrides[id] || ART_ORIGINAL[id]); }

  /** Puts art into the running game: scenery and sky canvases (with fresh
   * zoomed-out tiers and layout), or the icon / logo SVG symbol. */
  function applyArt(id, a) {
    var dash = id.indexOf('-'), group = dash < 0 ? id : id.slice(0, dash), name = id.slice(dash + 1);
    if (group === 'scene') {
      var sp = SCENE.sprites[name];
      sp.w = a.w; sp.h = a.h;
      sceneArt[name] = artCanvas(a);
      var minis = [2, 3].map(function (k) { return shrinkArt(a, k, sp.soft); });
      sp.tiers = minis.map(function (m) { return { w: m.w, h: m.h }; });
      sceneMini[name] = minis.map(function (m) { return artCanvas(m); });
      placesByTier.length = 0;                       // sizes may have changed: lay the land out again
      sceneCache.key = '';
      morph.key = '';
    } else if (group === 'sky') {
      SKY_ART[name].w = a.w; SKY_ART[name].h = a.h;
      sceneArt[name] = artCanvas(a);
    } else if (group === 'icon') {
      var sym = document.getElementById('ico-' + name);
      if (sym) sym.innerHTML = iconMarkup(a, ICON_INFO.family[name]);
    } else if (group === 'actual' || group === 'final') {
      var title = document.getElementById('ico-' + group);
      if (title) { title.setAttribute('viewBox', '0 0 ' + a.w + ' ' + a.h); title.innerHTML = artPaths(a, 0, 0); }
      ICON_INFO[group].w = a.w; ICON_INFO[group].h = a.h;
    } else if (group === 'logo') {
      var logo = document.getElementById('ico-logo');
      if (logo) { logo.setAttribute('viewBox', '0 0 ' + a.w + ' ' + a.h); logo.innerHTML = artPaths(a, 0, 0); }
      ICON_INFO.logo.w = a.w; ICON_INFO.logo.h = a.h;
      var head = document.querySelector('.bar .logo svg'), menu = document.querySelector('.splash-logo svg');
      if (head) { head.setAttribute('width', a.w * 2); head.setAttribute('height', a.h * 2); }
      if (menu) menu.setAttribute('viewBox', '0 0 ' + a.w + ' ' + a.h);
    }
    draw();
  }
  (function () {                                     // overrides saved on earlier visits
    var saved = loadArt();
    Object.keys(saved).forEach(function (id) {
      var s = saved[id];
      if (!ART_ORIGINAL[id] || !s || typeof s.px !== 'string' || s.px.length !== s.w * s.h) return;
      artOverrides[id] = artFromCodes(s.w, s.h, s.px);
      applyArt(id, artOverrides[id]);
    });
  })();

  /* ---- The list */
  function devRow(title, preview, size, note) {
    var li = document.createElement('li');
    var art = document.createElement('div');
    art.className = 'dev-art';
    art.appendChild(preview);
    var text = document.createElement('div');
    text.innerHTML = '<code></code> <span class="dev-size"></span><p></p>';
    text.firstChild.textContent = title;
    text.children[1].textContent = size;
    text.lastChild.textContent = note;
    li.appendChild(art);
    li.appendChild(text);
    if (ART_ORIGINAL[title]) {                        // click to edit
      li.tabIndex = 0;
      li.setAttribute('role', 'button');
      li.setAttribute('aria-label', t('dev.edit', { name: title }));
      li.classList.add('dev-editable');
      if (artOverrides[title]) {
        li.classList.add('dev-edited');
        var tag = document.createElement('span');
        tag.className = 'dev-tag';
        tag.textContent = t('dev.edited');
        text.appendChild(tag);
      }
      li.addEventListener('click', function () { openEditor(title); });
      li.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openEditor(title); }
      });
    }
    return li;
  }

  function devSprite(id, scale) { return artCanvas(currentArt(id), scale); }

  function devUse(id, w, h) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    var use = document.createElementNS(NS, 'use');
    use.setAttribute('href', '#ico-' + id);
    svg.appendChild(use);
    return svg;
  }

  function devGroup(list, key, rows) {
    var h = document.createElement('h3');
    h.textContent = t('fmt.count', { name: t('dev.groups.' + key), n: rows.length });
    var ul = document.createElement('ul');
    ul.className = 'dev-list';
    rows.forEach(function (r) { ul.appendChild(r); });
    list.appendChild(h);
    list.appendChild(ul);
  }

  /** (Re)builds the list, so edits show. */
  function buildDev() {
    var list = $('dev-list');
    list.textContent = '';
    var info = ICON_INFO;

    var logoRow = devRow('logo', devUse('logo', info.logo.w * 2, info.logo.h * 2), t('dev.size', info.logo), t('dev.logo'));
    logoRow.classList.add('dev-wide');
    var titleRows = [logoRow].concat(TITLE_IDS.filter(function (k) { return k !== 'logo'; }).map(function (k) {
      var row = devRow(k, devUse(k, info[k].w * 2, info[k].h * 2), t('dev.size', info[k]), t('dev.' + k));
      row.classList.add('dev-wide');
      return row;
    }));
    devGroup(list, 'logo', titleRows);

    // Icons: kinds that share a drawing are noted, so one file can cover them.
    var icons = Object.keys(info.family).map(function (k) {
      var fam = info.family[k];
      var bits = [t('dev.family', { family: t('dev.families.' + fam) })];
      bits.unshift(fam === 'ui' || k === 'easy' ? t('dev.ui.' + k) : kindName(k));
      var same = Object.keys(info.family).filter(function (o) {
        return o !== k && artToCodes(currentArt('icon-' + o)) === artToCodes(currentArt('icon-' + k));
      });
      if (same.length) bits.push(t('dev.shared', { names: same.map(function (o) { return 'icon-' + o; }).join(', ') }));
      return devRow('icon-' + k, devUse(k, 36, 36), t('dev.size', { w: 16, h: 16 }), bits.join(t('fmt.join')));
    });
    devGroup(list, 'icons', icons);

    var scenes = Object.keys(SCENE.sprites).map(function (k) {
      var sp = SCENE.sprites[k];
      var bits = [t('dev.roles.' + sp.role), t('dev.years', { from: sp.from, to: sp.to })];
      if (sp.soft) bits.push(t('dev.noOutline'));
      return devRow('scene-' + k, devSprite('scene-' + k, SCENE_SCALE), t('dev.size', sp), bits.join(t('fmt.join')));
    });
    devGroup(list, 'scenery', scenes);

    devGroup(list, 'sky', Object.keys(SKY_ART).map(function (k) {
      return devRow('sky-' + k, devSprite('sky-' + k, SCENE_SCALE), t('dev.size', SKY_ART[k]), t('dev.sky'));
    }));
  }

  function openDev() {
    buildDev();
    dev.hidden = false;
    $('dev-close').focus();
  }
  function closeDev() {
    if (!pe.hidden && !leaveEditor()) return;
    dev.hidden = true;
    if (waiting) $('splash-dev').focus();
  }
  $('splash-dev').addEventListener('click', openDev);
  $('dev-close').addEventListener('click', closeDev);
  dev.addEventListener('click', function (e) { if (e.target === dev) closeDev(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !dev.hidden) {
      e.stopImmediatePropagation();
      if (!pe.hidden) { if (shape) cancelShape(); else if (pencilAt) endStroke(); else leaveEditor(); } else closeDev();
    }
  }, true);

  /* ---- The pixel editor. One sprite at a time; tools pencil, line,
   * rectangle, circle (outline or filled) and flood fill, all in the
   * palette; right-click picks a colour. Use in the game saves it over the
   * game's art (localStorage); Download gives <id>.png at 1x. */
  var pe = $('pe'), peCanvas = $('pe-canvas'), peCtx = peCanvas.getContext('2d');
  var ed = null;                  // { id, art, saved (codes), undo: [], redo: [] }
  var peTool = 'pencil', peColour = INK, peZoom = 8, shape = null, peHover = null;
  var PE_STAGE = [560, 440];      // the room the drawing is fitted to on opening, px
  var PE_ZOOMS = [1, 2, 3, 4, 6, 8, 10, 12, 16, 20, 24, 32, 40, 48];   // screen px per art pixel
  var PE_CANVAS_MAX = 8192;      // device px on the editor canvas's longer side (browsers' limit is about 16k)

  (function buildPalette() {
    var box = $('pe-palette');
    [-1].concat(COLOURS.map(function (c, i) { return i; })).forEach(function (i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pe-swatch' + (i < 0 ? ' pe-clear' : '');
      b.setAttribute('role', 'radio');
      b.dataset.colour = i;
      b.title = i < 0 ? t('pe.clear') : COLOURS[i];
      if (i >= 0) b.style.background = COLOURS[i];
      b.addEventListener('click', function () { pickColour(i); });
      box.appendChild(b);
    });
  })();
  function pickColour(i) {
    peColour = i;
    Array.prototype.forEach.call($('pe-palette').children, function (b) {
      b.setAttribute('aria-checked', String(+b.dataset.colour === i));
    });
  }
  function pickTool(name) {
    peTool = name;
    Array.prototype.forEach.call($('pe-tools').children, function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.tool === name));
    });
  }
  Array.prototype.forEach.call($('pe-tools').children, function (b) {
    b.addEventListener('click', function () { pickTool(b.dataset.tool); });
  });
  pickTool('pencil');
  pickColour(INK);

  function openEditor(id) {
    var a = currentArt(id);
    ed = { id: id, art: a, saved: artToCodes(a) + a.w, undo: [], redo: [], zoom: 0 };
    // Only the logo of the titles shows outside a finished run.
    $('pe-play').hidden = TITLE_IDS.indexOf(id) >= 0 && id !== 'logo';
    $('dev-index').hidden = true;
    pe.hidden = false;
    $('pe-name').textContent = id + '.png';
    var fixed = id.indexOf('icon-') === 0;            // icons are always 16x16
    $('pe-w').disabled = $('pe-h').disabled = fixed;
    peRefresh();
    $('pe-back').focus();
  }
  function dirty() { return ed && artToCodes(ed.art) + ed.art.w !== ed.saved; }
  /** Back to the list; false if the user keeps unsaved work. */
  function leaveEditor() {
    if (dirty() && !window.confirm(t('pe.discard', { name: ed.id + '.png' }))) return false;
    shape = null;
    pe.hidden = true;
    $('dev-index').hidden = false;
    var id = ed && ed.id;
    ed = null;
    buildDev();
    var row = id && Array.prototype.find.call(document.querySelectorAll('#dev-list li'), function (li) {
      return li.querySelector('code').textContent === id;
    });
    if (row) row.focus(); else $('dev-close').focus();
    return true;
  }
  $('pe-back').addEventListener('click', leaveEditor);

  function snapshot(before) {
    ed.undo.push(before || copyArt(ed.art));
    if (ed.undo.length > 200) ed.undo.shift();
    ed.redo.length = 0;
  }
  function undo(back) {
    var from = back ? ed.undo : ed.redo, to = back ? ed.redo : ed.undo;
    if (!from.length) return;
    to.push(copyArt(ed.art));
    ed.art = from.pop();
    peRefresh();
  }
  $('pe-undo').addEventListener('click', function () { undo(true); });
  $('pe-redo').addEventListener('click', function () { undo(false); });

  /** The canvas size: a whole number of screen px per art pixel - fitted
   * to the stage until the user zooms (ed.zoom), then theirs. */
  /** The biggest zoom whose canvas stays inside what browsers will draw. */
  function peMaxZoom(a) {
    var side = Math.max(a.w, a.h) * (window.devicePixelRatio || 1);
    return PE_ZOOMS.filter(function (z, i) { return i === 0 || z * side <= PE_CANVAS_MAX; }).pop();
  }
  function peRefresh() {
    var a = ed.art;
    if (ed.zoom) peZoom = ed.zoom;
    else {
      var room = Math.min(PE_STAGE[0], ($('pe-stage').clientWidth || PE_STAGE[0]) - 24);
      var fit = Math.floor(Math.min(room / a.w, PE_STAGE[1] / a.h));
      peZoom = PE_ZOOMS.filter(function (z) { return z <= Math.max(2, fit); }).pop();
    }
    peZoom = Math.min(peZoom, peMaxZoom(a));
    $('pe-zoom').textContent = t('fmt.zoom', { n: peZoom });
    $('pe-zoom-in').disabled = peZoom >= peMaxZoom(a);
    $('pe-zoom-out').disabled = peZoom <= PE_ZOOMS[0];
    var dpr = window.devicePixelRatio || 1;
    peCanvas.width = a.w * peZoom * dpr; peCanvas.height = a.h * peZoom * dpr;
    peCanvas.style.width = a.w * peZoom + 'px'; peCanvas.style.height = a.h * peZoom + 'px';
    $('pe-w').value = a.w; $('pe-h').value = a.h;
    $('pe-undo').disabled = !ed.undo.length;
    $('pe-redo').disabled = !ed.redo.length;
    $('pe-edited').hidden = !artOverrides[ed.id];
    $('pe-revert').disabled = !artOverrides[ed.id] && artToCodes(a) + a.w === artToCodes(ART_ORIGINAL[ed.id]) + ART_ORIGINAL[ed.id].w;
    var saveKey = dirty() || !artOverrides[ed.id] ? 'pe.key.save' : 'pe.key.saved';
    $('pe-save').title = t(saveKey);
    $('pe-save').setAttribute('aria-label', t(saveKey));
    $('pe-save').disabled = !dirty() && !!artOverrides[ed.id];
    peDraw();
    pePreview();
  }

  function peDraw() {
    var a = ed.art, z = peZoom, dpr = window.devicePixelRatio || 1, g = peCtx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    var preview = shape ? shapePixels(shape) : null;
    for (var y = 0; y < a.h; y++) {
      for (var x = 0; x < a.w; x++) {
        var c = a.px[y * a.w + x];
        if (preview && preview[y * a.w + x]) c = peColour;
        if (c < 0) {                                  // clear: a checkerboard
          g.fillStyle = (x + y) % 2 ? '#c9cfd8' : '#e6e9ee';
          g.fillRect(x * z, y * z, z, z);
        } else {
          g.fillStyle = COLOURS[c];
          g.fillRect(x * z, y * z, z, z);
        }
      }
    }
    if (gridOn() && z >= 4) {
      g.fillStyle = 'rgba(0, 0, 0, .18)';
      for (var gx = 1; gx < a.w; gx++) g.fillRect(gx * z, 0, 1 / dpr, a.h * z);
      for (var gy = 1; gy < a.h; gy++) g.fillRect(0, gy * z, a.w * z, 1 / dpr);
      if (z >= 8) {                                    // every 8th line stronger
        g.fillStyle = 'rgba(0, 0, 0, .35)';
        for (gx = 8; gx < a.w; gx += 8) g.fillRect(gx * z, 0, 1 / dpr, a.h * z);
        for (gy = a.h - 8; gy > 0; gy -= 8) g.fillRect(0, gy * z, a.w * z, 1 / dpr);
      }
    }
    if (peHover && !shape) {
      g.strokeStyle = 'rgba(255, 255, 255, .9)';
      g.lineWidth = 1;
      g.strokeRect(peHover[0] * z + 0.5, peHover[1] * z + 0.5, z - 1, z - 1);
    }
  }
  function gridOn() { return $('pe-grid').getAttribute('aria-pressed') === 'true'; }
  function toggleGrid() {
    $('pe-grid').setAttribute('aria-pressed', String(!gridOn()));
    if (ed) peDraw();
  }
  $('pe-grid').addEventListener('click', toggleGrid);

  /** Zooms a step in (dir 1) or out (-1), keeping the art pixel under the
   * pointer (or the stage's centre) where it is. */
  function peZoomBy(dir, clientX, clientY) {
    var i = PE_ZOOMS.indexOf(peZoom), next = Math.min(PE_ZOOMS[clamp(i + dir, 0, PE_ZOOMS.length - 1)], peMaxZoom(ed.art));
    if (next === peZoom) return;
    var stage = $('pe-stage'), sr = stage.getBoundingClientRect(), cr = peCanvas.getBoundingClientRect();
    if (clientX === undefined) { clientX = sr.left + sr.width / 2; clientY = sr.top + sr.height / 2; }
    var ax = (clientX - cr.left) / peZoom, ay = (clientY - cr.top) / peZoom;   // art px under the point
    ed.zoom = next;
    peRefresh();
    cr = peCanvas.getBoundingClientRect();
    stage.scrollLeft += cr.left + ax * next - clientX;
    stage.scrollTop += cr.top + ay * next - clientY;
  }
  $('pe-zoom-in').addEventListener('click', function () { peZoomBy(1); });
  $('pe-zoom-out').addEventListener('click', function () { peZoomBy(-1); });
  $('pe-stage').addEventListener('wheel', function (e) {
    if (!ed || !(e.ctrlKey || e.metaKey)) return;         // a plain wheel scrolls the stage
    e.preventDefault();
    peZoomBy(e.deltaY < 0 ? 1 : -1, e.clientX, e.clientY);
  }, { passive: false });

  /* ---- Tools */
  function linePixels(x0, y0, x1, y1, put) {        // Bresenham
    var dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1, err = dx + dy;
    for (;;) {
      put(x0, y0);
      if (x0 === x1 && y0 === y1) return;
      var e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /** The pixels a shape in progress covers, as a mask over the art. */
  function shapePixels(s) {
    var a = ed.art, mask = new Uint8Array(a.w * a.h);
    function put(x, y) { if (x >= 0 && y >= 0 && x < a.w && y < a.h) mask[y * a.w + x] = 1; }
    var x0 = s.x0, y0 = s.y0, x1 = s.x1, y1 = s.y1;
    if (s.tool === 'line') { linePixels(x0, y0, x1, y1, put); return mask; }
    if (s.square) {                                  // Shift: as wide as tall
      var side = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      x1 = x0 + (x1 < x0 ? -side : side); y1 = y0 + (y1 < y0 ? -side : side);
    }
    var lx = Math.min(x0, x1), hx = Math.max(x0, x1), ly = Math.min(y0, y1), hy = Math.max(y0, y1);
    var filled = s.tool === 'rectfill' || s.tool === 'circlefill', x, y;
    if (s.tool === 'rect' || s.tool === 'rectfill') {
      for (y = ly; y <= hy; y++) for (x = lx; x <= hx; x++) {
        if (filled || x === lx || x === hx || y === ly || y === hy) put(x, y);
      }
      return mask;
    }
    // An ellipse filling the box: a pixel is in if its centre is inside;
    // the outline is the inside pixels with a 4-neighbour outside.
    var cx = (lx + hx + 1) / 2, cy = (ly + hy + 1) / 2, rx = (hx - lx + 1) / 2, ry = (hy - ly + 1) / 2;
    function inside(px, py) {
      if (px < lx || px > hx || py < ly || py > hy) return false;
      var u = (px + 0.5 - cx) / rx, v = (py + 0.5 - cy) / ry;
      return u * u + v * v <= 1.0001 + 0.5 / Math.max(rx, ry);
    }
    for (y = ly; y <= hy; y++) for (x = lx; x <= hx; x++) {
      if (!inside(x, y)) continue;
      if (filled || !inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1)) put(x, y);
    }
    return mask;
  }
  function floodFill(x, y, c) {
    var a = ed.art, from = a.px[y * a.w + x];
    if (from === c) return;
    var stack = [x, y];
    while (stack.length) {
      var py = stack.pop(), px = stack.pop();
      if (px < 0 || py < 0 || px >= a.w || py >= a.h || a.px[py * a.w + px] !== from) continue;
      a.px[py * a.w + px] = c;
      stack.push(px + 1, py, px - 1, py, px, py + 1, px, py - 1);
    }
  }
  function cellAt(e) {
    var r = peCanvas.getBoundingClientRect();
    return [Math.floor((e.clientX - r.left) / r.width * ed.art.w), Math.floor((e.clientY - r.top) / r.height * ed.art.h)];
  }
  function setPx(x, y) {
    var a = ed.art;
    if (x >= 0 && y >= 0 && x < a.w && y < a.h) a.px[y * a.w + x] = peColour;
  }
  var pencilAt = null, strokeFrom = null;   // the art before this stroke
  function cancelShape() { shape = null; strokeFrom = null; peDraw(); }
  /** After a stroke: an undo step only if it changed a pixel, so a click
   * that changes nothing keeps the redo stack. */
  function commitStroke() {
    var b = strokeFrom;
    strokeFrom = null;
    if (!b || b.w === ed.art.w && b.h === ed.art.h && b.px.every(function (v, i) { return v === ed.art.px[i]; })) return;
    snapshot(b);
  }

  peCanvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  peCanvas.addEventListener('pointerdown', function (e) {
    if (!ed) return;
    var p = cellAt(e);
    if (e.button === 2) {                            // eyedropper
      var a = ed.art;
      if (p[0] >= 0 && p[1] >= 0 && p[0] < a.w && p[1] < a.h) pickColour(a.px[p[1] * a.w + p[0]]);
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    peCanvas.setPointerCapture(e.pointerId);
    strokeFrom = copyArt(ed.art);
    if (peTool === 'pencil') {
      setPx(p[0], p[1]);
      pencilAt = p;
      peRefresh();
    } else if (peTool === 'fill') {
      if (p[0] >= 0 && p[1] >= 0 && p[0] < ed.art.w && p[1] < ed.art.h) floodFill(p[0], p[1], peColour);
      commitStroke();
      peRefresh();
    } else {
      shape = { tool: peTool, x0: p[0], y0: p[1], x1: p[0], y1: p[1], square: e.shiftKey };
      peDraw();
    }
  });
  peCanvas.addEventListener('pointermove', function (e) {
    if (!ed) return;
    var p = cellAt(e);
    peHover = p;
    if (pencilAt) {
      linePixels(pencilAt[0], pencilAt[1], p[0], p[1], setPx);
      pencilAt = p;
      peDraw();
    } else if (shape) {
      shape.x1 = p[0]; shape.y1 = p[1]; shape.square = e.shiftKey;
      peDraw();
    } else peDraw();
  });
  peCanvas.addEventListener('pointerleave', function () { peHover = null; if (ed && !shape) peDraw(); });
  function endStroke() {
    if (!ed) return;
    if (pencilAt) pencilAt = null;
    else if (shape) {
      var mask = shapePixels(shape);
      for (var i = 0; i < mask.length; i++) if (mask[i]) ed.art.px[i] = peColour;
      shape = null;
    }
    commitStroke();
    peRefresh();
  }
  peCanvas.addEventListener('pointerup', endStroke);
  peCanvas.addEventListener('pointercancel', function () {
    if (!ed) return;
    pencilAt = shape = null;
    commitStroke();
    peRefresh();
  });

  document.addEventListener('keydown', function (e) {
    if (!ed || pe.hidden || /^(INPUT|TEXTAREA)$/.test(e.target.tagName) && e.target.type === 'number') return;
    var k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (mod && k === 'z') { e.preventDefault(); undo(!e.shiftKey); return; }
    if (mod && k === 'y') { e.preventDefault(); undo(false); return; }
    if (mod || e.altKey) return;
    var tools = { p: 'pencil', b: 'pencil', l: 'line', r: e.shiftKey ? 'rectfill' : 'rect', c: e.shiftKey ? 'circlefill' : 'circle', f: 'fill' };
    if (tools[k]) { pickTool(tools[k]); e.preventDefault(); }
    else if (k === 'g') { toggleGrid(); e.preventDefault(); }
    else if (k === '+' || k === '=') { peZoomBy(1); e.preventDefault(); }
    else if (k === '-' || k === '_') { peZoomBy(-1); e.preventDefault(); }
  });

  /** Resize, keeping the bottom-left: scenery stands on its bottom row. */
  function resizeArt() {
    var w = clamp(Math.round(+$('pe-w').value) || ed.art.w, 1, 256), h = clamp(Math.round(+$('pe-h').value) || ed.art.h, 1, 256);
    if (w === ed.art.w && h === ed.art.h) { peRefresh(); return; }
    snapshot();
    var a = ed.art, b = blankArt(w, h);
    for (var y = 0; y < h; y++) {
      var sy = a.h - h + y;
      if (sy < 0 || sy >= a.h) continue;
      for (var x = 0; x < Math.min(w, a.w); x++) b.px[y * w + x] = a.px[sy * a.w + x];
    }
    ed.art = b;
    peRefresh();
  }
  $('pe-w').addEventListener('change', resizeArt);
  $('pe-h').addEventListener('change', resizeArt);

  /** How it looks in the game: on a strip of sky and earth at the game's
   * scale (and its zoomed-out tiers), on its tile, or in the title. */
  function pePreview() {
    var box = $('pe-preview'), a = ed.art, id = ed.id;
    box.textContent = '';
    function add(c, label) {
      var f = document.createElement('figure');
      f.appendChild(c);
      if (label) { var cap = document.createElement('figcaption'); cap.textContent = label; f.appendChild(cap); }
      box.appendChild(f);
    }
    if (id.indexOf('icon-') === 0) {
      [2, 1].forEach(function (s) {
        var c = document.createElement('canvas'), g = c.getContext('2d');
        var tile = ICON_INFO.tiles[ICON_INFO.family[id.slice(5)]] || ICON_INFO.tiles.other;
        c.width = c.height = 18 * s;
        g.fillStyle = tile[2]; g.fillRect(0, 0, 18 * s, 18 * s);
        g.fillStyle = tile[1]; g.fillRect(0, 0, 17 * s, 17 * s);
        g.fillStyle = tile[0]; g.fillRect(s, s, 16 * s, 16 * s);
        g.drawImage(artCanvas(a, s), s, s);
        add(c);
      });
      return;
    }
    var title = TITLE_IDS.indexOf(id) >= 0;
    if (title || id.indexOf('sky-') === 0) {
      var s = title ? 2 : 3, sky = document.createElement('canvas'), sg = sky.getContext('2d');
      sky.width = a.w * s + 16; sky.height = a.h * s + 16;
      sg.fillStyle = id === 'logo' ? '#efe4c4' : DAY.sky[0];
      sg.fillRect(0, 0, sky.width, sky.height);
      sg.drawImage(artCanvas(a, s), 8, 8);
      add(sky);
      return;
    }
    var sp = SCENE.sprites[id.slice(6)], under = /^(crypt|grave|cellar|deep)$/.test(sp.role);
    var arts = [a].concat([2, 3].map(function (k) { return shrinkArt(a, k, sp.soft); }));
    arts.forEach(function (art, i) {
      var c = document.createElement('canvas'), g = c.getContext('2d');
      var W = Math.max(art.w * SCENE_SCALE + 24, 48), sky = under ? 10 : art.h * SCENE_SCALE + 10, H = sky + (under ? art.h * SCENE_SCALE + 12 : 14);
      c.width = W; c.height = H;
      g.fillStyle = DAY.sky[1]; g.fillRect(0, 0, W, sky);
      g.fillStyle = STRATA[0][1]; g.fillRect(0, sky, W, H - sky);
      g.fillStyle = '#6a4321'; g.fillRect(0, sky, W, EARTH_TURF);
      var x = Math.round((W - art.w * SCENE_SCALE) / 2);
      g.drawImage(artCanvas(art, SCENE_SCALE), x, under ? sky + EARTH_TURF : sky - art.h * SCENE_SCALE + SCENE_SCALE);
      add(c, i === 1 ? t('pe.tiers') : '');
    });
  }

  /* ---- Save, revert, download, see it in the game */
  function saveEdit() {
    var same = artToCodes(ed.art) + ed.art.w === artToCodes(ART_ORIGINAL[ed.id]) + ART_ORIGINAL[ed.id].w;
    storeArt(ed.id, same ? null : ed.art);
    applyArt(ed.id, ed.art);
    ed.saved = artToCodes(ed.art) + ed.art.w;
    peRefresh();
  }
  $('pe-save').addEventListener('click', saveEdit);
  $('pe-revert').addEventListener('click', function () {
    snapshot();
    ed.art = copyArt(ART_ORIGINAL[ed.id]);
    storeArt(ed.id, null);
    applyArt(ed.id, ed.art);
    ed.saved = artToCodes(ed.art) + ed.art.w;
    peRefresh();
  });
  $('pe-download').addEventListener('click', function () {
    var name = ed.id + '.png';
    artCanvas(ed.art, 1).toBlob(function (blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
    }, 'image/png');
  });
  /** Saves, closes the page and shows the sprite in Explore: for scenery,
   * a view where the layout really shows one; for an icon, its best-known
   * event; the logo is on the splash already (the other titles have no
   * button: they show only after a run). */
  $('pe-play').addEventListener('click', function () {
    if (dirty()) saveEdit();
    var id = ed.id;
    pe.hidden = true; $('dev-index').hidden = false; ed = null;
    dev.hidden = true;
    if (TITLE_IDS.indexOf(id) >= 0) return;
    if (waiting) explore();
    if (id.indexOf('scene-') === 0) {
      var name = id.slice(6), spans = [120, 60, 300, 700];
      for (var i = 0; i < spans.length; i++) {
        view = clampView({ from: LO, to: LO + spans[i] });
        var perYear = width() / span();
        var hit = scenePlacesShown().filter(function (it) { return it.p.name === name; })[0];
        if (hit) {
          var at = hit.p.year + (hit.dx + (hit.w || 0) / 2) / perYear;
          flyTo({ from: at - spans[i] / 2, to: at + spans[i] / 2 }, 0);
          return;
        }
      }
      var sp = SCENE.sprites[name];
      flyTo({ from: (sp.from + sp.to) / 2 - 60, to: (sp.from + sp.to) / 2 + 60 }, 0);
    } else if (id.indexOf('icon-') === 0) {
      var kind = id.slice(5), best = EVENTS.filter(function (e) { return e.kind === kind; })
        .sort(function (a, b) { return b.score - a.score; })[0];
      if (best) flyTo({ from: best.year - 40, to: best.year + 40 }, 0);
    }
  });

  function reset() {
    if (exploring()) {
      mode = 'play';
      exploreSel = null;
      exploreShown = [];
      document.body.classList.remove('exploring');
    }
    rounds = [];
    selected = -1;
    locked = false;
    results.hidden = true;
    refresh();
    if (!waiting) arm();
  }

  $('reset').addEventListener('click', function () { waiting = false; reset(); });

  var T_ATTRS = ['title', 'placeholder', 'aria-label'];
  function translateStatic() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-t]'), function (node) {
      node.textContent = t(node.getAttribute('data-t'));
    });
    T_ATTRS.forEach(function (name) {
      var mark = 'data-t-' + name;
      Array.prototype.forEach.call(document.querySelectorAll('[' + mark + ']'), function (node) {
        node.setAttribute(name, t(node.getAttribute(mark)));
      });
    });
    document.documentElement.lang = STRINGS.lang || 'en';
  }

  // --------------------------------------------------------------------- boot
  translateStatic();
  resize();
  reset();

  // Handle for the console, and for tests.
  window.TimelineGuesser = {
    events: EVENTS,
    start: begin,
    reset: reset,
    place: placeAt,
    lockIn: lockIn,
    select: select,
    yearPoints: yearPoints,
    yearsOff: yearsOff,
    get rounds() { return rounds; },
    get selected() { return selected; },
    get shown() { return exploreShown; },
    get scenery() { return scenePlacesShown(); },
    exploreSelect: exploreSelect,
    get view() { return { from: view.from, to: view.to }; },
    setView: function (from, to) { setView({ from: from, to: to }); draw(); },
    setHour: function (h) { clockHour = h; draw(); },   // a fixed clock hour for the sky (null: the real clock)
    get sky() { return skyTime(); },
    get waiting() { return waiting; },
    get missingKeys() { return Object.keys(missingKeys); },
    get exploreMax() { return exploreMax(); }
  };
})();
