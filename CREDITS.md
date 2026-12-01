# Credits

Everything not listed here (code, art and sound) is original to this project.

## Font

**Pixelify Sans**, Copyright 2021 The Pixelify Sans Project Authors
- Files: `fonts/PixelifySans-PMLG-Regular.ttf`, `fonts/PixelifySans-PMLG-Bold.ttf`
- Modified: cut into static Regular and Bold, with the capitals Z, F, H, J,
  L, C, B and G redrawn for legibility (`tools/patch_font.py`), and renamed
  "Pixelify Sans PMLG"
- Used for: tiles, keys, buttons, titles and the share card
- Source: https://github.com/eifetx/Pixelify-Sans
- License: SIL Open Font License 1.1, full text in `fonts/OFL.txt`

Longer text (memos, notes, How to Play) uses each device's built-in system
font, so nothing extra is bundled for it.

## Word list

**ENABLE** (Enhanced North American Benchmark LExicon)
- Used for: valid-guess checking, in `data/dict/*.txt` (filtered to 4 to 10 letters, plus every answer in `data/words.json`)
- Source: https://github.com/dolph/dictionary (`enable1.txt`)
- License: public domain

## Art

All pixel art is original and drawn by code: the office floor, cubicle and
props (`js/floor.js`, `js/scene.js`), the share card (`js/sharecard.js`), and
the icons and link-preview picture (`tools/make_icons.py`).

## Sound

No outside audio. Every sound is synthesized live in the browser with the Web
Audio API (`js/audio.js`): the air-conditioning hum, distant typing, muffled
chatter, phone, printer, water cooler, stapler, chair, email ding, key clacks,
rubber stamps, the win jingle, the printer jam and the time clock.
