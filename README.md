# LÁI XE

A driving simulator for passing the Vietnamese Class B car test and for learning to drive in Ho Chi Minh City traffic before doing it in a real car. It runs in Chrome or Edge and is built around a Logitech G920.

![Nguyễn Thị Thập at night in the rain](docs/img/night-rain.jpg)

## Run it (Windows)

1. Download the repo (**Code → Download ZIP**) and unzip it.
2. Plug in the G920 and open Logitech G HUB, so the wheel is in PC mode.
3. Double-click **START.bat**. It starts a small server on this PC only and opens the game in Chrome or Edge.
4. The first run walks you through wheel setup. Click **Connect force feedback** and pick the wheel in the browser's list.

On Mac or Linux: run `npx serve` in this folder and open the address it prints.

No wheel? Keyboard works: arrows or WASD, and every key can be changed under **Controls**.

## What's in it

| Mode | What it trains |
|---|---|
| **Campaign** | 24 short missions on real District 7 streets: priority, lanes, motorbikes, hazards, rain, night, parking, a mock road test |
| **Exam yard** (sa hình) | All 11 Class B exercises with automatic scoring, or any single one with guides and an overhead view |
| **Road test** (đường trường) | Examiner commands in Vietnamese, scored out of 100 |
| **Theory** (lý thuyết) | The 600-question bank, mock exams, a sign trainer, and review of what you got wrong |
| **Free drive** | Phú Mỹ Hưng, Nguyễn Văn Linh, Nguyễn Hữu Thọ, Nguyễn Thị Thập and the streets around them |

Break a rule and the game shows which rule, the real fine, and the licence points it costs.

## Exam formats

| | Until 28 Feb 2027 | From 1 Mar 2027 |
|---|---|---|
| Theory | 30 questions, 20 min, pass 27, one critical question | 50 questions, 33 min, pass 45 |
| Yard | 11 exercises, 18 min, pass 80 | the same |
| Road | at least 2 km, pass 80 | at least 5 km, pass 80 |

The computer hazard test was dropped on 1 July 2026. The new question set for March 2027 has not been published, so the 50-question mode draws from the current bank.

## Read this before trusting it

- This is practice, not an official product. Laws change. Check [docs/law.md](docs/law.md) for sources, dates and anything still unconfirmed.
- Streets, names, one-way rules and most lane counts come from OpenStreetMap. Signal timings, many signs, most building heights and many house fronts are inferred. The Nguyễn Hữu Thọ underpass is left out.
- A simulator teaches rules and habits. It does not replace hours with an instructor.

## For developers

Plain ES modules and three.js, no build step. [ARCHITECTURE.md](ARCHITECTURE.md) has the module map. Tests run in Node after `npm install`, for example `node tools/test_yard.mjs`, `node tools/test_rules.mjs`, `node tools/test_graph.mjs`.

## Credits

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL. That covers `data/maps/`.
- 3D models: CC-BY and CC0, listed with authors in [assets/models/CREDITS.md](assets/models/CREDITS.md).
- Textures and skies: Poly Haven and ambientCG, CC0, listed in [assets/tex/CREDITS.md](assets/tex/CREDITS.md).
- Voices: Piper TTS, listed in [assets/audio/CREDITS.md](assets/audio/CREDITS.md).
- [three.js](https://threejs.org), MIT. Fonts: SIL Open Font License.
- Theory questions: the 2025 bank issued by Vietnam's traffic police. English translations and explanations were written for this project.
