/* English UI text - the only file in the project with user-facing wording.
 *
 * Shipped as JS rather than .json so index.html works when it is opened
 * straight off the disk (no browser will fetch a file:// URL). Everything
 * after the assignment is plain JSON. To add a language, copy this file and
 * swap the script tag.
 *
 * {token} is filled in at run time. Event names and facts are not here:
 * they come from data/events.js, built by build/build_events.py.
 */
window.STRINGS = {
  "lang": "en",
  "title": "Timeline Guesser",

  "fmt": {
    "join": " · ",
    "points": "{text} · +{points}",
    "count": "{name} ({n})",
    "zoom": "{n}×"
  },

  "splash": {
    "pick": "Timeline Guesser",
    "count": "({n} events)",
    "explore": "Explore"
  },

  "pe": {
    "edited": "Edited",
    "tools": "Drawing tools",
    "key": {
      "pencil": "Pencil (P)",
      "line": "Line (L)",
      "rect": "Rectangle (R) - Shift for a square",
      "rectfill": "Filled rectangle (Shift+R) - Shift for a square",
      "circle": "Circle (C) - Shift for a round one",
      "circlefill": "Filled circle (Shift+C) - Shift for a round one",
      "fill": "Fill (F)",
      "undo": "Undo (Ctrl+Z)",
      "redo": "Redo (Ctrl+Shift+Z)",
      "grid": "Grid lines (G)",
      "zoomIn": "Zoom in (+, or Ctrl+scroll)",
      "zoomOut": "Zoom out (-, or Ctrl+scroll)",
      "back": "All sprites (Esc)",
      "revert": "Back to the original",
      "download": "Download PNG",
      "play": "See it in the game",
      "save": "Use in the game",
      "saved": "In use in the game"
    },
    "w": "W",
    "h": "H",
    "palette": "Colours",
    "clear": "Clear (eraser)",
    "hint": "Right-click a pixel to pick up its colour. Ctrl+scroll or +/- to zoom.",
    "preview": "Preview",
    "tiers": "Zoomed out (made automatically)",
    "discard": "Drop your unsaved changes to {name}?"
  },

  "dev": {
    "link": "Help replace timeline guesser's dev art!",
    "title": "Help replace dev art",
    "line": "Click on any sprite to edit. Test in-game and ensure it looks right. Download the png and send to Matthew for permanent feature/credit in game.",
    "close": "Close",
    "groups": {
      "logo": "Title",
      "icons": "Icons",
      "scenery": "Scenery",
      "sky": "Sky"
    },
    "size": "{w}×{h}",
    "years": "{from}–{to}",
    "shared": "Same art as {names}",
    "noOutline": "no outline",
    "logo": "Header 2×, menu 3×. Ink outline and shadow drawn by code. Width may change.",
    "actual": "Over the results timeline, 3× (phone 2×). Ink outline and shadow drawn by code. Width may change.",
    "final": "Final score sheet title, 2×. Ink outline and shadow drawn by code. Width may change.",
    "sky": "Drifts in the sky; no outline.",
    "edited": "edited here",
    "edit": "Edit {name}",
    "family": "{family} tile",
    "families": {
      "people": "Blue", "conflict": "Red", "church": "Purple", "culture": "Green",
      "works": "Brown", "nature": "Rust", "other": "Grey", "ui": "Wood"
    },
    "ui": {
      "easy": "Easy level button",
      "explore": "Explore button",
      "zoomin": "Zoom-in button, shown 2×",
      "zoomout": "Zoom-out button, shown 2×",
      "pencil": "Pixel editor: pencil",
      "line": "Pixel editor: line",
      "rect": "Pixel editor: rectangle",
      "rectfill": "Pixel editor: filled rectangle",
      "circle": "Pixel editor: circle",
      "circlefill": "Pixel editor: filled circle",
      "bucket": "Pixel editor: fill",
      "grid": "Pixel editor: grid lines",
      "undo": "Pixel editor: undo",
      "redo": "Pixel editor: redo",
      "back": "Pixel editor: back to the list",
      "download": "Pixel editor: download",
      "look": "Pixel editor: see it in the game",
      "use": "Pixel editor: use in the game",
      "revert": "Pixel editor: back to the original",
      "reset": "Reset button (header) and play again (results)",
      "timeline": "Results: look at the timeline",
      "devart": "This page's link on the splash"
    },
    "roles": {
      "landmark": "Town centre",
      "house": "Round a landmark",
      "ship": "At sea; bottom 4 rows sink in water",
      "farm": "Countryside",
      "yard": "Beside its church",
      "crypt": "Under a church; top row at ground",
      "grave": "Under a churchyard",
      "cellar": "Under a house; top row at ground",
      "deep": "Buried find; top row at ground"
    }
  },

  "level": {
    "easy": "Easy",
    "medium": "Medium",
    "hard": "Hard"
  },

  "mode": {
    "explore": "Explore"
  },

  "header": {
    "reset": "Reset"
  },

  "year": {
    "ad": "{y}",
    "bc": "{y} BC",
    "circa": "c. {y}",
    "range": "{from}–{to}"
  },

  "kind": {
    "birth": "Birth",
    "death": "Death",
    "battle": "Battle",
    "siege": "Siege",
    "war": "War",
    "revolt": "Revolt",
    "reign": "Reign",
    "accession": "Accession",
    "coronation": "Coronation",
    "founding": "Founding",
    "treaty": "Treaty",
    "law": "Law",
    "religion": "Religion",
    "council": "Council",
    "disaster": "Disaster",
    "culture": "Culture",
    "building": "Building",
    "invention": "Invention",
    "exploration": "Exploration",
    "artwork": "Artwork",
    "music": "Music",
    "treatise": "Treatise",
    "period": "Era",
    "other": "Event"
  },

  "line": {
    "actual": "Actual order",
    "label": "Timeline. Click to place the selected event; drag to pan, scroll or pinch to zoom.",
    "zoomIn": "Zoom in",
    "zoomOut": "Zoom out",
    "span": "{from} – {to}"
  },

  "panel": {
    "events": "Events",
    "placed": "{n} of {total} placed",
    "note": "Pick an event, then click the timeline. Drag a flag to move it; arrow keys nudge the selected one (Shift for 10 years), or pan the timeline once locked in. Delete sends it back.",
    "byYear": "In order",
    "kindRegion": "{kind} · {region}"
  },

  "explore": {
    "head": "{kind} · {region} · {when}",
    "read": "Read more"
  },

  "round": {
    "placing": "Click the timeline where {name} belongs.",
    "left": "{n} left to place.",
    "ready": "All placed. Move any you like, or lock them in.",
    "lock": "Lock in",
    "result": "{right} of {pairs} pairs in order · +{points}",
    "results": "See results"
  },

  "results": {
    "title": "Final score",
    "outOf": "out of {max}",
    "guess": "You: {guess}",
    "off": "{years} years off",
    "offOne": "1 year off",
    "exact": "Exact",
    "order": "{pct}% in order",
    "points": "{points}",
    "look": "Look at the timeline",
    "again": "Play again"
  }
};
