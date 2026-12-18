# Team contributions

Management asked for **one direct contribution evidence link per member** (a commit, pull request or issue in
this repository made by that member). Each member adds their own link below after their own commit.

| Member | Role in the team | Contribution evidence |
|---|---|---|
| Mostafa Alnatshe | Team leader | _to be added by Mostafa (link to his own commit/PR)_ |
| Islam Jaradat | Implementation: backend, five agents, Hub adapter, case runner, UI, tests, docs | [fba940f – Task 1 foundation](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/commit/fba940fe0843b9eaeb77ed2fbfb0760c0fb6647f) · [9cf60ab – Task 2 case playback & resilience](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/commit/9cf60abea1adca8f28cd21ad992169394d9be19c) · [a274ce5 – restart fix](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/commit/a274ce55fb2833f42a3c6b706be8d02f2f442f5b) · [9e6e381 – Arabic / English interface](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/commit/9e6e381b4442b339e3ee77a1d162bd81a39e5b7e) · [48d2568 – JSON vs manual comparison fix](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/commit/48d2568fd77946140369b63c78bbae0125a71c06) · [7020226 – report location on a map](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/commit/7020226a318ccd4aeb786de1b328d28914659f7c) · [48c9bf6 – v2.2.0 + regression test](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/commit/48c9bf655e01b1ea7130379751d17d485f615865) · [fda4d70 – Arabic wording](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/commit/fda4d70d9d48b9c4fbb8c594abe77fce4c02852e) |
| Osama Abu Al-Halaweh | Repository owner, integration contact | _to be added by Osama_ |
| Mohanad Idais | | _to be added by Mohanad_ |
| Hamza Taradeh | | _to be added by Hamza_ |

Islam's commits were prepared with AI assistance (Claude); this is recorded in each commit's
`Co-Authored-By` trailer.

## How to add your link

1. Make your own change in the repository (GitHub web editor is enough: open a file → ✏️ Edit → *Commit changes*).
2. Open the commit on GitHub and copy its URL.
3. Edit this file and paste the URL in your row (that edit is a commit too).

## Suggested tasks (real work that is still open)

- **Phase 1 joint tests** with Transportation (R06) and Education (R24) once Management publishes the Hub URL and
  keys: run with `HUB_MODE=live`, save request/ack/result traces in `docs/evidence/joint/`.
- **New case file**, e.g. `cases/scenario_capacity.json`: truck capacity 400 kg so one stop is left for the next
  trip; add the expected result and run it in the Case Runner.
- **Arabic user guide** `docs/USER_GUIDE_AR.md`: how to start the module and review the cases.
- **Independent check**: clone the tag on another laptop, run `npm test` and the three cases, add a screenshot.
