# -*- coding: utf-8 -*-
"""Pixel-art scenery for the timeline -> js/scenery.js.

    python3 tools/scenery.py            # or: make scenery

The timeline is the ground line: buildings, ships and trees stand on it at
the years they belong to, and the fields below change with the era. This
file draws the sprites (small palette-indexed grids, built with drawing
helpers) and says when each kind of thing belongs; js/app.js places and
draws them. Original art, in the spirit of medieval strategy games.

Historical plan (western Europe, England first - the game's focus):

  500-760    Late Roman ruins still stand; people live in wattle-and-thatch
             huts and timber halls. Ships are rowed, mastless (Sutton Hoo).
  600-1000   Small thatched stone chapels with a bellcote, no tower; towered
             churches only from c. 900 (Earls Barton, c. 970).
  670-1539   Abbeys (Monkwearmouth-Jarrow 674 on); from 1536 the Dissolution
             leaves roofless ruins.
  790-1070   Viking longships (Lindisfarne 793 to Stamford Bridge 1066);
             timber halls; Irish round towers (c. 950-1200).
  1020-1200  Romanesque churches and cathedrals (round arches, squat towers).
  1050-1180  Motte-and-bailey castles come with the Normans.
  1080-1350  Square stone keeps (White Tower, 1078 on).
  1150-1600  Gothic cathedrals with spires (Saint-Denis 1144, Salisbury).
  1185-1600  Post windmills (first English record c. 1185); watermills from
             900 (Domesday counts thousands); great barns from 1200.
  1250-1600  Half-timbered town houses (box-framed, jettied).
  1270-1500  Concentric castles (Edward I's Welsh castles, 1270s-90s).
  1420-1600  Carracks; 1440-1600 Renaissance domes (Florence 1436) and
             palazzi; 1485-1600 Tudor brick manors.
  1530-1600  Low angled bastion forts (the trace italienne).
  1100-1650  Stone town houses; 1350 on, Flemish stepped-gable brick houses;
             1480 on, tall Renaissance town houses; 1580 on, baroque churches.
  Churchyards from 700 (churchyard burial becomes the norm in the 8th-10th
  centuries): wooden crosses, a stone churchyard cross and a yew; stone
  headstones are post-medieval, so none here.
  Towns grow with the centuries (js/app.js), and past 1600 the land is one
  continuous Renaissance city.
  Fields:    open woodland and small plots early; long open-field strips
             from about 800; hedged enclosures creeping in after 1500.

Underground (a cut through the earth below the fields):
  Under churches: crypts from 650 (Hexham, Ripon, 670s); charnel crypts of
  stacked bones 1200-1600 (cleared at the Reformation; Sedlec 1511).
  Under churchyards: shrouded burials laid east-west, a coffin. Under stone
  and brick houses: vaulted cellars (undercrofts) from 1150.
  Deep finds at their own years: Roman catacombs 500-850 (pilgrims until the
  relics moved into churches, 8th-9th c.); furnished pagan graves 500-720;
  ship burials 600-1000 (Sutton Hoo c. 625, Oseberg 834), rotted to rivet
  rows; hoards 600-1100 (Staffordshire, Cuerdale); Norse warrior graves
  850-1000 (Repton 873); siege mines 1100-1500 (Rochester 1215); rabbit
  warrens from 1150 (rabbits came with the Normans); Black Death plague
  pits 1348-1400 (East Smithfield); coal bell pits from 1250; and at every
  date wells, badger setts and buried Roman floors.
"""
import json
import os
from collections import Counter

import palette

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "js", "scenery.js")

PALETTE = {                           # all from tools/palette.py
    "k": "#1c130c",                   # outline
    "t": "#d9a531", "T": "#94661c",   # thatch
    "b": "#8a5a32", "B": "#6a4321",   # timber
    "p": "#efe4c4", "P": "#b9ab8a",   # plaster
    "c": "#b8b1a3", "C": "#857e71", "d": "#5e584e",   # stone
    "r": "#a9503c", "R": "#6e2c24",   # tile roof
    "s": "#7d8a96", "S": "#4a5664",   # slate
    "u": "#4a7cc4",                   # lead / copper spire
    "w": "#1c130c",                   # window / doorway
    "g": "#5c9a3e", "G": "#3a6029", "l": "#8fb86a",   # leaves
    "y": "#d9a531",                   # gold
    "a": "#6fa3d6", "A": "#4a7cc4",   # water
    "e": "#efe4c4", "E": "#b9ab8a",   # sail / wool
    "x": "#a9503c", "X": "#6e2c24",   # brick
    "f": "#b8352c",                   # flag red
    "h": "#d6c38a", "H": "#94661c",   # hay
    "n": "#2e2119",                   # trunk
    "o": "#efe4c4", "O": "#b9ab8a",   # bone
    "m": "#2e2119", "M": "#1c130c",   # dark hollow underground
    "K": "#1c130c",                   # coal
    "q": "#e8b88e",                   # skin
    "v": "#2c4a2a",                   # yew
}
palette.check(PALETTE, "scenery PALETTE")


class Sprite:
    def __init__(self, w, h):
        self.w, self.h = w, h
        self.g = [["."] * w for _ in range(h)]

    def px(self, x, y, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            self.g[y][x] = c

    def rect(self, x0, y0, x1, y1, c):
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1):
                self.px(x, y, c)

    def gable(self, x0, x1, top, base, c, shade=None):
        """A pitched roof from top (apex row) to base, spanning x0..x1 at the base."""
        cx = (x0 + x1) / 2
        rows = base - top + 1
        for i, y in enumerate(range(top, base + 1)):
            half = (x1 - x0) / 2 * (i + 1) / rows
            for x in range(int(round(cx - half)), int(round(cx + half)) + 1):
                self.px(x, y, shade if shade and x > cx else c)

    def windows(self, xs, y0, y1, c="w"):
        for x in xs:
            self.rect(x, y0, x, y1, c)

    def outline(self):
        out = [row[:] for row in self.g]
        for y in range(self.h):
            for x in range(self.w):
                if self.g[y][x] != ".":
                    continue
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    xx, yy = x + dx, y + dy
                    if 0 <= xx < self.w and 0 <= yy < self.h and self.g[yy][xx] not in ".k":
                        out[y][x] = "k"
                        break
        self.g = out
        return self

    def data(self):
        px = "".join("".join(r) for r in self.g)
        bad = set(px) - set(PALETTE) - {"."}
        if bad:
            raise SystemExit("sprite uses keys not in PALETTE: %s" % "".join(sorted(bad)))
        return {"w": self.w, "h": self.h, "px": px}


def shrink(s, k):
    """The sprite at 1/k size for the zoomed-out views, made from the
    un-outlined art: each k x k block takes its most common colour if
    at least k of its pixels are filled. Blocks line up with the bottom
    row, so it still stands on the line; 1px of margin round the sides
    and top leaves room for the outline."""
    w, h = -(-s.w // k), -(-s.h // k)
    out = Sprite(w + 2, h + 1)
    oy = h * k - s.h
    for by in range(h):
        for bx in range(w):
            cnt = Counter()
            for yy in range(k):
                for xx in range(k):
                    x, y = bx * k + xx, by * k + yy - oy
                    if 0 <= x < s.w and 0 <= y < s.h and s.g[y][x] not in ".k":
                        cnt[s.g[y][x]] += 1
            if sum(cnt.values()) >= k:
                out.g[by + 1][bx + 1] = cnt.most_common(1)[0][0]
    return out


# Zoomed-out tiers: the art at 1/2 and 1/3 size (js/app.js picks one per zoom).
TIERS = [2, 3]


# ------------------------------------------------------------------ sprites
def hut():
    s = Sprite(18, 14)
    s.rect(3, 8, 14, 13, "b"); s.rect(3, 8, 3, 13, "B"); s.rect(14, 8, 14, 13, "B")
    s.rect(8, 10, 9, 13, "w")
    s.gable(1, 16, 2, 8, "t", "T")
    s.px(8, 1, "n"); s.px(8, 0, "C")              # smoke hole
    return s


def hall():
    s = Sprite(32, 15)
    s.rect(2, 8, 29, 14, "b")
    for x in range(4, 29, 3):
        s.rect(x, 8, x, 14, "B")
    s.rect(14, 10, 17, 14, "w")
    s.gable(0, 31, 1, 8, "t", "T")
    s.px(1, 0, "y"); s.px(30, 0, "y")             # carved gable ends
    return s


def ruin():
    s = Sprite(26, 18)
    for x in (2, 8, 14, 20):
        top = 4 if x in (2, 8) else (7 if x == 14 else 11)
        s.rect(x, top, x + 2, 16, "c"); s.rect(x + 2, top, x + 2, 16, "C")
        s.rect(x - 1, 16, x + 3, 17, "C")
    s.rect(1, 2, 12, 3, "c"); s.rect(1, 3, 12, 3, "C")   # surviving lintel
    s.rect(18, 15, 25, 17, "C"); s.px(24, 14, "c")       # rubble
    return s


def church():
    s = Sprite(26, 22)
    s.rect(2, 12, 17, 21, "c"); s.rect(2, 20, 17, 21, "C")
    s.gable(1, 18, 7, 12, "s", "S")
    s.rect(18, 4, 24, 21, "c"); s.rect(24, 4, 24, 21, "C")
    s.gable(18, 24, 0, 4, "s", "S")
    s.windows((6, 10, 14), 14, 16)
    s.rect(20, 8, 21, 10, "w")
    s.rect(20, 17, 22, 21, "w")
    return s


def round_tower():
    s = Sprite(10, 30)
    s.rect(2, 5, 7, 29, "c"); s.rect(6, 5, 7, 29, "C")
    s.gable(2, 7, 0, 5, "c", "C")
    for y in (8, 14, 20):
        s.px(4, y, "w"); s.px(4, y + 1, "w")
    s.rect(4, 24, 5, 26, "w")
    return s


def longship():
    s = Sprite(34, 20)
    s.rect(16, 1, 16, 15, "B")
    s.rect(9, 3, 24, 13, "e")
    for y in range(3, 14):
        if (y // 2) % 2 == 0:
            s.rect(9, y, 24, y, "f")
    s.rect(9, 3, 24, 3, "E")
    s.rect(3, 16, 30, 18, "b"); s.rect(5, 19, 28, 19, "B")
    s.px(2, 15, "b"); s.px(1, 14, "b"); s.px(1, 13, "y")      # prow
    s.px(31, 15, "b"); s.px(32, 14, "b")
    for x in range(6, 28, 4):
        s.px(x, 16, "y")                                       # shields
    return s


def motte():
    s = Sprite(44, 26)
    s.rect(0, 22, 43, 25, "g"); s.rect(0, 24, 43, 25, "G")
    for x in range(1, 26, 2):                                  # bailey palisade
        s.rect(x, 17, x, 22, "b"); s.px(x, 16, "B")
    s.rect(4, 19, 10, 22, "B"); s.gable(3, 11, 16, 19, "t", "T")  # hall in bailey
    for i, y in enumerate(range(14, 23)):                      # the mound
        s.rect(27 - i, y, 41 + min(i, 2), y, "g")
    s.rect(30, 6, 39, 13, "b"); s.rect(39, 6, 39, 13, "B")     # timber tower
    for x in range(30, 40, 2):
        s.px(x, 5, "b")
    s.rect(34, 10, 35, 13, "w")
    return s


def keep():
    s = Sprite(26, 30)
    s.rect(2, 6, 23, 29, "c"); s.rect(19, 6, 23, 29, "C")
    for x in (2, 23):
        s.rect(x - 1, 2, x + 1, 29, "c")
    s.rect(24, 2, 24, 29, "C")
    for x in range(2, 24, 3):
        s.rect(x, 4, x + 1, 5, "c")
    for x in (0, 3, 21, 24):
        s.px(x, 1, "c")
    s.windows((7, 12, 17), 10, 12)
    s.windows((7, 12, 17), 17, 19)
    s.rect(11, 24, 14, 29, "w")
    s.px(12, 0, "B"); s.rect(13, 0, 15, 1, "f")
    return s


def romanesque():
    s = Sprite(40, 30)
    s.rect(2, 16, 37, 29, "c"); s.rect(2, 27, 37, 29, "C")
    s.gable(1, 38, 11, 16, "r", "R")
    s.rect(15, 4, 24, 29, "c"); s.rect(22, 4, 24, 29, "C")    # crossing tower
    s.gable(14, 25, 0, 4, "r", "R")
    for x in (5, 9, 28, 32):
        s.rect(x, 19, x + 1, 22, "w"); s.px(x, 18, "w")
    s.rect(18, 8, 19, 11, "w")
    s.rect(18, 22, 21, 29, "w"); s.rect(19, 21, 20, 21, "w")
    return s


def gothic():
    s = Sprite(46, 46)
    s.rect(4, 28, 41, 45, "c"); s.rect(4, 43, 41, 45, "C")
    s.gable(3, 42, 22, 28, "s", "S")
    s.rect(30, 14, 39, 45, "c"); s.rect(37, 14, 39, 45, "C")  # west tower
    for i, y in enumerate(range(0, 14)):                      # spire
        half = i * 5 // 13
        s.rect(34 - half, y, 35 + half, y, "u" if i < 13 else "S")
    for x in (8, 14, 20, 26):                                 # tall pointed windows
        s.rect(x, 31, x + 1, 39, "w"); s.px(x, 30, "w")
    for x in (6, 12, 18, 24):                                 # flying buttresses
        s.px(x, 29, "C"); s.px(x - 1, 30, "C"); s.px(x - 2, 31, "C")
    s.rect(33, 18, 36, 22, "w"); s.px(34, 17, "w"); s.px(35, 17, "w")   # rose window
    s.rect(33, 38, 36, 45, "w"); s.px(34, 37, "w"); s.px(35, 37, "w")
    return s


def windmill():
    s = Sprite(24, 30)
    s.rect(9, 10, 15, 21, "b"); s.rect(14, 10, 15, 21, "B")
    s.gable(8, 16, 6, 10, "b", "B")
    s.rect(11, 22, 13, 29, "B"); s.rect(7, 28, 17, 29, "B")  # the post and trestle
    s.rect(11, 15, 12, 17, "w")
    for i in range(0, 9):                                     # four sails
        s.px(12 - i, 9 - i, "e"); s.px(12 + i, 9 - i, "e")
        s.px(12 - i, 9 + i, "e"); s.px(12 + i, 9 + i, "e")
        s.px(13 - i, 9 - i, "E"); s.px(11 + i, 9 - i, "E")
    s.px(12, 9, "B")
    return s


def concentric():
    s = Sprite(56, 32)
    s.rect(0, 22, 55, 31, "c"); s.rect(0, 29, 55, 31, "C")    # outer wall
    for x in range(0, 56, 3):
        s.rect(x, 20, x + 1, 21, "c")
    for x0 in (0, 48):                                         # outer towers
        s.rect(x0, 16, x0 + 7, 31, "c"); s.rect(x0 + 6, 16, x0 + 7, 31, "C")
        for x in range(x0, x0 + 8, 3):
            s.rect(x, 14, x + 1, 15, "c")
    s.rect(10, 8, 45, 21, "c"); s.rect(10, 19, 45, 21, "C")    # inner ward
    for x in range(10, 46, 3):
        s.rect(x, 6, x + 1, 7, "c")
    for x0 in (10, 38):                                        # inner towers
        s.rect(x0, 2, x0 + 7, 21, "c"); s.rect(x0 + 6, 2, x0 + 7, 21, "C")
        for x in range(x0, x0 + 8, 3):
            s.rect(x, 0, x + 1, 1, "c")
        s.rect(x0 + 3, 7, x0 + 3, 9, "w")
    s.rect(25, 24, 30, 31, "w"); s.rect(26, 23, 29, 23, "w")   # gatehouse
    s.rect(23, 18, 32, 23, "c"); s.rect(26, 26, 29, 31, "w")
    s.px(14, 0, "B"); s.rect(15, 0, 17, 0, "f")
    return s


def timber_house():
    s = Sprite(18, 22)
    s.rect(2, 8, 15, 21, "p")
    for x in (2, 6, 11, 15):
        s.rect(x, 8, x, 21, "B")
    s.rect(2, 14, 15, 14, "B"); s.rect(2, 8, 15, 8, "B")
    s.px(4, 10, "B"); s.px(5, 11, "B"); s.px(13, 10, "B"); s.px(12, 11, "B")
    s.rect(8, 10, 9, 12, "w"); s.rect(8, 17, 9, 21, "w")
    s.gable(0, 17, 0, 8, "r", "R")
    return s


def tudor_manor():
    s = Sprite(40, 24)
    s.rect(2, 10, 37, 23, "x"); s.rect(2, 22, 37, 23, "X")
    s.gable(1, 13, 3, 10, "x", "X"); s.gable(26, 38, 3, 10, "x", "X")
    s.rect(13, 6, 26, 10, "R")
    for x in (6, 31):                                         # chimneys
        s.rect(x, 0, x + 1, 4, "X")
    for x in (5, 10, 16, 23, 29, 34):
        s.rect(x, 13, x + 1, 15, "w"); s.rect(x, 18, x + 1, 20, "w")
    s.rect(18, 18, 21, 23, "w")
    return s


def star_fort():
    s = Sprite(54, 16)
    s.rect(0, 12, 53, 15, "g"); s.rect(0, 14, 53, 15, "G")    # glacis
    for i, y in enumerate(range(5, 12)):
        s.rect(4 - i // 2 + 6, y, 47 + i // 2 - 6, y, "c")
    for x0 in (2, 40):                                        # angled bastions
        for i, y in enumerate(range(4, 12)):
            s.rect(x0 + 4 - i, y, x0 + 8 + i, y, "c")
        s.rect(x0 + 4, 4, x0 + 8, 4, "C")
    s.rect(10, 5, 43, 5, "C")
    s.rect(24, 0, 25, 4, "B"); s.rect(26, 0, 29, 1, "f")
    for x in (15, 21, 31, 37):
        s.px(x, 7, "d")                                       # gun ports
    return s


def carrack():
    s = Sprite(36, 26)
    s.rect(17, 0, 17, 18, "B"); s.rect(8, 6, 8, 18, "B"); s.rect(27, 4, 27, 18, "B")
    s.rect(12, 3, 22, 13, "e"); s.rect(4, 8, 11, 15, "e"); s.rect(24, 6, 31, 15, "E")
    s.rect(16, 6, 18, 9, "f"); s.rect(17, 5, 17, 10, "f")      # a cross on the mainsail
    s.rect(1, 19, 34, 23, "b"); s.rect(3, 24, 32, 25, "B")
    s.rect(0, 16, 8, 18, "b"); s.rect(27, 15, 35, 18, "b")     # castles fore and aft
    for x in range(5, 32, 4):
        s.px(x, 21, "w")
    return s


def stone_house():
    """A plain stone town house with a slate roof."""
    s = Sprite(16, 20)
    s.rect(2, 8, 13, 19, "c"); s.rect(12, 8, 13, 19, "C")
    s.gable(1, 14, 1, 8, "s", "S")
    s.rect(5, 10, 6, 12, "w"); s.rect(9, 10, 10, 12, "w")
    s.rect(7, 15, 8, 19, "w")
    s.rect(11, 0, 12, 3, "C")                                  # chimney
    return s


def gabled_house():
    """A Flemish brick house with a stepped gable to the street."""
    s = Sprite(16, 28)
    s.rect(2, 9, 13, 27, "x"); s.rect(12, 9, 13, 27, "X")
    for i, y in enumerate(range(1, 9, 2)):                     # the steps
        s.rect(max(2, 6 - 2 * i), y, min(13, 9 + 2 * i), y + 1, "x")
    s.rect(7, 0, 8, 0, "x")
    for y in (11, 16, 21):
        s.rect(4, y, 5, y + 2, "w"); s.rect(10, y, 11, y + 2, "w")
    s.rect(7, 23, 8, 27, "w")
    s.rect(7, 5, 8, 6, "w")
    return s


def townhouse():
    """A tall Renaissance town house: three storeys, stone quoins, cornice."""
    s = Sprite(14, 28)
    s.rect(1, 6, 12, 27, "p"); s.rect(11, 6, 12, 27, "P")
    s.rect(1, 6, 1, 27, "c"); s.rect(12, 6, 12, 27, "C")
    s.rect(0, 5, 13, 5, "C")                                   # cornice
    s.gable(1, 12, 0, 4, "r", "R")
    for y in (8, 14, 20):
        for x in (3, 6, 9):
            s.rect(x, y, x + 1, y + 2, "w")
    s.rect(5, 24, 8, 27, "w"); s.rect(6, 23, 7, 23, "w")
    return s


def palazzo():
    """A Renaissance palace: rusticated arcade below, ordered windows above."""
    s = Sprite(46, 28)
    s.rect(1, 6, 44, 27, "p"); s.rect(42, 6, 44, 27, "P")
    s.rect(1, 19, 44, 27, "c"); s.rect(1, 26, 44, 27, "C")     # stone ground floor
    for x in range(4, 42, 6):                                  # arches
        s.rect(x, 21, x + 3, 27, "w"); s.rect(x + 1, 20, x + 2, 20, "w")
    for x in range(4, 42, 6):
        s.rect(x + 1, 9, x + 2, 12, "w"); s.rect(x + 1, 14, x + 2, 16, "w")
    s.rect(0, 4, 45, 5, "C"); s.rect(0, 18, 45, 18, "C")        # cornices
    s.rect(2, 2, 43, 3, "R")                                   # low roof
    return s


def baroque():
    """A baroque church: twin towers with small domes, a great dome behind."""
    s = Sprite(50, 46)
    s.rect(6, 26, 43, 45, "p"); s.rect(41, 26, 43, 45, "P")    # nave front
    s.gable(12, 37, 19, 26, "p", "P")                          # pediment
    s.rect(19, 4, 30, 18, "p")                                 # drum
    for i, y in enumerate(range(0, 9)):                         # dome
        half = [2, 4, 5, 6, 7, 7, 8, 8, 8][i]
        s.rect(25 - half, y + 3, 24 + half, y + 3, "u")
    s.rect(24, 0, 25, 2, "y")
    for x0 in (0, 38):                                         # towers
        s.rect(x0, 14, x0 + 11, 45, "p"); s.rect(x0 + 10, 14, x0 + 11, 45, "P")
        s.rect(x0 - 1 if x0 else 0, 13, x0 + 12, 13, "C")
        for i, y in enumerate(range(7, 13)):
            half = [2, 3, 4, 5, 5, 5][i]
            s.rect(x0 + 6 - half, y, x0 + 5 + half, y, "u")
        s.rect(x0 + 5, 4, x0 + 6, 6, "y")
        s.rect(x0 + 4, 18, x0 + 7, 23, "w"); s.rect(x0 + 4, 30, x0 + 7, 35, "w")
    s.rect(21, 35, 28, 45, "w"); s.rect(22, 34, 27, 34, "w")    # great door
    s.rect(23, 23, 26, 25, "w")
    s.rect(6, 26, 43, 26, "C")
    return s


def cog():
    """The round-hulled medieval merchant ship: one mast, one square sail."""
    s = Sprite(30, 24)
    s.rect(14, 0, 14, 17, "B")
    s.rect(7, 3, 21, 14, "e"); s.rect(19, 3, 21, 14, "E")
    s.rect(7, 3, 21, 3, "E")
    s.rect(13, 6, 15, 7, "f")
    s.rect(2, 17, 27, 21, "b"); s.rect(4, 22, 25, 23, "B")
    s.rect(1, 15, 6, 17, "b"); s.rect(23, 14, 28, 17, "b")   # little castles
    s.px(0, 16, "b"); s.px(29, 15, "b")
    return s


def rowboat():
    """A fishing boat: any age."""
    s = Sprite(16, 10)
    s.rect(7, 0, 7, 5, "B"); s.rect(8, 1, 11, 4, "e")
    s.rect(1, 6, 14, 7, "b"); s.rect(3, 8, 12, 9, "B")
    s.px(0, 5, "b"); s.px(15, 5, "b")
    return s


def dome():
    s = Sprite(40, 34)
    s.rect(3, 22, 36, 33, "p"); s.rect(3, 31, 36, 33, "P")
    s.gable(2, 37, 18, 22, "r", "R")
    s.rect(13, 13, 26, 21, "p")
    for i, y in enumerate(range(4, 13)):                      # the dome
        half = [3, 5, 6, 7, 7, 8, 8, 8, 8][i]
        s.rect(20 - half, y, 19 + half, y, "r")
        s.rect(19 + half - 1, y, 19 + half, y, "R")
    s.rect(18, 0, 21, 3, "p"); s.px(19, 0, "y"); s.px(20, 0, "y")   # lantern
    for x in (7, 11, 28, 32):
        s.rect(x, 25, x + 1, 28, "w"); s.px(x, 24, "w")
    s.rect(18, 26, 21, 33, "w")
    return s


# ------------------------------------------------------- audit additions
def chapel():
    """An early church: nave and lower chancel under thatch, a bellcote,
    no tower (Anglo-Saxon towers only come in the tenth century)."""
    s = Sprite(26, 18)
    s.rect(2, 9, 15, 17, "c"); s.rect(2, 16, 15, 17, "C")
    s.gable(1, 16, 3, 9, "t", "T")
    s.rect(16, 11, 23, 17, "c"); s.rect(22, 11, 23, 17, "C")   # chancel
    s.gable(15, 24, 7, 11, "t", "T")
    s.rect(2, 2, 3, 5, "c"); s.px(2, 1, "c"); s.px(3, 1, "c")   # bellcote
    s.px(2, 4, "y"); s.px(3, 4, "y")
    s.rect(5, 13, 7, 17, "w"); s.px(6, 12, "w")                 # round-headed door
    s.px(11, 12, "w"); s.px(11, 13, "w"); s.px(19, 13, "w"); s.px(19, 14, "w")
    return s


def abbey():
    """A monastery: the abbey church with a crossing tower, and the
    cloister range beside it with its arcade."""
    s = Sprite(60, 34)
    s.rect(24, 18, 58, 33, "c"); s.rect(24, 31, 58, 33, "C")    # church
    s.gable(23, 59, 13, 18, "s", "S")
    s.rect(36, 4, 45, 33, "c"); s.rect(43, 4, 45, 33, "C")      # crossing tower
    for x in range(36, 46, 3):
        s.rect(x, 2, x + 1, 3, "c")
    for x in (27, 31, 49, 53):
        s.rect(x, 21, x + 1, 26, "w"); s.px(x, 20, "w")
    s.rect(39, 8, 40, 11, "w")
    s.rect(1, 22, 23, 33, "p"); s.rect(1, 31, 23, 33, "P")      # cloister range
    s.gable(0, 24, 18, 22, "r", "R")
    for x in range(3, 22, 4):                                   # arcade
        s.rect(x, 28, x + 2, 33, "w"); s.px(x + 1, 27, "w")
    s.windows((4, 9, 14, 19), 24, 25)
    return s


def abbey_ruin():
    """After the Dissolution (1536-41): roofless walls, an empty west window."""
    s = Sprite(40, 32)
    s.rect(2, 6, 13, 31, "c"); s.rect(12, 6, 13, 31, "C")       # west gable
    s.gable(2, 13, 0, 6, "c", "C")
    s.rect(6, 9, 9, 22, "."); s.px(7, 8, "."); s.px(8, 8, ".")   # the window, open sky
    s.rect(14, 16, 37, 31, "c"); s.rect(14, 29, 37, 31, "C")   # nave wall
    for x in range(16, 36, 6):                                  # its arches
        s.rect(x, 21, x + 3, 28, "."); s.rect(x + 1, 20, x + 2, 20, ".")
    for x, top in ((14, 16), (20, 13), (26, 17), (32, 19), (36, 22)):   # broken top
        s.rect(x, top, x + 1, 16, "c")
    s.rect(30, 29, 39, 31, "C")
    for x, y in ((3, 12), (4, 13), (2, 18), (12, 24), (13, 25), (22, 18), (35, 24), (36, 23)):
        s.px(x, y, "g")                                         # ivy
    s.px(3, 14, "G"); s.px(13, 26, "G"); s.px(23, 19, "G")
    return s


def rowship():
    """An early Anglo-Saxon ship like Sutton Hoo's: rowed, no mast."""
    s = Sprite(36, 12)
    s.rect(3, 6, 32, 8, "b"); s.rect(6, 9, 29, 9, "B")
    s.px(2, 5, "b"); s.px(1, 4, "b"); s.px(1, 3, "b")
    s.px(33, 5, "b"); s.px(34, 4, "b"); s.px(34, 3, "b")
    for x in range(7, 30, 4):
        s.px(x, 4, "q"); s.px(x, 5, "B")                        # rowers
        s.px(x - 1, 9, "B"); s.px(x - 2, 10, "B"); s.px(x - 3, 11, "B")   # oars
    return s


def watermill():
    s = Sprite(32, 22)
    s.rect(2, 9, 18, 21, "p"); s.rect(17, 9, 18, 21, "P")
    for x in (2, 8, 13, 18):
        s.rect(x, 9, x, 21, "B")
    s.gable(0, 20, 2, 9, "t", "T")
    s.rect(8, 15, 10, 21, "w")
    cx, cy = 25, 15
    for y in range(8, 23):
        for x in range(18, 32):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if 5.5 <= d <= 6.6:
                s.px(x, y, "B")
    for i in range(-5, 6):
        s.px(cx + i, cy, "b"); s.px(cx, cy + i, "b")
    for a in ((-6, -2), (-6, 2), (6, -2), (6, 2), (-2, -6), (2, -6), (-2, 6), (2, 6)):
        s.px(cx + a[0], cy + a[1], "b")                         # paddles
    s.rect(19, 20, 31, 21, "a")                                 # the mill race
    return s


def barn():
    """A great barn (tithe barn): stone walls, a tall porch, thatch."""
    s = Sprite(40, 22)
    s.rect(2, 11, 37, 21, "c"); s.rect(2, 20, 37, 21, "C")
    s.gable(0, 39, 2, 11, "t", "T")
    s.rect(15, 7, 24, 21, "c"); s.gable(14, 25, 2, 7, "t", "T")   # porch
    s.rect(17, 11, 22, 21, "B"); s.rect(19, 11, 20, 21, "b")     # wagon doors
    for x in (6, 10, 29, 33):
        s.rect(x, 13, x, 16, "w")                               # slit vents
    return s


def churchyard():
    """Graves were mostly unmarked or had wooden crosses; a stone
    churchyard cross, a yew, a low wall."""
    s = Sprite(34, 22)
    for i in range(0, 9):                                       # the yew
        for x in range(20, 33):
            if ((x - 26) / 6.5) ** 2 + ((i - 6) / 6.5) ** 2 <= 1:
                s.px(x, i + 3, "v" if (x + i) % 4 else "G")
    s.rect(25, 13, 26, 18, "n")
    s.rect(9, 3, 10, 18, "c"); s.rect(7, 5, 12, 6, "c"); s.rect(8, 17, 11, 18, "C")   # stone cross
    for x, h in ((2, 13), (15, 14), (18, 15)):                  # wooden crosses
        s.rect(x + 1, h, x + 1, 18, "b"); s.rect(x, h + 1, x + 2, h + 1, "b")
    s.rect(0, 19, 33, 21, "c"); s.rect(0, 21, 33, 21, "C")       # wall
    for x in range(0, 34, 3):
        s.px(x, 19, "C")
    return s


# ------------------------------------------------------------- underground
def crypt():
    """A vaulted crypt under a church: round arches, a tomb, a candle."""
    s = Sprite(44, 22)
    s.rect(0, 0, 43, 21, "C")
    s.rect(2, 3, 41, 19, "m")
    for x0 in (2, 15, 28):                                      # three vaulted bays
        for i in range(4):
            s.rect(x0 + i, 3 + (3 - i), x0 + i, 3 + (3 - i), "C")
            s.rect(x0 + 13 - i, 3 + (3 - i), x0 + 13 - i, 3 + (3 - i), "C")
        s.rect(x0, 3, x0 + 2, 5, "C"); s.rect(x0 + 11, 3, x0 + 13, 5, "C")
    for x in (14, 27):                                          # piers
        s.rect(x, 5, x + 2, 19, "c"); s.rect(x - 1, 5, x + 3, 5, "c"); s.px(x + 2, 12, "C")
    s.rect(18, 14, 25, 18, "p"); s.rect(18, 18, 25, 18, "P")     # tomb chest
    s.rect(19, 13, 24, 13, "e"); s.px(19, 12, "E")              # effigy
    s.rect(32, 17, 33, 18, "e"); s.px(32, 16, "y"); s.px(32, 15, "y")   # candle
    for i in range(4):                                          # steps up to the church
        s.rect(2, 19 - i * 2, 9 - i * 2, 19 - i * 2, "c")
    s.rect(2, 20, 41, 21, "c")
    return s


def charnel():
    """A charnel crypt: bones cleared from the churchyard stacked inside."""
    s = Sprite(36, 20)
    s.rect(0, 0, 35, 19, "C")
    s.rect(2, 3, 33, 17, "m")
    for i in range(4):
        s.px(2 + i, 6 - i, "C"); s.px(33 - i, 6 - i, "C")
    s.rect(17, 3, 18, 17, "c")                                  # pier
    for x0 in (3, 20):
        for y in (8, 12, 16):                                   # long bones, then skulls
            s.rect(x0, y, x0 + 12, y, "O")
            for x in range(x0, x0 + 13, 3):
                s.rect(x, y - 2, x + 1, y - 1, "o"); s.px(x, y - 1, "M")
    s.rect(0, 18, 35, 19, "c")
    return s


def graves():
    """Christian burials under the churchyard: shrouded, laid east-west,
    later ones cutting earlier; a coffin."""
    s = Sprite(34, 20)
    for x, y in ((3, 3), (15, 2), (25, 4), (8, 10), (21, 9)):
        s.rect(x, y, x + 7, y + 1, "e"); s.rect(x, y + 1, x + 7, y + 1, "E")
        s.rect(x - 2, y, x - 1, y + 1, "o"); s.px(x - 2, y + 1, "O")   # head, to the west
    s.rect(4, 16, 11, 16, "o"); s.rect(3, 15, 4, 16, "o")       # an old skeleton
    s.px(6, 17, "O"); s.px(9, 17, "O")
    s.rect(18, 15, 28, 17, "b"); s.rect(18, 17, 28, 17, "B")    # coffin
    return s


def cellar():
    """A vaulted undercroft under a merchant's house, with barrels."""
    s = Sprite(24, 16)
    s.rect(0, 0, 23, 15, "C")
    s.rect(2, 4, 21, 13, "m")
    for i in range(3):
        s.rect(2 + i * 2, 4 - i, 21 - i * 2, 4 - i, "m")
    for x in (4, 10, 16):
        s.rect(x, 9, x + 4, 13, "b"); s.rect(x + 2, 9, x + 2, 13, "B")
        s.rect(x, 10, x + 4, 10, "B"); s.rect(x, 12, x + 4, 12, "B")
    s.rect(0, 14, 23, 15, "c")
    return s


def catacomb():
    """Roman catacombs, still visited by pilgrims until the relics moved
    into the city churches (eighth-ninth centuries): galleries cut in soft
    tufa, burial niches (loculi) in the walls, a painted chamber."""
    s = Sprite(52, 26)
    s.rect(0, 0, 51, 25, "C")
    s.rect(2, 3, 35, 22, "P")                                   # the lit gallery wall
    for y in (5, 10, 15):
        for x in range(3, 33, 8):
            sealed = (x + y) % 3
            s.rect(x, y, x + 5, y + 2, "p" if sealed else "M")
            if sealed:
                s.px(x + 2, y + 1, "r")                         # a painted mark
            else:
                s.rect(x + 1, y + 2, x + 4, y + 2, "o")
    s.rect(2, 20, 35, 22, "d")                                  # floor
    s.rect(37, 6, 49, 22, "m")                                  # a cubiculum
    s.rect(38, 4, 48, 5, "m"); s.rect(40, 3, 46, 3, "m")
    s.rect(39, 9, 47, 14, "p")                                  # its fresco
    s.px(43, 10, "q"); s.rect(42, 11, 44, 13, "a"); s.px(40, 12, "g"); s.px(46, 12, "g")
    s.rect(41, 18, 45, 22, "M")                                 # arcosolium tomb
    s.px(3, 19, "y"); s.px(3, 18, "e")                          # oil lamp
    return s


def pagan_grave():
    """A furnished burial before Christianity took hold: sword, shield
    boss, a pair of brooches."""
    s = Sprite(24, 8)
    s.rect(2, 3, 3, 4, "o")                                     # skull
    s.rect(4, 4, 17, 4, "o"); s.rect(6, 3, 6, 5, "o")
    s.rect(17, 3, 21, 3, "O"); s.rect(17, 5, 21, 5, "O")
    s.rect(5, 6, 16, 6, "s"); s.px(4, 6, "y")                   # sword
    s.rect(9, 1, 11, 2, "C"); s.px(10, 0, "C")                  # shield boss
    s.px(7, 3, "y"); s.px(9, 3, "y")                            # brooches
    return s


def hoard():
    """A buried hoard: a pot of silver and gold, never dug up again."""
    s = Sprite(12, 9)
    s.rect(2, 1, 7, 7, "x"); s.rect(6, 1, 7, 7, "X"); s.rect(3, 0, 6, 0, "x")
    s.rect(3, 1, 6, 2, "M")
    for x, y in ((8, 6), (9, 7), (10, 7), (8, 8), (11, 8), (4, 1), (5, 2)):
        s.px(x, y, "y")
    s.px(9, 8, "c"); s.px(10, 6, "c")
    return s


def plague_pit():
    """A Black Death trench (East Smithfield, London, 1348-50): the dead
    laid in rows, layer on layer."""
    s = Sprite(52, 20)
    for y in range(20):                                         # the cut, sloping sides
        e = (19 - y) // 6 if y > 1 else 0
        s.rect(y // 3, y, 51 - y // 3, y, "m")
    for layer, y in enumerate((3, 7, 11, 15)):
        x = 3 + (layer % 2) * 4 + layer
        k = 0
        while x + 7 < 51 - y // 3:
            n = 5 + (k + layer) % 3
            bones = (k * 7 + layer * 3) % 5 == 0
            s.rect(x + 2, y, x + 1 + n, y + 1, "o" if bones else "e")
            s.rect(x + 2, y + 1, x + 1 + n, y + 1, "O" if bones else "E")
            s.rect(x, y, x + 1, y + 1, "o")                     # head
            s.px(x, y + 1, "O")
            x += n + 4
            k += 1
    return s


def roman_floor():
    """Roman remains under everything later: a mosaic and a fallen column."""
    s = Sprite(40, 9)
    for x in range(0, 28):
        for y in range(5, 8):
            s.px(x, y, "e" if (x + y) % 2 else "E")
    for x in range(2, 26, 4):
        s.px(x, 6, "r"); s.px(x + 1, 6, "y"); s.px(x + 2, 6, "a")
    s.rect(0, 8, 27, 8, "d")
    s.rect(29, 3, 39, 7, "p"); s.rect(29, 7, 39, 7, "P")         # column drum
    for x in range(30, 39, 2):
        s.px(x, 4, "P")
    s.rect(29, 8, 39, 8, "d")
    return s


def well():
    s = Sprite(10, 44)
    s.rect(0, 0, 9, 43, "c")
    s.rect(2, 0, 7, 41, "m")
    for y in range(2, 40, 4):
        s.px(0, y, "C"); s.px(9, y + 2, "C")
    s.rect(2, 36, 7, 41, "a")
    s.rect(5, 0, 5, 28, "E")                                    # rope
    s.rect(4, 29, 6, 31, "b")                                   # bucket
    s.rect(0, 42, 9, 43, "C")
    return s


def bell_pit():
    """A coal bell pit: a narrow shaft opening out at the seam, a ladder
    and a miner at the face."""
    s = Sprite(30, 34)
    for y in range(0, 26):
        half = 3 if y < 16 else 3 + (y - 15) * 1.2
        s.rect(int(15 - half), y, int(14 + half), y, "m")
    s.rect(2, 26, 27, 30, "K")                                  # the seam
    s.rect(4, 26, 25, 28, "m")
    for y in range(1, 27, 3):                                   # ladder
        s.rect(13, y, 16, y, "b")
    s.rect(13, 0, 13, 26, "B"); s.rect(16, 0, 16, 26, "B")
    s.rect(20, 23, 21, 24, "q"); s.rect(20, 25, 21, 28, "b")     # miner
    s.px(22, 24, "s"); s.px(23, 23, "s")
    s.rect(7, 27, 10, 28, "K")                                  # coal hewn
    return s


def viking_grave():
    """A Norse warrior's grave in the Danelaw (Repton, 873-4): axe, sword,
    a Thor's hammer pendant."""
    s = Sprite(24, 9)
    s.rect(2, 3, 3, 4, "o")
    s.rect(4, 4, 17, 4, "o"); s.rect(6, 3, 6, 5, "o")
    s.rect(17, 3, 21, 3, "O"); s.rect(17, 5, 21, 5, "O")
    s.rect(4, 7, 16, 7, "s"); s.rect(3, 6, 3, 8, "y")            # sword and guard
    s.rect(9, 0, 15, 0, "b"); s.rect(15, 0, 17, 2, "s")          # axe
    s.px(8, 3, "c"); s.px(8, 2, "c"); s.px(7, 2, "c"); s.px(9, 2, "c")   # hammer pendant
    return s


def siege_mine():
    """A siege mine dug under a castle wall, propped with timber, then fired
    to bring the wall down (Rochester, 1215)."""
    s = Sprite(48, 14)
    s.rect(0, 2, 47, 13, "m")
    for x in range(2, 44, 8):                                   # props
        s.rect(x, 2, x, 12, "b"); s.rect(x - 1, 2, x + 2, 2, "B")
    s.rect(0, 13, 47, 13, "d")
    for x, y, c in ((40, 9, "f"), (41, 8, "y"), (42, 10, "f"), (43, 7, "y"), (44, 9, "f"),
                    (41, 11, "f"), (43, 11, "y"), (39, 11, "y")):
        s.px(x, y, c)                                           # the fire at the face
    s.rect(9, 10, 11, 12, "q")                                  # a sapper crouching
    s.rect(9, 9, 10, 9, "q"); s.px(12, 11, "s")
    return s


def warren():
    """A rabbit warren: rabbits came to Britain with the Normans and were
    farmed in warrens."""
    s = Sprite(36, 22)
    for x, y in ((6, 0), (7, 1), (8, 2), (9, 3), (10, 4), (11, 5), (12, 6), (13, 7)):
        s.rect(x, y, x + 2, y + 1, "m")
    s.rect(13, 8, 30, 10, "m"); s.rect(26, 0, 27, 8, "m")
    s.rect(15, 11, 15, 16, "m"); s.rect(14, 16, 22, 19, "m")
    s.rect(28, 10, 33, 14, "m")
    s.rect(17, 17, 19, 18, "O"); s.px(20, 16, "O"); s.px(20, 15, "O"); s.px(16, 18, "e")   # a rabbit
    s.rect(30, 12, 31, 13, "O"); s.px(32, 11, "O"); s.px(32, 10, "O")
    return s


def sett():
    """A badger sett: tunnels and a chamber of bedding."""
    s = Sprite(32, 18)
    for i in range(8):
        s.rect(1 + i * 2, i, 4 + i * 2, i + 1, "m")
    s.rect(16, 7, 27, 9, "m"); s.rect(10, 10, 27, 15, "m")
    s.rect(11, 14, 18, 15, "h")                                 # bedding
    s.rect(20, 12, 25, 14, "d"); s.rect(25, 12, 26, 13, "o"); s.px(26, 12, "M")   # badger
    s.px(22, 12, "o"); s.px(23, 12, "o")
    return s


def oak():
    s = Sprite(16, 18)
    for y in range(0, 12):
        for x in range(0, 16):
            if (x - 7.5) ** 2 / 64 + (y - 6) ** 2 / 36 <= 1:
                s.px(x, y, "G" if (x > 9 or y > 8) else ("l" if (x + y) % 5 == 0 else "g"))
    s.rect(7, 11, 8, 17, "n")
    return s


def pine():
    s = Sprite(12, 20)
    s.gable(0, 11, 0, 16, "G", None)
    for y in range(2, 16, 4):
        s.rect(6 - (y // 3), y, 5 + (y // 3), y, "g")
    s.rect(5, 16, 6, 19, "n")
    return s


def haystack():
    s = Sprite(12, 10)
    s.gable(0, 11, 0, 9, "h", "H")
    s.rect(1, 6, 10, 6, "H")
    return s


def sheep():
    s = Sprite(9, 6)
    s.rect(1, 0, 6, 3, "e"); s.rect(6, 1, 6, 3, "E")
    s.rect(7, 0, 8, 1, "d")
    s.px(2, 4, "d"); s.px(2, 5, "d"); s.px(5, 4, "d"); s.px(5, 5, "d")
    return s


def cloud(w, h, blobs):
    """A flat-bottomed pixel cloud from overlapping ellipses (cx, cy, rx, ry)."""
    def make():
        s = Sprite(w, h)
        for y in range(h):
            for x in range(w):
                if any(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 for cx, cy, rx, ry in blobs):
                    s.px(x, y, "e" if y < h - 3 else "E")
        return s
    return make


# Sky sprites: drawn by the sky layer, never placed on the line.
SKY = {
    "cloud1": cloud(30, 11, [(9, 6, 7, 5), (17, 5, 8, 5), (24, 7, 5, 4)]),
    "cloud2": cloud(20, 8, [(6, 5, 5, 3), (12, 3.5, 6, 4), (16, 5, 3.5, 3)]),
    "cloud3": cloud(40, 12, [(8, 8, 7, 4), (17, 5, 8, 6), (27, 6, 8, 5), (34, 8, 5, 3)]),
}


# name: (draw, first year, last year, weight, role)
#
# Roles decide where a kind goes (js/app.js builds the land from them):
#   landmark  the heart of a town: church, cathedral, castle, manor
#   house     packed round a town's landmark
#   ship      sailing on a sea (a stretch of water let into the land)
#   farm      dotted thinly through the country between towns
# Weight is how often a kind is picked among those of its role and years.
SPRITES = {
    "ruin": (ruin, 500, 760, 3, "landmark"),
    "hall": (hall, 500, 1080, 3, "landmark"),
    "chapel": (chapel, 600, 1000, 4, "landmark"),
    "church": (church, 900, 1150, 4, "landmark"),
    "abbey": (abbey, 670, 1539, 3, "landmark"),
    "abbey_ruin": (abbey_ruin, 1536, 1650, 3, "landmark"),
    "round_tower": (round_tower, 950, 1200, 2, "landmark"),
    "motte": (motte, 1050, 1180, 4, "landmark"),
    "romanesque": (romanesque, 1020, 1200, 3, "landmark"),
    "keep": (keep, 1080, 1350, 4, "landmark"),
    "gothic": (gothic, 1150, 1650, 4, "landmark"),
    "concentric": (concentric, 1270, 1500, 3, "landmark"),
    "dome": (dome, 1440, 1650, 2, "landmark"),
    "tudor_manor": (tudor_manor, 1485, 1650, 3, "landmark"),
    "palazzo": (palazzo, 1440, 1650, 3, "landmark"),
    "baroque": (baroque, 1580, 1650, 4, "landmark"),
    "star_fort": (star_fort, 1530, 1650, 3, "landmark"),
    "hut": (hut, 500, 1250, 5, "house"),
    "stone_house": (stone_house, 1100, 1650, 3, "house"),
    "timber_house": (timber_house, 1250, 1650, 5, "house"),
    "gabled_house": (gabled_house, 1350, 1650, 4, "house"),
    "townhouse": (townhouse, 1480, 1650, 5, "house"),
    "rowship": (rowship, 500, 800, 3, "ship"),
    "longship": (longship, 790, 1070, 3, "ship"),
    "cog": (cog, 1180, 1460, 3, "ship"),
    "carrack": (carrack, 1420, 1650, 3, "ship"),
    "rowboat": (rowboat, 450, 1650, 2, "ship"),
    "windmill": (windmill, 1185, 1650, 2, "farm"),
    "oak": (oak, 450, 1650, 5, "farm"),
    "pine": (pine, 450, 1650, 3, "farm"),
    "haystack": (haystack, 450, 1650, 3, "farm"),
    "sheep": (sheep, 450, 1650, 3, "farm"),
    "watermill": (watermill, 900, 1650, 1, "farm"),
    "barn": (barn, 1200, 1650, 1, "farm"),
    "churchyard": (churchyard, 700, 1650, 1, "yard"),
    # Underground: drawn in the earth below the fields.
    "crypt": (crypt, 650, 1650, 4, "crypt"),
    "charnel": (charnel, 1200, 1600, 2, "crypt"),
    "graves": (graves, 700, 1650, 1, "grave"),
    "cellar": (cellar, 1150, 1650, 1, "cellar"),
    "catacomb": (catacomb, 500, 850, 4, "deep"),
    "pagan_grave": (pagan_grave, 500, 720, 4, "deep"),
    "hoard": (hoard, 600, 1100, 2, "deep"),
    "viking_grave": (viking_grave, 850, 1000, 4, "deep"),
    "siege_mine": (siege_mine, 1100, 1500, 3, "deep"),
    "warren": (warren, 1150, 1650, 2, "deep", {"top": True, "soft": True}),
    "sett": (sett, 500, 1650, 1, "deep", {"top": True, "soft": True}),
    "plague_pit": (plague_pit, 1348, 1400, 14, "deep", {"boost": 15}),
    "roman_floor": (roman_floor, 500, 1650, 1, "deep"),
    "well": (well, 500, 1650, 1, "deep", {"top": True}),
    "bell_pit": (bell_pit, 1250, 1650, 2, "deep", {"top": True}),
}

# Which surface kinds carry what underground (js/app.js reads this):
# churches get a churchyard beside them (graves beneath) and a crypt
# below; stone and brick houses sometimes a cellar.
HOSTS = {
    "yard": ["chapel", "church", "romanesque", "gothic", "abbey"],
    "crypt": ["church", "romanesque", "gothic", "abbey", "baroque", "dome"],
    "cellar": ["stone_house", "gabled_house", "townhouse", "timber_house", "tudor_manor", "palazzo"],
}


def main():
    sprites = {}
    for name, (draw, first, last, weight, role, *extra) in SPRITES.items():
        art, soft = draw(), extra and extra[0].get("soft")     # soft: burrows, no ink outline
        minis = [shrink(art, k) for k in TIERS]
        if not soft:
            art.outline()
            for m in minis:
                m.outline()
        d = art.data()
        d["tiers"] = [m.data() for m in minis]
        d.update({"from": first, "to": last, "weight": weight, "role": role})
        if extra:
            d.update(extra[0])             # soft is kept for the dev-art page
        sprites[name] = d
    sky = {}
    for name, draw in SKY.items():
        sky[name] = draw().data()       # no outline: soft against the sky
    data = {"palette": PALETTE, "colours": palette.PALETTE, "sprites": sprites, "sky": sky, "hosts": HOSTS}
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("/* Generated by tools/scenery.py - do not edit by hand. Pixel-art scenery\n"
                " * for the timeline: palette, sprites (row-major palette keys, '.' clear)\n"
                " * and the years each belongs to. Placed and drawn by js/app.js. */\n")
        f.write("window.SCENERY = %s;\n" % json.dumps(data, separators=(",", ":")))
    print("%d sprites -> %s" % (len(sprites), os.path.relpath(OUT, ROOT)))


if __name__ == "__main__":
    main()
