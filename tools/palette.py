# -*- coding: utf-8 -*-
"""The game's one art palette: 32 colours, shared by every sprite, icon,
tile and canvas fill (tools/icons.py, tools/scenery.py, the scenery code in
js/app.js). 32 is the usual size for a pixel-art palette.

Ramps, dark to light. New art maps its colours onto these; `check()` fails
the build on anything else. Dark mode multiplies the scene by one tint, so
the dusk scene is this palette swapped, not new colours.
"""

PALETTE = [
    "#1c130c",                                          # ink: outlines, windows
    "#2e2119", "#4a331f", "#6a4321", "#8a5a32",         # earth / wood
    "#94661c", "#d9a531", "#f4d77a",                    # gold / thatch
    "#6e2c24", "#a9503c", "#b8352c", "#e2762a",         # brick / red / flame
    "#e8b88e",                                          # skin
    "#b9ab8a", "#d6c38a", "#efe4c4",                    # parchment / sand / bone
    "#5e584e", "#857e71", "#b8b1a3",                    # stone
    "#4a5664", "#7d8a96",                               # slate / steel
    "#294d86", "#4a7cc4", "#6fa3d6", "#a9cbe8", "#d6e4ea",  # blue: sea to sky
    "#2c4a2a", "#3a6029", "#5c9a3e", "#8fb86a",         # green
    "#43305a", "#8b5bb5",                               # purple
]
assert len(PALETTE) == len(set(PALETTE)) == 32

SET = set(PALETTE)


def check(colours, where):
    """Fail if any of `colours` (a dict's values or any iterable) is off-palette."""
    vals = colours.values() if hasattr(colours, "values") else colours
    flat = []
    for v in vals:
        flat.extend(v if isinstance(v, (tuple, list)) else [v])
    bad = sorted({c for c in flat if c.lower() not in SET})
    assert not bad, "%s: colours not in tools/palette.py: %s" % (where, ", ".join(bad))


CODES = "0123456789abcdefghijklmnopqrstuv"   # one char per palette index; "." = clear


def code(colour):
    """A colour's one-char code for js/ grids, or "." for None (clear)."""
    return "." if colour is None else CODES[PALETTE.index(colour.lower())]
