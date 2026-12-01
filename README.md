# Per My Last Guess

A daily web game: guess today's pretentious corporate buzzword in six tries.
Plain HTML, CSS and JavaScript. No build step, server code or database.

## Run it locally

The game loads its word lists with `fetch`, which browsers block when a page is
opened straight from a folder. Start a tiny local server from this folder instead:

```
py -m http.server 8000
```

Then open http://localhost:8000.

| Page | What it does |
| --- | --- |
| `/` | Today's puzzle |
| `/?day=12` | Test puzzle 12. Progress lasts until the tab closes, and stats are never touched. |
| `/?day=0` | Preview the "before launch" screen |
| `/?day=75` | Preview the "Out of office" screen |
| `/?rank=CEO` | Preview the desk and floor at a career rank (Intern, Associate, Manager, Director, SeniorVP, CEO or 0–5) |
| `/?played=30` | Preview the story as if you'd played 30 days (unlocks R.'s notes) |
| `/?when=night` | Force night (`night`), weekend (`weekend`) or a normal day (`weekday`) |
| `/?debug` | Exposes `window.pmlg` in the console for poking at the scene |
| `/tests.html` | Automated checks: scoring with repeated letters, day math, streaks, every answer accepted, assignment schedule, PIP and demotion rules, share format |

Switches combine, e.g. `/?day=12&rank=CEO&when=night`. None of them change saved stats.

To reset your own progress and stats, clear the site's data in your browser
(all keys start with `pmlg:`). After editing files, hard-refresh (Ctrl+Shift+R)
so the browser doesn't keep running old cached scripts.

## The story and the career ladder

All the writing lives in `js/story.js`: R.'s twelve notes (and the day each
unlocks), the finale, the memo and invite P.S. lines, rank-up lines, secret
guesses and their reactions, and the mug and calendar jokes. Edit freely.

The run is 60 days. Days 1-2 had a single word; from day 3, each day offers
three assignments and the player takes one: **Easy** (4-6 letters, x1 points),
**Standard** (7-8, x1.5) or **Executive** (9-10, x2). The choice locks in for
the day.

Career points = title points (CEO 6 ... Intern 1) x the assignment bonus,
rounded. Ranks: Associate 25, Manager 70, Director 135, Senior VP 210, CEO 280
(set in `js/logic.js`, tuned so a typical player makes CEO in the last week).
A miss puts you on a PIP; a second miss while on it drops you to the bottom of
the rank below; a win clears it. Interns can't go lower.

## Settings

`js/config.js` holds:

- `LAUNCH_DATE`: the local date of Puzzle 1 (`YYYY-MM-DD`)
- `GAME_URL`: added as the last line of the share text once it's set
- `MAX_GUESSES`: 6

## Files

| Path | Purpose |
| --- | --- |
| `index.html`, `css/style.css` | Page and styles |
| `js/logic.js` | Rules: scoring, titles, day math, stats, share text (no DOM) |
| `js/storage.js` | Guarded `localStorage`/`sessionStorage` access |
| `js/transfer.js` | Save codes (Stats → Copy my code / Use a code) for moving a career between browsers, and spotting in-app browsers like Snapchat's that can forget saves |
| `js/ui.js` | Board, keyboard, dialogs, and the order of events in a game. Emits game events (`guess`, `tile`, `win`, `loss`, `invalid`, `key`, `boss`, `sound`) for the sound stage. |
| `js/floor.js` | The main screen: the office floor (cubicle rows, lights, water cooler, coworkers) on a canvas, and the Clock In camera flight |
| `js/sharecard.js` | The "Share card" picture (1080×1080 PNG): grid of colored squares, title, score, no answer |
| `icons/`, `manifest.webmanifest` | Favicon, home-screen icons and the link-preview picture (`tools/make_icons.py` redraws them) |
| `js/story.js` | All the side-story writing: notes from R., the finale, P.S. lines, secret guesses |
| `js/audio.js` | All sound, synthesized with Web Audio (no files). Starts only on Clock In; ambience and effects volumes plus mute are saved |
| `js/scene.js` | The cubicle: pixel-art props drawn on canvas (mug, boss, printer, speaker, plant, poster) and their animations |
| `data/words.json` | The 60-day schedule: one entry per word with `puzzle` (day), `tier` (single, easy, standard, executive), word, letters, definition, example |
| `data/dict/N.txt` | Valid guesses of length N |
| `fonts/` | Pixelify Sans with clearer Z, F, H, J, L, C, B and G, rebuilt by `tools/patch_font.py` (needs `pip install fonttools`) from the original `PixelifySans.ttf` |
| `tools/build_dict.py` | Rebuilds `data/dict` from `enable1.txt`: `py tools/build_dict.py path/to/enable1.txt` |

## Publish on GitHub Pages (no git needed)

Your address will be `https://<username>.github.io/per-my-last-guess/`. Build
the upload folder with it, so link previews in chat apps show the picture.
The address is remembered, so later builds only need `py tools/package.py`:

```
py tools/package.py https://<username>.github.io/per-my-last-guess/
```

The upload folder holds only what the website needs (no Spec, tests or tools).

1. Sign in at github.com (free account).
2. Click **+** (top right) → **New repository**. Name it `per-my-last-guess`,
   set it to **Public**, leave "Add a README" unticked, and click **Create repository**.
3. On the empty repo page, click **uploading an existing file**. In File Explorer,
   open the `upload` folder, press **Ctrl+A** to select everything inside it
   (including `.nojekyll`), and drag it all onto the browser page. Wait until all
   30 files are listed, then click **Commit changes**.
4. Go to **Settings → Pages**. Under *Build and deployment*, set **Source** to
   *Deploy from a branch*, choose **main** and **/(root)**, and click **Save**.
5. After a minute or two the address appears at the top of that page:
   `https://<username>.github.io/per-my-last-guess/`. Open it to check.

The share text picks up this address automatically; `GAME_URL` in
`js/config.js` only needs setting if you move to a custom domain.

### Updating the live game

Run `py tools/package.py` again. Besides `upload`, it refreshes a copy at
`C:\Users\<you>\per-my-last-guess-upload`, outside OneDrive: upload from that
one, because OneDrive can leave folders mid-sync and the browser then quietly
skips them. On the repo page use **Add file → Upload files**, drag in
everything from that folder (in Chrome or Edge, by dragging, not "choose your
files"), check the list shows every file, and commit. Files with the same names
are replaced. Changes go live within a few minutes; players may need to refresh.

Don't change `LAUNCH_DATE` once people are playing: it would renumber the
puzzles and break everyone's streaks.
