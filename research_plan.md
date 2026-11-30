# Research brief: Medieval and Renaissance Europe, 500–1600

Target: **2,280 events**, checked and sourced, in `build/events/`. One
session (or agent) owns one century file at a time, so work runs in
parallel without conflicts. `build/events/0500.json` has two finished
examples: copy their shape.

## Quotas

Per century (`build/select.py`), each split 45% people / 25% conflict / 30%
other:

| century | 500 | 600 | 700 | 800 | 900 | 1000 | 1100 | 1200 | 1300 | 1400* | 1500* |
|---|---|---|---|---|---|---|---|---|---|---|---|
| events | 120 | 120 | 130 | 170 | 180 | 220 | 240 | 260 | 280 | 280 | 280 |

\* `1400.json` also takes the year 1500; `1500.json` takes 1501–1600.
The 1500s were added on 2026-11-28 (era now 500–1600, 2,280 events).

- **people**: births, deaths, accessions (a throne or the papacy)
- **conflict**: battles, sieges, wars, revolts
- **other**: treaties, laws, councils, foundings, works, buildings,
  disasters, inventions, exploration...

Focus on the UK and western Europe; the rest of Europe fills in.
`score` already ranks these first.

## Budget and pacing (learned from the 1000s trial)

- **One Claude session gets about 200 web searches in total**, shared by
  every agent in it. With one search per event, plan **at most ~180 events
  per session** and keep a few searches in reserve. Never search twice for
  one event; if the first search finds nothing usable, skip it.
- A session can split its century across parallel agents, one file each:
  `<century>-people-a.json`, `-people-b`, `-conflict`, `-other`. Check one
  with `python3 build/build_events.py --only <name>`. The full build runs
  once, at the end.
- Fetch articles one at a time (`tools/article.py` retries on HTTP 429 by
  itself); a parallel loop just gets throttled.
- The trial took ~15 minutes per agent for ~50 events.

## Your inputs

- `build/worklist/<century>.csv`: candidates by family, best first, with
  twice the quota as backups. Every column is a **draft**: names are
  Wikidata labels ("Archbishop of Canterbury" is really "Augustine becomes
  the first Archbishop of Canterbury"), places can be wrong ("Benedictines"
  sits in the United States), and accessions have no place.
- `python3 tools/article.py "<enwiki title>"` prints the article's lead,
  its QID and the pinned revision URL; add `--full` for the whole text,
  `--refs` for its cited links, `--grep word word...` for just the
  paragraphs that mention any of the words (cheaper than `--full`).
- WebSearch, **one search per event** (standard mode), for an independent
  source: Britannica, English Heritage, World History Encyclopedia, a
  university, museum or primary source page. Cite it only if the result
  shows the year.

## Per event

1. Take the next candidate in the family. **Skip** it if it has no single
   clear year, isn't really an event (a region, a style, an office), has a
   construction or inception date that means nothing to a player, or
   duplicates one already written. Add skips to
   `build/worklist/<century>-skipped.csv` (`cid,reason`).
2. Read the article. Write the entry (`SCHEMA` in `build/build_events.py`):
   - `name`: the common English name, no year, no ordinals that give it away
     ("Battle of Hastings", "Death of Bede", "Henry II becomes King of
     England"). For accessions, use the coronation or accession wording the
     sources use.
   - `year`/`date`: from the article; `date` only as precise as the source
     gives it. Hedged years get `circa: true` and `slack` (1–5; up to 25
     for works dated only "c. 1200", e.g. Beowulf, the Nibelungenlied).
   - `end`: wars, sieges and reigns, and spans.
   - `span: true` (with `end`): a process or era that no one year stands
     for (the Avignon papacy, the Black Death's sweep, the writing of the
     Summa). Any guess from `year` to `end` scores full year marks, and
     order is judged against wherever in the span the guess sits. At most
     100 years (`MAX_SPAN`); anchor anything longer (the Reconquista, the
     Viking Age) on a datable milestone instead. Ordinary wars and reigns
     keep `end` without `span`: they score on their start.
   - `region`: short, what a player recognises (England, France, Castile,
     the Holy Roman Empire). `realm`: the historical state (Kingdom of
     England, Duchy of Normandy, Ostrogothic Kingdom). `country`: modern.
   - `place`: name, QID, lat/lon. Check the candidate's against the
     article; for accessions use the coronation place, or the capital if
     there was none. An unrecorded birthplace is **not** a reason to skip:
     use the family seat or the realm's capital, and say so in `note`.
   - `people`: QIDs of the main people. The candidate's `people` column
     mixes in states and armies (Q179876 Kingdom of England, Q12544
     Byzantine Empire): keep only humans.
   - `themes`: one to three of monarchy, war, church, learning, art,
     architecture, law, trade, exploration, science, disaster, society.
   - `facts`: **at least three**, from the article text, each something a
     player would enjoy learning. Order them from subtle to helpful. No
     digits, no century words ("eleventh-century"), no other years, and not
     the event's own name. Naming the people involved is fine.
   - `sources`: the pinned Wikipedia revision first, then the independent
     source. Titles like `Wikipedia: X (revision N)` / `Britannica: X`.
   - `names`: the candidate's `name_fr`/`name_de` (Wikidata labels), as is.
   - `note`: where sources disagree, and what you chose.
3. When the family is out of good candidates, **add events by hand**: well
   known events Wikidata does not class as events (Magna Carta, the Domesday
   survey, the Black Death reaching England, the Book of Kells). Find the
   article, take its QID from `tools/article.py`, and use `check:
   {"prop": "P..."}` or `check: {"skip": "why"}` when Wikidata cannot date
   it.
4. Every 20 or so events, run `make data` and clear every error and flag
   for your file in `build/events_review.csv`. A Wikidata disagreement
   means look again, not pick a side: fix the year, or explain it in
   `note`.

## Done means

- The file holds its quota, and `make verify` passes for it.
- Each family is within a few events of its share.
- No two events in the file are the same thing under different names.

## Running a century

Split the century's worklist across four agents, one file each, launched
in parallel (people is about 45%, so it gets two):

| part | worklist rows | file |
|---|---|---|
| people-a | `family=people`, odd `rank` | `<c>-people-a.json` |
| people-b | `family=people`, even `rank` | `<c>-people-b.json` |
| conflict | `family=conflict` | `<c>-conflict.json` |
| other | `family=other`, then hand-added events | `<c>-other.json` |

Each part's target is its `quota` column (split people in half). Agent
prompt template, filled in per part:

> You are researching events for TimelineGuesser. Repo:
> ~/Projects/TimelineGuesser. Read `research_plan.md` and `CLAUDE.md`
> first, and copy the shape of the entries in `build/events/0500.json`.
> Your slice: century `<c>`, `<part rows as in the table>` of
> `build/worklist/<c>.csv`. Other agents are doing the other slices in
> parallel, so stay strictly inside yours (other: no births, deaths,
> accessions, battles, sieges, wars or revolts; nor those under another
> name). Target: `<n>` events in `build/events/<c>-<part>.json`. Write only
> that file and `build/worklist/<c>-<part>-skipped.csv` (`cid,reason`).
> Follow the per-event steps in the brief: one WebSearch per event, at
> most. Every ~10 events run `python3 build/build_events.py --only
> <c>-<part>` and clear every error and flag. Finish with `--strict`
> exiting 0. Report in under 200 words: written/skipped counts and
> reasons, worklist data problems, and what slowed you down.

**The search cap decides the session size.** A century over ~180 events
takes two sessions: the first runs people-a, people-b and conflict, the
second runs other (plus any leftovers). After every session, run
`make data` once and check the totals.

## Status

| century | events | state |
|---|---|---|
| 500 | 124 / 120 | done (pilot 2, people-a 27, people-b 27, conflict 29, other-a 20, other-b 19) |
| 1000 | 218 / 220 | done; Consuegra and Kerlés skipped (no source outside Wikipedia) |
| 1100 | 239 / 240 | done (people-a 54, people-b 54, conflict 60, other-a 35, other-b 36) |
| 1200 | 257 / 260 | done (people-a 59, people-b 58, conflict 57, conflict-b 8, other-a 39, other-b 36) |
| 1300 | 280 / 280 | done (people-a 50, people-b 47, people-c 29, conflict 70, other-a 42, other-b 42) |
| 1400 | 280 / 280 | done (people-a 63, people-b 63, conflict 50, conflict-b 20, other-a 42, other-b 42; 3 of them dated 1500) |
| 900 | 180 / 180 | done (people-a 41, people-b 40, conflict 45, other-a 27, other-b 27) |
| 800 | 170 / 170 | done (people-a 39, people-b 38, conflict 42, other-a 25, other-b 26) |
| 700 | 130 / 130 | done (people-a 29, people-b 29, conflict 32, other-a 20, other-b 20) |
| 600 | 120 / 120 | done (people-a 27, people-b 27, conflict 30, other-a 18, other-b 18) |
| 1500 | 280 / 280 | done (people-a 63, people-b 63, conflict-a 33, conflict-b 34, conflict-c 4, other-a 42, other-b 41) |

Totals after 600 session 2 / 500 session 1 (`make verify`): 2278 events, 0 flagged. All centuries 500–1600 are done.

**500 session 1 notes:**
- Six agents (600 other-b 18, 500 people-a 29, people-b 26, conflict 16, other-a 20, other-b 19 = ~128 searches).
- Toledo councils written without ordinals (633, 681, 694). Badon c. 500 slack 5, Camlann c. 537 slack 5, both with notes.
- Spare rows if wanted: people-a odd 65+ (Procopius), people-b even 62+ (Sigebert I c. 575), conflict 18 Satala, 27 Verona, 28 Panormus, 30 Treviso, 34 Amida, 35 Thannuris, 41+; Lombard invasion 568 unwritten.
- Worklist problems: John I died 18 May; Silverius 2 Dec (Palmarola); Pelagius II 7 Feb; Charibert died Paris; Chlothar I died Compiègne; Scholastica 543 (`check: skip`); John II elected 2 Jan; Muhammad birth Wikidata 571 (c. 570 slack 2); Andelot is Andelot-Blancheville; Epaone near Anneyron; Volturnus article item undated; Vézeronce 21/25 Jun; Callinicum country "Seleucid Empire"; Gothic War placed in Sicily; Twelfth Toledo Wikidata 680 vs 681.
- Weak second sources: people-a (Clotilde, Radegund birth, Belisarius, Benedict I), people-b (Dionysius Exiguus OrthodoxWiki, Scholastica), conflict (Gothic War, Iberian War, Cúl Dreimhne), other-a (Andelot, silkworms, Lex Burgundionum, Holy Cross, Dvin), other-b (Dara treaty, Dvin II, Classe, Antioch), 600 other-b (Umar's Assurance, Dvin III, Toledo 681, Farewell Sermon, Etymologiae).

Totals after 700 session 2 / 600 session 1 (`make verify`): 2138 events, 0 flagged.

**600 session 1 notes / next plan:**
- Six agents (700 other-a 22, other-b 25, 600 people-a 30, people-b 31, conflict 33, other-a 18 = ~159 searches).
- Next: 600 other-b (18): Iberia/Italy/Byzantium/Levant/Islam. The worklist `other` rows are mostly Islamic rituals and Chinese books, so use hand-adds: Isidore's Etymologiae (rank 17), Councils of Toledo (pick IV 633 and a couple of others with clear years), Dome of the Rock (691), Umar's Assurance (637), Ecthesis (638), Typos of Constans II (648), Edictum Rothari (643), Greek fire first used (c. 672), Third Council of Dvin (607). Then start the 500s (118 left; split people-a/b, conflict, other-a/b).
- Resume points: people-a odd 69 (Severinus), 71–79 (skip 81 Shōtoku); people-b even 60 (Pepin of Landen), 62, 64, 66, 70, 72, 76+ (skip 68, 74, 90, 92, 108 East Asia); conflict rank 30 (Harura), Mamma 32, and hand-adds Aleppo, Emesa, Tbilisi, Qadisiyyah, Karbala.
- Deaths in battle left to conflict: Penda (Winwaed), Oswald (Maserfield), Edwin (Hatfield Chase), Ammar (Siffin). Conflict hand-added Yarmuk, Jerusalem 636, Heliopolis, Alexandria 641 (dropped by the Europe filter).
- 700 other-a and other-b both wrote each other's rows (Lindisfarne Gospels, Bede HE, Córdoba, Nicaea II) despite parity rules; both cleaned up. Put the parity lists explicitly in each prompt.
- Worklist problems: Tertry lon 3.97 → 3.07; Trent placed in the Peak District (used Gainsborough); Siffin 26 Jul; Quinisext 692 (`check: P582`); Hertford 672 vs Wikidata 673; Dagobert died Épinay; Cuthbert born Dunbar; pope dates off by days (Columbanus, Leo II, Theodore I, John IV, Martin I, Donus, Vitalian, Conon); Lex Frisionum 802; Frankfurt country Francia; Donation of Pepin at Quierzy (used Old St Peter's); Lindisfarne Gospels placed at the British Library.
- Weak second sources: 600 conflict (Carthage, Iron Bridge, Antioch 613, Wogastisburg, Cirencester, Chester, Nineveh, Sarus, Heliopolis, Sebastopolis), 600 people-a (Maurice, Sergius I birth, Ibn al-Zubayr, Yazdegerd III, Heraclius, Constans II), 600 people-b (Yazid, Conon, Boniface III, Bede birth, Cuthbert death, Maximus), 600 other-a (Lateran 649, Lex Ripuaria, Plague 664, Edict of Paris, Bobbio, Hertford), 700 other-a (Verden, 716 treaty, Chelsea, Irminsul, Libri Carolini, Admonitio), 700 other-b (Hieria, Oviedo, Fez, Constantinople quake, Cannstatt).

Totals after 800 session 2 / 700 session 1 (`make verify`): 1996 events, 0 flagged.

**700 session 1 notes / next plan:**
- Five agents (800 other-a 30, other-b 30, 700 people-a 26, people-b 29, conflict 34 = ~149 searches).
- Next: 700 other (40). Worklist `other` has 33 rows: split other-a (odd ranks + hand-adds in Britain/Ireland/France/Church) / other-b (even ranks + hand-adds elsewhere), ~25 searches each. Skip: Lindisfarne raid 793 (already in `0700-conflict.json` as kind other), Umayyad invasion of Gaul (rank 6, a war; covered by Toulouse/Tours/Berre), massacre of Verden (a conflict act; fine to write as other if wanted), East-Asian rows (Kojiki, Nihon Shoki, Man'yōshū, Kaifūsō, Taihō, Shoku Nihongi, smallpox, Quiet Night Thought). Spare searches can fill 700 conflict (resume rank 39: Rishki, Las Babias, Marcellae 756, Keramaia, Vardanakert, Alameda, Kamacha, Orbiel, Berzitia; Anchialus 763) — conflict is at quota already.
- People rows: odd ranks used up; people-b resumes even 64 (Widukind), 74, 78, 88+.
- Duplicate ids across centuries: two Leo IVs and two Hildegards collided; 0700 ids renamed `death-leo-iv-khazar`, `death-hildegard-queen`. Tell agents to grep ids across all files.
- 800 other-a skipped Prüm, Ribemont, Heiligen, Preslav (mirrors only), Constantinople 861, Compiègne 867; stopped at 25/26 (cap). Both 800 Alfred-era treaties are in: Wedmore 878 (other-b), Alfred–Guthrum c. 884 (other-a).
- Worklist problems: 700 Compiègne lon sign wrong; Covadonga 718 (written c. 722 slack 4); Zab placed in Turkey; Nobles at Tangier (Chelif); Nîmes place QID is Battle of Avignon; Justinian II died Damatrys 4 Nov; Chilperic II died Attigny; John VII 18 Oct; Childebert III 23 Apr; Carloman I 4 Dec; Pepin the Short c. 714; Gregory III elected 11 Feb; pre-752 popes realm Byzantine Empire (used Duchy of Rome); Cadaver Synod at Lateran basilica; Plan of St Gall drawn at Reichenau; Book of Kells P577 900 (`check: P571`); manuscripts placed at today's libraries. Wikidata 429s throughout (agents used the enwiki API for QIDs).
- Weak second sources: 700 conflict (Toulouse Substack, Akroinon/Bagdoura/Nobles HistoryAtlas, Boarn blog, Cologne, Avignon, Vincy, Marcellae, Trsat, Compiègne, Mérida EcuRed, Avar Wars, Bagrevand, Guadalete), 700 people-a (Leontius, Hildegard, Hubert 1911 EB, Offa, Bernard, Pope Constantine), 700 people-b (Carloman, Sisinnius, Bertrada, Theodosius III, Anastasius II, Abd al-Rahman I), 800 other-a (Alfred–Guthrum, law code, Tours 813, St Gall, Paris 829, Quierzy date 14 vs 16 Jun), 800 other-b (815 treaty, Basilika, Ibn Tulun, Aachen, Naranco, Eulalia; Compostela c. 820 slack 5).

Totals after 800 session 1 (`make verify`): 1855 events, 0 flagged.

**800 session 1 notes / next plan:**
- Four agents (900 other-b 31, 800 people-a 37, people-b 32, conflict 43 = ~143 searches).
- Next: 800 other (52): worklist `other` has 42 rows, so split other-a (odd ranks + ~5 hand-adds in Britain/Ireland/France/Church) / other-b (even ranks + ~5 hand-adds elsewhere), ~30 searches each. The Muslim raid on Rome (846) is an `other` row. Room left for starting the 700s (130).
- Resume points: people-a odd 77 (Fatima al-Fihri death), 81 (Guy III birth), then 101; people-b even 58 (Rollo birth), 72, 80, 82, 88+; conflict rank 48 (Guadalacete), Stellinga, Bulgar–Serb War, Kharijite rebellion unreached.
- 900 other-b skipped the 927 Byzantine–Bulgarian treaty (mirrors only), Mahdia (912 vs 916/921), Rila (traditional date), Book of the Prefect. 15 of its events use `check: skip`.
- Nikephoros I's death left to conflict's Battle of Pliska (people-b has his accession).
- Worklist problems: Bernard of Italy died at Aachen; Leo V accession 11 Jul 813; Eriugena placed in Ireland; Charles the Fat birth at Neudingen (his death place); Charles the Simple birth at Péronne (death place); Rabanus died at Winkel; Robert the Strong died 2 Jul; Benedict III 17 Apr; Louis the Stammerer crowned 8 Oct 877; Alcuin realm Northumbria; Reading carries Ashdown's date; Aclea at Oakley (Ockley); Edington coords near Chippenham; Hafrsfjord 872 traditional (c. 872 slack 5); Barcelona 801 capture (`check: P582`). Abbasid accessions skipped as outside the focus.
- Weak second sources: people-a (Robert the Strong, Pepin the Hunchback, Halfdan, Charles the Bald, Britain Express for Ecgberht/Æthelwulf/Æthelbald), people-b (Ziryab, Ubba, Æthelberht, Odo, Æthelstan birth, Alfred), conflict (York, Ostia, Reading, Ashdown, Englefield, Krasos, Ragusa, Melite, Meretun, Brissarthe, Amorium, Monte Laturce, Pancorbo, Asselt), 900 other-b (Quedlinburg, Great Lavra, Bonn, Otto–Theophanu, Madinat al-Zahra, Codex Vigilanus; Hagia Sophia/Magdeburg slack 1).

Totals after 900 session 1 (`make verify`): 1709 events, 0 flagged.

**900 session 1 notes / next plan:**
- Five agents (1500 conflict-c 4, people-a 37, people-b 37, conflict 46, other-a 27 = ~151 searches). conflict-c wrote Kőszeg, Kappel, Polish–Swedish War, Siege of Leiden.
- Next: 900 other-b (27): hand-adds outside Britain/Ireland/France/the Church (Iberia, Empire, Italy, Scandinavia, East). The worklist `other` has only 28 rows and other-a used them all. Other-a's hand-adds: Eamont Bridge, Fleury reform, Diploma Ottonianum, Synod of Rome 963, New Minster Charter, Mont-Saint-Michel, Peterborough, Ramsey, Swithun translation, Regularis Concordia, Chester council, Calne, Old Minster, Cerne, Charroux, Saint-Basle, Ulrich canonisation, 994 treaty, Durham. Pair it with the 800s (170) over two sessions.
- Resume points: people-a odd rank 91, people-b even 108.
- Worklist problems: `people` column in conflict has no humans; Svolder is 1000; Brunanburh coords in Lancashire (use Bromborough); rank-36 conflict 927 is 926; Cuilén died in Lothian not Abingdon; Leo V death 903/904; Gregory V 18 Feb; Louis the Child 20/24 Sep; Richard I born 932; Edmund Ironside c. 991; Louis V died Halatte; Igor place QID wrong (Korosten Q158904); Emma born c. 984/5; Berengar II 4 Aug; Vladimir accession 978 (written 980 slack 2); Cluny 910 not 909; Baptism of Poland Julian 14 Apr.
- Weak second sources: people-a (Harald Fairhair, Ælfweard, Cuilén, al-Zahrawi, Hugh Capet birth, Dunstan birth, Benedict V), people-b (Eric the Victorious, Harald Bluetooth death — result did not show the year, Constantine II/III, Theophanu, Edward the Martyr accession), conflict (17: Pressburg, Chartres, Hjörungavágr, Cedynia, Sviatoslav, Andrassos, Achelous, Tourtour, Fitjar, Straits, Bosnian Highlands, Islandbridge, Raxa, Andernach, Zamora, San Esteban, Corbridge), other-a (Ingelheim, Rus' treaties 911/944, Regularis Concordia, Ramsey, Fleury), 1500 conflict-c (Kőszeg, Leiden).

Totals after 1500 session 2 (`make verify`): 1552 events, 0 flagged.

**1500 session 2 notes:**
- Six agents at once (people-a 22, people-b 18, conflict-a 31, conflict-b 36, other-a 42, other-b 42 = 191 searches). WebSearch was denied to conflict-a after ~185 session-wide: the cap is real.
- Open (each read or nearly, needs one search): Siege of Kőszeg (conflict rank 81), Second War of Kappel (83), Polish–Swedish War 1600–11 (72, article read). Long Turkish War, Third Ottoman–Venetian War, Capture of Algiers 1516 found only mirrors.
- Rank parity: I mislabelled Inter gravissimas (151, odd) as other-b's; both wrote it, other-b's copy was removed. Check parity before naming rows in prompts.
- Resume points if more people are wanted: people-a odd 123 (Bacon birth), people-b even 118 (Caterina Sforza).
- Worklist problems: Livonian War country Ireland; Agnadello place QID wrong (use Q42983); Mühlberg 24 Apr; Szigetvár began 5 Aug; Fall of Antwerp is 1585 (`check: skip`); Prayer Book Rebellion began at Sampford Courtenay; Nice realm Savoy; Reformation placed in Iceland; rank 94 is the concept not De revolutionibus; Roanoke/Tycho supernova `check: skip`; many realms are modern countries.
- Weak second sources: conflict-a (Nine Years' War, Sisak, Boulogne, Spurs, Empel, Cerignola, Münster), conflict-b (Italian Wars 1521/1536/1551, Cologne, Godesberg, Molodi, Keresztes, Orsha, Cyprus), people-a (Mary Boleyn, Isabella of Portugal, Mary I birth, Manuel I, Cellini, James VI), people-b (Diane de Poitiers, Ludovico Sforza, Shakespeare), other-a (1509 earthquake, Shulchan Aruch, BCP, Valladolid), other-b (David, Pisa experiment, Escorial, 1531 Lisbon quake, Edinburgh, Zaragoza, Sistine).

Totals after 1500 session 1 (`make verify`): 1362 events, 0 flagged. (The build's
"by century" line counts the one event dated 1600 as 1600s; it lives in 1500.)

**1500 session 1 notes / next plan:**
- Era grown to 500–1600 on 2026-11-28: `harvest.py` TO=1600 (re-harvested), `select.py` quota 1500: 280, `build_events.py` ERA and `century_file`, `js/app.js` fallback era. 1500 stays in 1400.json.
- `select.py` rewrote every worklist from the new harvest; scores were recomputed, so ranks in the finished centuries' worklists no longer match their skipped CSVs.
- Each agent had 40 searches. people-a resumes at odd rank 77 (Mary Boleyn); Vasari birth (239) can share his death's search (83). people-b resumes at rank 80 (Spenser), 84 (Margaret Beaufort), 86+.
- Next session (~180 searches): people-a/b to 63 each (~40), conflict 70, maybe start other.
- Worklist problems: Lady Jane Grey label has "kjbh" junk; Bosch/Holbein dates are funeral/latest-possible; Machiavelli died in Florence, Lucrezia Borgia at Belriguardo; Cartier 1 Sep; Gregory XIII born 7 Jan; Dürer/Paracelsus/Las Casas fr/de are the "mul" label.
- Weak second sources: people-a (Wolsey, Suleiman, Anne of Cleves birth, Margaret Tudor, Ignatius), people-b (Catherine of Aragon, Mary Tudor, Parr birth, Gregory XIII).

Totals after 1400 session 2: 1276 events, 0 flagged.

**1400 session 2 notes:**
- 106 searches (conflict-b 20, other-a 42, other-b 44).
- conflict-b skipped umbrella wars (Italian War 1499–1504, Lombardy, Muscovite–Lithuanian, Croatian–Ottoman, Albanian–Ottoman, Skanderbeg), the Flower War (Americas) and Thessalonica (= First Ottoman–Venetian War).
- other-a skipped 7 papal conclaves, Caspe and the Farce of Ávila as accessions; other-b skipped periods (High Renaissance, colonisation rows) and two treaties with only mirrors. Rennes university is still open.
- Worklist problems: Trebizond is 1461 (`check: skip`), Smyrna country/realm swapped, Ceuta country "Almohad Caliphate", Picquigny 29 Aug, Senlis placed at Shenley, Istropolitana 1465, Oration on the Dignity of Man composed 1486.
- Weak second sources: conflict-b (Otlukbeli, Albulena, Alpujarras, Second Ottoman–Venetian War, Lipany, Smyrna, St. Jakob, Rhodes), other-a (Treaty of Constantinople 1479, Ribe, sweating sickness, Dum Diversas, Imitation of Christ, City of Ladies, Pisa), other-b (Granada, Caen, Catania, Brazil).

**1400 session 1 notes / session 2 plan:**
- Used 153 searches (people-a 50, people-b 52, conflict 51). People is done (126/126).
- Session 2: conflict-b (20, worklist ranks 52, 54 and 57+), other-a/other-b (84, give them disjoint hand-add lists). About 110 searches, so it could also take some 500s.
- Other must skip the Granada War (`Q1552718-other`, rank 18). Conflict already has it.
- Conflict skipped the Ottoman Interregnum, the Polish–Lithuanian–Teutonic War, the Italian War of 1494–95 and the Lancastrian War as duplicates or not events. The War of the Burgundian Succession found only mirrors.
- Worklist problems: St Albans longitude has the wrong sign. Nancy (1477), Otranto (1480) and the Cornish Rebellion (1497) carry the wrong year in the worklist, so they are written with `check: skip`. About 20 realms are nationalities. Some dates are wrong: à Kempis, Callixtus III, van Eyck, Erik of Pomerania. Margaret of Anjou died at Dampierre, not Saumur.
- Births skipped for having no clear year: Vasco da Gama and James III.
- Weak second sources: conflict (Otranto, Vítkov, Hemmingstedt, Mad War, Glyndŵr, Kutná Hora, Paris 1429, Castilian Succession, Târgoviște), people-a (John the Fearless, Edward of Westminster, Christine de Pizan, Flamel), people-b (Isabella of Valois, Gutenberg birth, Erik of Pomerania, Mary of Burgundy birth).

**1300 session 2 notes:**
- Ran four agents at once (conflict 72, other-a 45, other-b 45, people-c 25 searches; 185 used). Both other slices hit their caps; ~47 other rows were never reached.
- Overlap to review: other-a `council-vienne` (1311) and other-b `vox-in-excelso` (1312) share facts. Both other slices hand-added Heidelberg/Divine Comedy/Stralsund; other-a dropped its copies. Give other-a/other-b disjoint hand-add lists in the prompt.
- Worklist problems: rank-24 conflict label vandalised ("Siege of Brest"); Bapheus is 1299; Bursa/Nicaea carry siege-start years (written as captures, `check: skip`); Ockham death 1347 not 1349; Western Schism placed in Constantinople; Sapienza at Ariccia, Golden Bull at Stuttgart; manuscripts placed where kept now.
- `tools/article.py --grep` sometimes misses words that are in the text; `--full | grep` works.
- Agents typed people QIDs and fr/de names from memory; tell them to take both from the worklist/Wikidata.
- Weak second sources: conflict (Río Salado, Morlaix, Auray, Pontvallain, Despenser War, Castilian Civil War shows only 1369, ...), other-a (White Book, Trentschin, Canterbury Tales on Britannica Kids, Congress of Kraków thesis), other-b (Great Famine, Treaty of Paris 1303, Truce of Calais, Montesa, Visegrád), people-c (Orhan, Machaut 1911 EB, Gertrude, Joan II). Rita of Cascia birth (1381) could still be written.

**1300 session 1 notes / next plan:**
- Next session (~180 searches): 1300 conflict (70) + other-a/other-b (84, split as in the 1100s), ~154 searches. Then a short session for the last ~29 people.
- Accessions have no place, so `select.py` lets non-European ones through (Ming, Joseon, Toghon Temür). Three people-b wrote were removed as outside the Europe focus; tell people agents to skip them. people-a hand-added Edward III's and Robert the Bruce's coronations.
- The worklist `realm` column is often a nationality ("France"); correct it to the state. Many death places are wrong (Charles V, Philip VI, John Ball, Isabella of France).
- 1200 other-b ran out of searches at 36/39 (a third of searches returned only Wikipedia mirrors); budget ~45 for a 39-event other slice.
- Weak second sources worth replacing: Franco-Flemish War (Britannica shows 1300/1305 only), Durbe, Bornhöved, Bolsena, Golden Bull, Partitio, Louis IX canonisation (Orvieto place on one site), Mary of Hungary, Balliol, Isabella of France (date 23 vs 22 Aug).

**1200 session 1 notes / session 2 plan** (~86 searches): `other` (78, split
other-a/other-b as in the 1100s) plus 8 conflict leftovers, each needing its
one search: Saule, Aragonese Crusade, Reconquest of Constantinople,
Franco-Flemish War, Pelagonia, Durbe, Bornhöved, Forbie.
- People has no accessions (worklist has 18, all ranked too low to reach).
- people-a skipped six births (Boniface VIII, Duns Scotus, Philip V, John
  XXII, Clement V, Albertus Magnus) as "no clear year" without reading the
  articles; recheck if people runs short.
- Weak second sources: Isabella of Aragon (blog), Albert I (Britannica says
  only c. 1255).
- One search can cover a person's birth and death (people-a saved 8).

**1100 session 2 notes:**
- `other` was split into `other-a` (odd ranks; hand-adds in Britain, Ireland, France, church) and `other-b` (even ranks; hand-adds elsewhere). Both used their full 38 searches.
- Skipped as accessions: papal elections in `other` (16). Mirrors of Wikipedia cost Treaties of Devol, Mignano, Zamora, Sahagún.
- Worklist years that are off: Chartres 1145 (written as the 1194 fire), Trinitarians 1194 vs 1198, Monreale 1172 vs 1174, St Andrews, Sens.
- Agents share the scratchpad: tell each to work in its own subfolder.
- zsh: a variable holding several `--grep` words is passed as one word; use `${=w}`.

**1100 session 1 follow-ups:**
- Conflict: ~10 second sources don't show the year (Wisconsin History of
  the Crusades chapters, Museum of Oxford, Castelo de São Jorge, Crema,
  Kyiv). Replace them when spare searches allow.
- People-a: Afonso I birth, Henry VI birth and Isaac II accession cite a
  Britannica page found for a related event; check each one shows the year.
- `select.py` drops places outside focus/europe, so the crusader battles in
  the Holy Land (Hattin, Acre, Arsuf) were missing; conflict added them by hand.
- `build_events.py` has no `--help`; that flag runs a full build.

**1000 leftovers** (already read; each needs only its one search and its
entry): in `1000-conflict.json`, Consuegra, Kapetron, Montemaggiore,
Kerlés, Mellrichstadt, Mogyoród; in `1000-other.json`, Saint-Sernin
altar consecration (1096), Canterbury Cathedral fire (1067), Lincoln
Cathedral (1092), St Michael's Hildesheim (1010), Council of Reims (1049),
St Sophia Novgorod (c. 1050), Gregory VII excommunicates Henry IV (1076).

**1100 plan** (240 events: people 108, conflict 60, other 72): session 1
does people-a (54), people-b (54) and conflict (60), 168 searches.
Session 2 does other (72) plus the 13 leftovers from the 1000s, 85
searches.

Update this table after each session.

## Gap fill (2026-11-28 audit)

The audit found the pool thin outside rulers, the Church and war (science 2%,
trade 2%, exploration 2%, 5 inventions), because the first harvest had no
Wikidata classes for them and the "single clear year" rule dropped
processes and c.-dated works. Fixes: `span` events, `slack` up to 25, eight
new harvest groups (invention via P575, expedition, work of art, music,
treatise, orders/guilds/banks/companies, eruption/pandemic, historical
period), and a hand-add pass in six themed slices. A slice writes
`build/events/<c>-gaps-<slice>.json` for each century it touches (the
century prefix is what the build checks) and skips to
`build/worklist/gaps-<slice>-skipped.csv`. `build/worklist/gaps.csv` lists
the new-group candidates by slice. Converted to spans with no search: the
Great Famine, Western Schism (1378–1417), Councils of Constance, Trent and
Lateran V.

Anchors rather than spans (longer than `MAX_SPAN`): the Reconquista
(Covadonga, Toledo, Las Navas, Granada are in), the Viking Age (Lindisfarne,
Dublin, Stamford Bridge), the Crusades (each crusade is in),
the Counter-Reformation (Jesuits, Trent; add Roman Inquisition, Index).
Medieval Warm Period and Little Ice Age: no event-like anchor; left out.

**Gap fill done (2026-11-28):** 131 events from six themed agents (sci 26, trade 22, explore 21,
lit 20, art 23, soc 19), about 130 searches, 0 flagged. Pool is now 2,409, with 24 spans.
Theme counts went from science 53→82, trade 54→94, exploration 46→71, art 157→200, society 103→134.
Skips are in `build/worklist/gaps-*-skipped.csv`. Still unused: about 250 `gaps.csv` rows, mostly
artworks and manuscripts. Note: `harvest.py` saves progress after each new group; qlever returns 429
on heavy subclass trees (company Q783794 was dropped).
