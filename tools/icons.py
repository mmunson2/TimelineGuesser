# -*- coding: utf-8 -*-
"""Pixel-art icons for event kinds -> js/icons.js.

    python3 tools/icons.py            # or: make icons

Each icon is a 16x16 pixel grid drawn below (strings or small drawing
helpers), given a dark outline automatically, and set on an 18x18 beveled
tile whose colour says the family (people, conflict, church...), in the
spirit of medieval strategy-game command buttons. Original art: nothing is
copied from any game.

The output is SVG symbol markup, injected once by js/app.js and used with
<use href="#ico-<kind>">.
"""
import json
import math
import os

import palette as pal

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "js", "icons.js")
N = 16

PALETTE = {                                       # all from tools/palette.py
    "k": "#1c130c",   # outline / black
    "g": "#d9a531", "G": "#f4d77a", "y": "#94661c",   # gold
    "r": "#b8352c", "R": "#6e2c24",                   # red
    "w": "#efe4c4", "W": "#b9ab8a",                   # parchment / bone
    "s": "#d6e4ea", "S": "#7d8a96",                   # steel
    "b": "#8a5a32", "B": "#6a4321",                   # wood
    "n": "#5c9a3e", "N": "#3a6029",                   # green
    "u": "#4a7cc4", "U": "#294d86",                   # blue
    "c": "#b8b1a3", "C": "#857e71",                   # stone
    "o": "#e2762a", "Y": "#f4d77a",                   # flame
    "f": "#e8b88e",                                   # skin
    "p": "#8b5bb5",                                   # purple
    "l": "#a9cbe8", "L": "#6fa3d6",                   # glass
}
SHADOW = "#2e2119"                                    # the logo's drop shadow

# Tile background by family: (fill, light bevel, dark bevel).
FAMILY = {
    "people": ("#294d86", "#4a7cc4", "#1c130c"),
    "conflict": ("#6e2c24", "#a9503c", "#1c130c"),
    "church": ("#43305a", "#8b5bb5", "#1c130c"),
    "culture": ("#2c4a2a", "#5c9a3e", "#1c130c"),
    "works": ("#6a4321", "#94661c", "#2e2119"),
    "nature": ("#4a331f", "#8a5a32", "#1c130c"),
    "other": ("#4a5664", "#7d8a96", "#1c130c"),
    "ui": ("#5e584e", "#857e71", "#1c130c"),
}
pal.check(PALETTE, "icons PALETTE")
pal.check(FAMILY, "icons FAMILY")
pal.check([SHADOW], "icons SHADOW")


class Grid:
    def __init__(self, rows=None):
        self.g = [["."] * N for _ in range(N)]
        if rows:
            assert len(rows) <= N, len(rows)
            for y, row in enumerate(rows):
                assert len(row) == N, (y, row, len(row))
                for x, ch in enumerate(row):
                    self.g[y][x] = ch

    def px(self, x, y, c):
        if 0 <= x < N and 0 <= y < N:
            self.g[y][x] = c

    def line(self, x0, y0, x1, y1, c):
        steps = max(abs(x1 - x0), abs(y1 - y0)) or 1
        for i in range(steps + 1):
            self.px(round(x0 + (x1 - x0) * i / steps), round(y0 + (y1 - y0) * i / steps), c)

    def rect(self, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.px(x, y, c)

    def outlined(self):
        """A dark edge round every coloured pixel (8 neighbours), AoE-chunky."""
        out = [row[:] for row in self.g]
        for y in range(N):
            for x in range(N):
                if self.g[y][x] != ".":
                    continue
                for dx in (-1, 0, 1):
                    for dy in (-1, 0, 1):
                        xx, yy = x + dx, y + dy
                        if 0 <= xx < N and 0 <= yy < N and self.g[yy][xx] not in ".k":
                            out[y][x] = "k"
        return out


def birth():
    return Grid([
        "................",
        "................",
        "......ffff......",
        ".....ffffff.....",
        ".....fkffkf.....",
        ".....ffffff.....",
        "....wwwwwwww....",
        "...wwwwWwwwwW...",
        "...wwwwwwWwwW...",
        "...wWwwwwwwwW...",
        ".b..wwwwwwww..b.",
        ".bbbbbbbbbbbbbb.",
        "..bBBBBBBBBBBb..",
        "...BBBBBBBBBB...",
        "................",
        "................",
    ])


def death():
    return Grid([
        "................",
        "................",
        ".....wwwwww.....",
        "....wwwwwwwW....",
        "...wwwwwwwwwW...",
        "...wkkkwwkkkW...",
        "...wkkkwwkkkW...",
        "...wwkwwwwkwW...",
        "...wwwwkkwwwW...",
        "....wwwkkwwW....",
        ".....wwwwwW.....",
        ".....wkwkwk.....",
        ".....WWWWWW.....",
        "................",
        "................",
        "................",
    ])


def crown():
    return Grid([
        "................",
        "................",
        "................",
        ".g.....gg.....g.",
        ".gG...gGGg...Gg.",
        ".gGg.gGrrGg.gGg.",
        ".gGggGgrrgGggGg.",
        ".gGgggggggggggg.",
        ".yyyyyyyyyyyyyy.",
        ".grgGgugGgrgGgr.",
        ".yyyyyyyyyyyyyy.",
        "................",
        "................",
        "................",
        "................",
        "................",
    ])


def swords():
    g = Grid()
    for i in range(1, 10):
        g.px(i, i, "s"); g.px(i + 1, i, "S")
        g.px(14 - i, i, "s"); g.px(13 - i, i, "S")
    for x, y in ((11, 9), (12, 8), (9, 11), (8, 12)):
        g.px(x, y, "g")
    for x, y in ((4, 9), (3, 8), (6, 11), (7, 12)):
        g.px(x, y, "g")
    g.px(11, 11, "b"); g.px(12, 12, "b"); g.px(13, 13, "G")
    g.px(4, 11, "b"); g.px(3, 12, "b"); g.px(2, 13, "G")
    return g


def siege():
    return Grid([
        "................",
        "................",
        ".cc.cc.cc.......",
        ".cc.cc.cc..b..b.",
        ".ccccccccc.bbbb.",
        ".cCcccCccc.b..b.",
        ".ccccccccC.bbbb.",
        ".ccCcccccc.b..b.",
        ".cccccCccc.bbbb.",
        ".cCcccccCc.b..b.",
        ".ccccccccc.bbbb.",
        ".ccccCcccC.b..b.",
        ".ccccccccc.bbbb.",
        "nnnnnnnnnnnnnnnn",
        "................",
        "................",
    ])


def shield():
    return Grid([
        "................",
        "..gggggggggggg..",
        "..grrrrggrrrRg..",
        "..grrrrggrrrRg..",
        "..grrrrggrrrRg..",
        "..gggggggggggg..",
        "..grrrrggrrrRg..",
        "..grrrrggrrrRg..",
        "...grrrggrrRg...",
        "...grrrggrrRg...",
        "....grrggrRg....",
        ".....grggRg.....",
        "......gggg......",
        ".......gg.......",
        "................",
        "................",
    ])


def revolt():
    return Grid([
        "...........o....",
        "...s.s.s..oYo...",
        "...s.s.s..oYYo..",
        "...s.s.s..rYYo..",
        "...s.s.s..roYo..",
        "...sssss...rr...",
        ".....b.....BB...",
        ".....b.....bb...",
        ".....b.....bb...",
        ".....b.....bb...",
        ".....b.....bb...",
        ".....b.....bb...",
        ".....b.....bb...",
        ".....b.....bb...",
        "................",
        "................",
    ])


def flag():
    return Grid([
        "...G............",
        "...buuuuuuuu....",
        "...buuuuuuuuu...",
        "...buuuGGuuuu...",
        "...buuuGGuuuU...",
        "...buuuuuuuU....",
        "...buuuuuuuu....",
        "...b............",
        "...b............",
        "...b............",
        "...b............",
        "..nbnnn.........",
        ".nnnnnnnnn......",
        "nnNnnnnNnnnn....",
        "................",
        "................",
    ])


def scroll():
    return Grid([
        "................",
        "..WWWWWWWWWWW...",
        ".WwwwwwwwwwwwW..",
        "..wwwwwwwwwww...",
        "..wCCCCCCCCww...",
        "..wwwwwwwwwww...",
        "..wCCCCCCCwww...",
        "..wwwwwwwwwww...",
        "..wCCCCCwwwww...",
        "..wwwwwwwrrrw...",
        "..wwwwwwrrrrr...",
        ".WwwwwwwrrRrr...",
        "..WWWWWWWrrr....",
        ".........r.r....",
        "................",
        "................",
    ])


def scales():
    g = Grid()
    g.rect(7, 1, 8, 12, "g")
    g.rect(1, 3, 14, 3, "g")
    g.line(2, 4, 0, 8, "y"); g.line(2, 4, 4, 8, "y")
    g.line(13, 4, 11, 8, "y"); g.line(13, 4, 15, 8, "y")
    g.rect(0, 8, 4, 8, "G"); g.rect(1, 9, 3, 9, "g")
    g.rect(11, 8, 15, 8, "G"); g.rect(12, 9, 14, 9, "g")
    g.rect(5, 13, 10, 13, "g"); g.rect(4, 14, 11, 14, "y")
    return g


def cross():
    g = Grid()
    g.rect(6, 1, 9, 14, "g")
    g.rect(2, 4, 13, 6, "g")
    g.rect(9, 1, 9, 14, "y"); g.rect(2, 6, 13, 6, "y")
    g.rect(6, 1, 6, 14, "G"); g.rect(2, 4, 13, 4, "G")
    return g


def mitre():
    return Grid([
        "................",
        ".......gg.......",
        "......wggw......",
        ".....wwggwW.....",
        "....wwwggwwW....",
        "....wwwggwwW....",
        "...wwwwggwwwW...",
        "...wwwwggwwwW...",
        "...gggggggggg...",
        "...wwwwggwwwW...",
        "...wwwwggwwwW...",
        "...wwwwggwwwW...",
        "...gggggggggg...",
        "....rr....rr....",
        "....rR....rR....",
        "................",
    ])


def flames():
    return Grid([
        "................",
        ".......o........",
        "......oo....o...",
        "......ooo..oo...",
        "..o..oooo..ooo..",
        "..oo.ooYoo.oooo.",
        ".ooo.oYYoooYoo..",
        ".oooooYYYooYooo.",
        ".ooYooYYYYoYYoo.",
        ".ooYYoYYYYYYYoo.",
        ".rooYYYYYYYYYor.",
        ".rrooYYYYYYYorr.",
        "..rroooYYYoorr..",
        "...rrrrrrrrrr...",
        "................",
        "................",
    ])


def book():
    return Grid([
        "................",
        "................",
        "................",
        "..WWWW....WWWW..",
        ".wwwwwW..Wwwwww.",
        ".wrrwww..wCCCCw.",
        ".wrrCCw..wwwwww.",
        ".wwwwww..wCCCCw.",
        ".wCCCCw..wwwwww.",
        ".wwwwww..wCCCww.",
        ".wCCCww..wwwwww.",
        ".wwwwwwbbwwwwww.",
        ".bbbbbbbbbbbbbb.",
        "..BBBBBBBBBBBB..",
        "................",
        "................",
    ])


def quill():
    return Grid([
        "............ww..",
        "...........wwW..",
        "..........wwW...",
        ".........wwW....",
        "........wwW.....",
        ".......wwW......",
        "......wwW.......",
        "......wW........",
        ".....s..........",
        "...UUUU.........",
        "..UuuuuU........",
        ".UuuuuuuU.......",
        ".UuuuuuuU.......",
        ".UUUUUUUU.......",
        "................",
        "................",
    ])


def church():
    return Grid([
        "......g.........",
        "......u.........",
        ".....uuu........",
        ".....uUu........",
        "....uuuuu.......",
        "....uuUuu.......",
        "...uuuuuuu......",
        "...ccccccc.uuuu.",
        "...cCkkkCcuuuuuu",
        "...cCkkkCcccccc.",
        "...ccccccccCccc.",
        "...cCcccCcckkcc.",
        "...cccBBccckkcc.",
        "..cccBBBBcccccc.",
        "................",
        "................",
    ])


def gear():
    g = Grid()
    cx = cy = 7.5
    for y in range(N):
        for x in range(N):
            d = math.hypot(x - cx, y - cy)
            a = math.atan2(y - cy, x - cx)
            tooth = (math.cos(8 * a) > 0.35)
            if d <= 4.6 or (d <= 6.6 and tooth):
                g.px(x, y, "s" if (x + y) < 15 else "S")
            if d <= 1.6:
                g.px(x, y, "k")
    return g


def ship():
    return Grid([
        "........g.......",
        "........b.......",
        "....wwwwbwwwww..",
        "....wwwwbwwwwW..",
        "....wwrwbwrwwW..",
        "....wrrrbrrrwW..",
        "....wwrwbwrwwW..",
        "....wwwwbwwwwW..",
        "........b.......",
        ".bb.....b.....bb",
        ".bbbbbbbbbbbbbbb",
        "..bBBBBBBBBBBBb.",
        "...BBBBBBBBBBB..",
        "uuuuuuuuuuuuuuuu",
        ".U..U..U..U..U..",
        "................",
    ])


def palette():
    return Grid([
        "................",
        "................",
        "....bbbbbbb.....",
        "..bbbbbbbbbbb...",
        ".bbrbbbbbubbbb..",
        ".bbbbbbbbbbbbbb.",
        "bbYbbbbbbbbnbbb.",
        "bbbbbbbbbbbbbbb.",
        "bbbbbb..bbbbbbb.",
        ".bbbb...bbbpbbb.",
        ".bbbbb.bbbbbbb..",
        "..bbbbbbbbbbb...",
        "....bbbbbbB.....",
        "................",
        "................",
        "................",
    ])


def harp():
    g = Grid()
    g.line(3, 1, 3, 14, "g")
    g.line(3, 1, 13, 6, "g")
    g.line(13, 6, 4, 14, "y")
    g.line(12, 6, 4, 13, "y")
    for x in (5, 7, 9, 11):
        top = 1 + round((x - 3) / 2) + 1
        bottom = round(14 - (x - 4) * 8 / 9) - 1
        g.line(x, top, x, bottom, "w")
    g.rect(2, 14, 5, 14, "y")
    return g


def hourglass():
    return Grid([
        "................",
        "..bbbbbbbbbbbb..",
        "...wwwwwwwwww...",
        "...wYYYYYYYYw...",
        "....wYYYYYYw....",
        ".....wYYYYw.....",
        "......wYYw......",
        ".......ww.......",
        "......wYww......",
        ".....wwYwww.....",
        "....wwwYwwww....",
        "...wwwYYYwwww...",
        "...wYYYYYYYYw...",
        "..bbbbbbbbbbbb..",
        "................",
        "................",
    ])


def medal():
    g = Grid()
    for y in range(N):
        for x in range(N):
            d = math.hypot(x - 7.5, y - 7.5)
            if d <= 6.4:
                g.px(x, y, "y" if d > 5.2 else ("G" if x + y < 13 else "g"))
    g.rect(6, 6, 9, 9, "r"); g.px(6, 6, "w")
    return g


def sprout():
    """A seedling in a clay pot: the Easy level."""
    return Grid([
        "................",
        "................",
        "........nn......",
        "...nn..nnnn.....",
        "..nnnn.nnNN.....",
        "..nNNNnnNN......",
        "...NNNnNN.......",
        ".......N........",
        ".......N........",
        "....rrrrrrrr....",
        "....RRRRRRRR....",
        ".....rrrrrr.....",
        ".....rrrrrR.....",
        "......rrrR......",
        "................",
        "................",
    ])


def beaker():
    """A flask of bubbling green liquid: the experimental user-testing modes."""
    return Grid([
        "...........w....",
        ".........w..w...",
        ".....cccccc.....",
        "......lLLl......",
        "......lLLl......",
        "......lLLl......",
        ".....lLLLLl.....",
        ".....lLLLLl.....",
        "....lLLLLLLl....",
        "....nnnnnnnn....",
        "...nnwnnnnnnn...",
        "...nnnnnnnwnN...",
        "..nnnwnnnnnnNN..",
        "..nnnnnnnnnnNN..",
        "..NNNNNNNNNNNN..",
        "................",
    ])


def magnifier(sign):
    """A lens in a gold rim on a wooden handle, with + or - (or nothing) on the glass."""
    def make():
        g = Grid()
        cx = cy = 6.0
        for y in range(N):
            for x in range(N):
                d = math.hypot(x - cx, y - cy)
                if d <= 5.6:
                    g.px(x, y, "y" if d > 4.5 else ("g" if d > 3.9 else ("l" if x + y < 11 else "L")))
        for i in range(4):
            g.px(10 + i, 11 + i, "b"); g.px(11 + i, 10 + i, "b"); g.px(11 + i, 11 + i, "B")
        if sign:
            g.rect(4, 6, 8, 6, "k")
        if sign == "+":
            g.rect(6, 4, 6, 8, "k")
        return g
    return make



def hammer_sickle():
    """The dev art page's button: tools of work - a hammer crossed with a
    sickle, gold. The blade is a crescent (one disc less another, offset up
    and left), broad on its back and tapering to the tip at the upper left."""
    g = Grid()
    for y in range(N):
        for x in range(N):
            px, py = x + 0.5, y + 0.5
            outer = math.hypot(px - 8.2, py - 7.2) <= 6.1
            inner = math.hypot(px - 6.6, py - 6.0) <= 5.0
            ang = math.degrees(math.atan2(-(py - 7.2), px - 8.2)) % 360
            if outer and not inner and not 150 < ang < 245:
                g.px(x, y, "G" if math.hypot(px - 8.2, py - 7.2) > 5.3 else "g")
    # The sickle's handle, from the heel of the blade down to the lower left.
    for i in range(4):
        g.px(5 - i, 11 + i, "y"); g.px(6 - i, 11 + i, "y")
    # The hammer: a handle from the lower right up to the middle, crossing
    # the blade, and a head across its top end.
    for i in range(7):
        g.px(13 - i, 13 - i, "y"); g.px(12 - i, 13 - i, "y")
    for i in range(5):
        g.px(1 + i, 7 - i, "g"); g.px(2 + i, 7 - i, "G"); g.px(2 + i, 8 - i, "g")
    return g


def timeline_icon():
    """Results: back to the timeline - a road of a line with year ticks and a pin's flag."""
    return Grid([
        "................",
        "................",
        ".......Wrrrr....",
        ".......WrrrrR...",
        ".......WrrrR....",
        ".......W........",
        ".......W........",
        ".......W........",
        "..g....W....g...",
        "..g....W....g...",
        ".bbbbbbbbbbbbbb.",
        ".BBBBBBBBBBBBBB.",
        "..g.........g...",
        "................",
        "................",
        "................",
    ])


# ---------------------------------------------------- pixel-editor controls
def _band(test, colour):
    """A grid with `colour` wherever test(x, y) holds."""
    g = Grid()
    for y in range(N):
        for x in range(N):
            c = test(x, y)
            if c:
                g.px(x, y, colour if c is True else c)
    return g


def pencil():
    """A yellow pencil, point down-left: graphite, bare wood, painted body, ferrule, eraser."""
    def at(x, y):
        off, u = x + y - 15, x - y                  # across and along the pencil
        if not -9 <= u <= 9:
            return None
        width = 1 if u < -7 else 2 if u < -5 else 3
        if off not in {1: (0,), 2: (0, 1), 3: (-1, 0, 1)}[width]:
            return None
        if u < -7:
            return "S"
        if u < -5:
            return "f"
        if u < 5:
            return "G" if off < 0 else "g" if off == 0 else "y"
        if u < 7:
            return "s"
        return "r"
    return _band(at, None)


def line_tool():
    return _band(lambda x, y: 0 <= x + y - 15 <= 1 and -9 <= x - y <= 9 and 2 <= x <= 13, "w")


def rect_tool(filled):
    def make():
        def at(x, y):
            if not (3 <= x <= 12 and 3 <= y <= 12):
                return None
            if filled:
                return "W" if x == 12 or y == 12 else "w"
            return "w" if x in (3, 4, 11, 12) or y in (3, 4, 11, 12) else None
        return _band(at, None)
    return make


def circle_tool(filled):
    def make():
        def at(x, y):
            d = math.hypot(x - 7.5, y - 7.5)
            if d > 5.8:
                return None
            if filled:
                return "W" if x + y > 18 and d > 3.5 else "w"
            return "w" if d > 3.8 else None
        return _band(at, None)
    return make


def bucket():
    """A tipped pail of paint pouring a blue drop."""
    g = Grid()
    for y in range(5, 14):                          # the pail, a little narrower at the foot
        inset = (y - 5) // 4
        g.rect(2 + inset, y, 9 - inset, y, "s")
        g.px(9 - inset, y, "S")
    g.rect(1, 5, 10, 5, "c")                        # rim
    for x, y in ((3, 4), (4, 3), (5, 2), (6, 2), (7, 3), (8, 4)):
        g.px(x, y, "C")                             # handle
    for x, y in ((10, 6), (11, 6), (11, 7), (12, 8), (12, 9), (13, 10), (12, 11), (13, 11), (12, 12), (13, 12)):
        g.px(x, y, "u")                             # paint pouring over the lip
    g.px(12, 10, "l")
    return g


def grid_icon():
    lines = (2, 6, 10, 14)
    return _band(lambda x, y: 2 <= x <= 14 and 2 <= y <= 14 and (x in lines or y in lines), "w")


def arrow_turn(flip):
    """A curved arrow over the top, head at the left end (undo) or the right (redo)."""
    def make():
        g = Grid()
        cx, cy = 8.0, 9.0
        for y in range(N):
            for x in range(N):
                d = math.hypot(x - cx, y - cy)
                if 3.4 <= d <= 5.4 and y <= cy:
                    g.px(15 - x if flip else x, y, "w")
        for y, (x0, x1) in ((9, (1, 6)), (10, (2, 5)), (11, (3, 4))):
            for x in range(x0, x1 + 1):
                g.px(15 - x if flip else x, y, "w")
        return g
    return make


def ring_arrow(colour, flip=False):
    """Round and back to the start: a ring arrow (mirrored when flip)."""
    def make():
        g = Grid()
        def px(x, y):
            g.px(15 - x if flip else x, y, colour)
        for y in range(N):
            for x in range(N):
                d = math.hypot(x - 7.5, y - 8)
                ang = math.degrees(math.atan2(-(y - 8), x - 7.5)) % 360
                if 3.4 <= d <= 5.4 and not 95 <= ang <= 165:
                    px(x, y)
        for x, (y0, y1) in ((4, (4, 4)), (5, (3, 5)), (6, (2, 6))):
            for y in range(y0, y1 + 1):
                px(x, y)
        return g
    return make


revert = ring_arrow("r")                 # pixel editor: back to the original, red
reset_icon = ring_arrow("w", flip=True)  # header: start over, white


def back():
    g = Grid()
    g.rect(5, 7, 13, 8, "w")
    for i, x in enumerate(range(1, 6)):
        g.rect(x, 7 - i, x, 8 + i, "w")
    return g


def download():
    g = Grid()
    g.rect(7, 1, 8, 7, "w")
    for i, y in enumerate(range(6, 10)):
        g.rect(4 + i, y, 11 - i, y, "w")
    g.rect(2, 12, 13, 13, "G")
    g.rect(2, 10, 3, 11, "G"); g.rect(12, 10, 13, 11, "G")
    return g


def eye():
    """See it in the game: an eye."""
    g = Grid()
    for x in range(1, 15):
        h = round(3.6 * math.sin(math.pi * (x - 0.5) / 14))
        g.rect(x, 8 - h, x, 7 + h, "w")
    for y in range(N):
        for x in range(N):
            if math.hypot(x - 7.5, y - 7.5) <= 2.6:
                g.px(x, y, "u")
    g.rect(7, 7, 8, 8, "k")
    g.px(6, 6, "l")
    return g


def check():
    """Use it in the game: a green tick."""
    g = Grid()
    for a, b in (((2, 8), (6, 12)), ((6, 12), (13, 4))):
        g.line(a[0], a[1], b[0], b[1], "n")
        g.line(a[0], a[1] - 1, b[0], b[1] - 1, "n")
        g.line(a[0], a[1] + 1, b[0], b[1] + 1, "N")
    return g


ICONS = {
    "birth": (birth, "people"),
    "death": (death, "people"),
    "life": (birth, "people"),           # a lifetime (Lifetimes test): shares the birth art for now
    "accession": (crown, "people"),
    "coronation": (crown, "people"),
    "reign": (crown, "people"),
    "battle": (swords, "conflict"),
    "siege": (siege, "conflict"),
    "war": (shield, "conflict"),
    "revolt": (revolt, "conflict"),
    "religion": (cross, "church"),
    "council": (mitre, "church"),
    "law": (scales, "church"),
    "treaty": (scroll, "church"),
    "culture": (book, "culture"),
    "treatise": (quill, "culture"),
    "artwork": (palette, "culture"),
    "music": (harp, "culture"),
    "founding": (flag, "works"),
    "building": (church, "works"),
    "invention": (gear, "works"),
    "exploration": (ship, "works"),
    "disaster": (flames, "nature"),
    "period": (hourglass, "other"),
    "other": (medal, "other"),
    # Controls, not kinds.
    "easy": (sprout, "culture"),         # splash levels: easy, medium (battle), hard (death)
    "explore": (magnifier(""), "ui"),
    "beaker": (beaker, "ui"),            # splash: user-testing modes (experimental)
    "zoomin": (magnifier("+"), "ui"),
    "zoomout": (magnifier("-"), "ui"),
    "reset": (reset_icon, "ui"),
    "devart": (hammer_sickle, "ui"),         # splash: the dev art page
    "timeline": (timeline_icon, "ui"),       # results: look at the timeline
    # The pixel editor (dev art page).
    "pencil": (pencil, "ui"),
    "line": (line_tool, "ui"),
    "rect": (rect_tool(False), "ui"),
    "rectfill": (rect_tool(True), "ui"),
    "circle": (circle_tool(False), "ui"),
    "circlefill": (circle_tool(True), "ui"),
    "bucket": (bucket, "ui"),
    "grid": (grid_icon, "ui"),
    "undo": (arrow_turn(False), "ui"),
    "redo": (arrow_turn(True), "ui"),
    "back": (back, "ui"),
    "download": (download, "ui"),
    "look": (eye, "ui"),
    "use": (check, "ui"),
    "revert": (revert, "ui"),
}


def symbol(kind, grid, family):
    fill, light, dark = FAMILY[family]
    parts = [
        '<rect width="18" height="18" fill="%s"/>' % dark,
        '<rect width="17" height="17" fill="%s"/>' % light,
        '<rect x="1" y="1" width="16" height="16" fill="%s"/>' % fill,
    ]
    cells = grid.outlined()
    by_colour = {}
    for y in range(N):
        x = 0
        while x < N:
            c = cells[y][x]
            if c == ".":
                x += 1
                continue
            start = x
            while x < N and cells[y][x] == c:
                x += 1
            by_colour.setdefault(c, []).append("M%d %dh%dv1h-%dz" % (start + 1, y + 1, x - start, x - start))
    for c, d in by_colour.items():
        parts.append('<path fill="%s" d="%s"/>' % (PALETTE[c], "".join(d)))
    return ('<symbol id="ico-%s" viewBox="0 0 18 18" shape-rendering="crispEdges">%s</symbol>'
            % (kind, "".join(parts)))


# ------------------------------------------------------------------- the logo
# "TimelineGuesser" in a small pixel font: gold letters, dark ink outline and
# a drop shadow, like a strategy game's title.
GLYPHS = {
    "T": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    "G": [".###.", "#...#", "#....", "#.###", "#...#", "#...#", ".###."],
    "i": ["#", ".", "#", "#", "#", "#", "#"],
    "l": ["#.", "#.", "#.", "#.", "#.", "#.", ".#"],
    "m": ["....", "....", "####.", "#.#.#", "#.#.#", "#.#.#", "#.#.#"],
    "e": ["....", "....", ".##.", "#..#", "####", "#...", ".###"],
    "n": ["....", "....", "###.", "#..#", "#..#", "#..#", "#..#"],
    "u": ["....", "....", "#..#", "#..#", "#..#", "#..#", ".###"],
    "s": ["....", "....", ".###", "#...", ".##.", "...#", "###."],
    "r": ["....", "....", "#.##", "##..", "#...", "#...", "#..."],
    # For the results banner, "Actual order".
    "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    "c": ["...", "...", ".##", "#..", "#..", "#..", ".##"],
    "t": [".#.", ".#.", "###", ".#.", ".#.", ".#.", "..#"],
    "a": ["....", "....", ".##.", "...#", ".###", "#..#", ".###"],
    "o": ["....", "....", ".##.", "#..#", "#..#", "#..#", ".##."],
    "d": ["...#", "...#", ".###", "#..#", "#..#", "#..#", ".###"],
    " ": ["..", "..", "..", "..", "..", "..", ".."],
    "F": ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
}

# Pixel titles: symbol id -> text. "logo" is the header / splash title;
# "actual" labels the results timeline (the true order).
TITLES = {"logo": "TimelineGuesser", "actual": "Actual order", "final": "Final score"}


def logo(text="TimelineGuesser", sym="logo"):
    rows = 7
    # Lay the letters out, one blank column between them.
    cols = []
    for ch in text:
        g = GLYPHS[ch]
        w = max(len(r) for r in g)
        for x in range(w):
            cols.append([(g[y][x] if x < len(g[y]) else ".") for y in range(rows)])
        cols.append(["."] * rows)
    cols.pop()
    # Each font pixel is 2x2 art pixels, so the 1px ink outline stays thin
    # and the gap between letters stays open.
    Z = 2
    W, H = len(cols) * Z + 3, rows * Z + 3          # room for outline and shadow
    grid = [["."] * W for _ in range(H)]
    for x, col in enumerate(cols):
        for y, c in enumerate(col):
            if c != "#":
                continue
            for yy in range(Z):
                for xx in range(Z):
                    ay = y * Z + yy
                    grid[ay + 1][x * Z + xx + 1] = "G" if ay < 4 else ("g" if ay < 10 else "y")
    out = [r[:] for r in grid]
    for y in range(H):                              # ink outline (8 neighbours)
        for x in range(W):
            if grid[y][x] != ".":
                continue
            if any(0 <= y + dy < H and 0 <= x + dx < W and grid[y + dy][x + dx] != "."
                   for dx in (-1, 0, 1) for dy in (-1, 0, 1)):
                out[y][x] = "k"
    shadow = [["."] * W for _ in range(H)]
    for y in range(H - 1):                          # shadow: the inked shape, down-right
        for x in range(W - 1):
            if out[y][x] != ".":
                shadow[y + 1][x + 1] = "S"
    flat = "".join(pal.code(PALETTE[out[y][x]] if out[y][x] != "." else SHADOW if shadow[y][x] != "." else None)
                   for y in range(H) for x in range(W))
    parts = []
    for layer, colours in ((shadow, {"S": SHADOW}), (out, PALETTE)):
        by = {}
        for y in range(H):
            x = 0
            while x < W:
                c = layer[y][x]
                if c == ".":
                    x += 1
                    continue
                start = x
                while x < W and layer[y][x] == c:
                    x += 1
                by.setdefault(c, []).append("M%d %dh%dv1h-%dz" % (start, y, x - start, x - start))
        for c, d in by.items():
            parts.append('<path fill="%s" d="%s"/>' % (colours[c], "".join(d)))
    return W, H, flat, ('<symbol id="ico-%s" viewBox="0 0 %d %d" shape-rendering="crispEdges">%s</symbol>'
                  % (sym, W, H, "".join(parts)))


def main():
    symbols = [symbol(k, make(), fam) for k, (make, fam) in ICONS.items()]
    titles = {}
    for sym, text in TITLES.items():
        w, h, px, mark = logo(text, sym)
        symbols.append(mark)
        titles[sym] = {"w": w, "h": h, "px": px}
        print("%s: %d x %d art pixels" % (sym, w, h))
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("/* Generated by tools/icons.py - do not edit by hand. Pixel-art icons for\n"
                " * event kinds, as SVG symbols (#ico-<kind>), injected by js/app.js. */\n")
        f.write("window.ICONS = %s;\n" % json.dumps("".join(symbols)))
        # For the dev-art page: each icon's family and the logo's size in art px.
        f.write("window.ICON_INFO = %s;\n" % json.dumps({
            "family": {k: fam for k, (make, fam) in ICONS.items()},
            "logo": titles["logo"],
            "actual": titles["actual"],
            "final": titles["final"],
            "titles": list(TITLES),
            # For the pixel editor: each icon's outlined 16x16 art as palette
            # codes (tools/palette.py), and the family tiles.
            "px": {k: "".join(pal.code(PALETTE[c]) if c != "." else "." for row in make().outlined() for c in row)
                   for k, (make, fam) in ICONS.items()},
            "tiles": FAMILY,
            "colours": pal.PALETTE}))
    print("%d icons -> %s" % (len(symbols), os.path.relpath(OUT, ROOT)))


if __name__ == "__main__":
    main()
