# Palestine Smart Waste ♻️

**Smart City Multi-Agent Ecosystem · Waste Management module** (`module_id: waste`, Integration Pack **v3.0**)

Five AI agents decide **where and when** to collect waste in Hebron from what is actually happening (crew
readings, resident reports, fill forecasts, road state), and exchange data with the other sectors only through
the Integration Hub.

**Team:** Mostafa Alnatshe (team leader), Islam Jaradat, Osama Abu Al-Halaweh, Mohanad Idais, Hamza Taradeh ·
contributions: [CONTRIBUTIONS.md](CONTRIBUTIONS.md)
**Course:** Modern Trends in Technology · Palestine Polytechnic University

> All data is synthetic and every message carries `"simulated": true`. No real collection, dispatch,
> medical-waste handling or physical control.

---

## 1. Version and access

| | |
|---|---|
| Repository | https://github.com/Osama-Abu-Al-Halaweh/Waste-Management- (**public**, no access request needed) |
| Release tag for review | **`v2.2.0`** → [Releases](https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-/releases) (previous: `v2.1.0`, `v2.0.0`) |
| Code commit the evidence was generated from | **`48c9bf655e01b1ea7130379751d17d485f615865`** (the tag adds only evidence, screenshots and docs on top of it) |
| Demo | local (below); the version and commit are shown in the page header and in every run log |
| Language | **English / العربية** — button at the top right switches the whole interface; Arabic is right-to-left |

## 2. Start it (tested)

Tested on **Windows with Node.js 24.22.1** and **Linux with Node.js 22.23.5**. Needs **Node.js 22.13 or newer**.
**No `npm install`** — the project has zero dependencies (SQLite and the HTTP server are built into Node; the map
library is in `public/vendor`).

```bash
git clone https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-.git
cd Waste-Management-
node server.js            # Windows: or double-click start.bat
```

Open **http://localhost:4007** → tab **▶ Case Runner**. Press **عربي** (top right) for the Arabic interface,
**English** to switch back; the browser remembers the choice.

```bash
npm test                                   # 37 automated tests (PowerShell: npm.cmd test)
npm run case -- cases/scenario_success.json   # run a case file against the running server (CLI)
npm run evidence                           # regenerate docs/TEST_RESULTS.md and docs/evidence/
npm run reset                              # delete the local database (re-seeded on next start)
```

## 3. Review guide (Task 1 follow-up, Waste)

Everything below happens on the **▶ Case Runner** tab. Scenario: **SCN-waste-market (R06)**.

| # | Do this | You should see |
|---|---|---|
| 1 | Press **Reset demo** (top right) | Fresh data. Any order of steps 2–4 gives the same results |
| 2 | Choose `scenario_success.json` → **Load** → **▶ Run JSON case** | **Route accepted**: BIN-DEMO-01/03/04, 585/600 kg, SEG-DEMO-01 avoided, crew assigned |
| 3 | Choose `scenario_duplicate_stop.json` → Load → Run | **Route rejected · INVALID_INPUT**. *Repeated stop: BIN-DEMO-03 × 2* (red chip), *why* (every stop must appear exactly once), *what happens next* (B4 asks T5 once more; truck stays at the depot) and attempt 2 accepted |
| 4 | Choose `scenario_unavailable.json` → Load → Run | **No route: service unavailable · SERVICE_UNAVAILABLE**; no truck dispatched, stops stay as a pending collection |
| 5 | **Copy inputs to manual form** → **▶ Run manual entry** (or type the values yourself) | Same decision; badge *JSON vs manual: inputs same · decision same ✔* (the badge pairs runs that used the same inputs; for a case not yet run both ways it shows a hint instead) |
| 6 | **Upload .json** → `cases/invalid/scenario_malformed.json` → Run | Red error *INVALID_JSON … line 8, column 5*; the previous result stays on screen, nothing changed |
| 7 | Load any valid case → Run | Runs normally after the bad file |
| 8 | `cases/invalid/scenario_missing_fields.json` | *INVALID_CASE* with the list of bad fields |
| 9 | Press **عربي** and repeat any step | Same decisions; labels, outcome, reason and next step in Arabic. IDs, contracts and JSON stay as sent |

Each result shows the **loaded inputs**, the **five agents and their actions** in order, the **partner messages**
(click a row for the full envelope), the **outcome and reason**, **expected vs actual**, and a **Download run log** link.

### Case files

| File | T5 behaviour (mock Hub) | Expected decision | Final |
|---|---|---|---|
| [`cases/scenario_success.json`](cases/scenario_success.json) | valid route | `ROUTE_ACCEPTED` | `ROUTE_ACCEPTED` |
| [`cases/scenario_duplicate_stop.json`](cases/scenario_duplicate_stop.json) | `ordered_stop_ids` repeats BIN-DEMO-03 | `ROUTE_REJECTED` (`INVALID_INPUT`), repeated `BIN-DEMO-03` | `ROUTE_ACCEPTED` after one retry |
| [`cases/scenario_unavailable.json`](cases/scenario_unavailable.json) | `task_ack` rejected `SERVICE_UNAVAILABLE` | `ROUTE_UNAVAILABLE` (`SERVICE_UNAVAILABLE`) | `ROUTE_UNAVAILABLE` (pending collection) |

All three use the same inputs and the **fixed simulation time `2026-12-05T10:42:00+02:00`** (the shared test
clock), so the time of day never changes the outcome. Before every run the module restores the same starting state
(truck at the depot, fixture container levels, reading history at the given rates, no holds, road state synced
through T2 events), so cases can run in any order. Format: [`schemas/case.v1.json`](schemas/case.v1.json).
With the live Hub, `transportation_response` is ignored and the real T5 answers.

### Expected vs actual (from commit `48c9bf6`)

| Case | Expected | Actual | Result |
|---|---|---|---|
| success | ROUTE_ACCEPTED | ROUTE_ACCEPTED (585/600 kg, SEG-DEMO-01 avoided) | ✅ |
| duplicate stop | ROUTE_REJECTED, INVALID_INPUT, repeated BIN-DEMO-03, final ROUTE_ACCEPTED | same | ✅ |
| unavailable | ROUTE_UNAVAILABLE, SERVICE_UNAVAILABLE | same | ✅ |
| reverse order after reset | same three decisions | same | ✅ |
| malformed JSON | 400, clear error, state kept, next valid file runs | `INVALID_JSON … line 8, column 5`, state kept, next run OK | ✅ |
| manual entry = JSON | same decision for the same inputs (3 cases) | same | ✅ |

Full table, run logs and transcript: **[docs/TEST_RESULTS.md](docs/TEST_RESULTS.md)** ·
screenshots: **[docs/screenshots/](docs/screenshots/)** (01–09 and 13 English, 10–12 Arabic; 13 = picking the report location on the map).

## 4. The five agents

| Agent | Wire ID | What it does | In the case runs |
|---|---|---|---|
| **B1** Bin Monitoring | `waste.bin-monitoring` | Ingests crew readings, classifies containers (normal / almost full / full / overflowing), flags stale containers, opens an incident for suspected smoke | ✔ all three — ingests the 4 readings, hands new readings to B3 and full containers to B5, matches the resident report to BIN-DEMO-01 for B2 |
| **B2** Citizen Reports | `waste.citizen-reports` | Classifies resident reports (Arabic + English), links them to the nearest container (B2 ↔ B1), merges duplicates, scores reliability, refers drain reports to Water (R21) and smoke to Emergency (R26), sorting guide | ✔ all three — classifies the report as *overflowing / cardboard* at BIN-DEMO-01 and hands it to B5 |
| **B3** Prediction | `waste.prediction` | Fill rate from recent readings × busy-day factors (Friday, market, Eid) → hours to full → prioritized stops; skips containers on hold | ✔ all three — selects BIN-DEMO-01 (priority 129), 03 (106), 04 (88); BIN-DEMO-05 not needed yet |
| **B4** Route Planning | `waste.route-planning` | Checks truck load, sends `transportation.route.plan` to T5, validates the result (each stop exactly once, current road version, not expired, capacity), retries once, replans on a higher `road_state_version`, publishes `waste.fleet.position` / `waste.fleet.summary` | ✔ all three — this is where the decision is made (accept / reject + retry / unavailable) |
| **B5** Coordination | `waste.coordination` | Assigns crews, records collections, holds/releases containers, keeps pending collections, publishes aggregate weights (R24), dedicated medical-waste service (R12), organic pickup (R28), Energy intake (R17) | ✔ all three — follows up the report, then assigns CREW-DEMO-01 (success, duplicate after retry) or keeps the collection pending (unavailable) |

Internal workflow: B1 → B3/B5 · B2 ↔ B1 · B2 → B5 · B3 → B4 · B4 → B5 · B5 → B1/B3 (completion).
Every step is sent to the platform as `agent_activity` (with `counterpart_agent_id` for handoffs).

## 5. Sample partner messages (from the evidence run logs)

**B4 → T5 `transportation.route.plan` task_request (R06)** — from [`02_WASTE-MARKET-DUPLICATE-STOP_json.json`](docs/evidence/run-logs/02_WASTE-MARKET-DUPLICATE-STOP_json.json)

```json
{
  "schema_version": "3.0",
  "message_id": "a7490795-a527-4d57-a7d4-48c379406cc0",
  "message_type": "task_request",
  "source_module": "waste",
  "source_agent_id": "waste.route-planning",
  "target_module": "transportation",
  "relationship_id": "R06",
  "task_id": "df028bca-8941-43e2-9378-0b4387bf72ca",
  "correlation_id": "2b53e8ba-5943-4eb8-af9b-efcd417d4683",
  "timestamp": "2026-12-05T10:42:00+02:00",
  "simulated": true,
  "scenario_id": "SCN-waste-market",
  "payload": {
    "task_type": "transportation.route.plan",
    "origin": { "lat": 31.545, "lon": 35.085 },
    "destination": { "lat": 31.545, "lon": 35.085 },
    "mode": "collection",
    "purpose": "waste collection: 3 containers",
    "stops": [
      { "stop_id": "BIN-DEMO-01", "lat": 31.53, "lon": 35.1 },
      { "stop_id": "BIN-DEMO-03", "lat": 31.5294, "lon": 35.0986 },
      { "stop_id": "BIN-DEMO-04", "lat": 31.5317, "lon": 35.0972 }
    ],
    "vehicle_capacity_kg": 600,
    "avoid_segment_ids": ["SEG-DEMO-01"]
  }
}
```

**T5 → B4 task_status `completed` that B4 rejects** (payload; `BIN-DEMO-03` appears twice)

```json
{
  "task_type": "transportation.route.plan",
  "route_id": "ROUTE-DF028BCA",
  "geometry": { "type": "LineString", "coordinates": ["… 6 points …"] },
  "eta_s": 901,
  "road_state_version": 3,
  "valid_until": "2026-12-05T10:57:01+02:00",
  "ordered_stop_ids": ["BIN-DEMO-04", "BIN-DEMO-03", "BIN-DEMO-01", "BIN-DEMO-03"]
}
```

**T5 → B4 task_ack `rejected`** (unavailable case, from [`03_WASTE-MARKET-T5-UNAVAILABLE_json.json`](docs/evidence/run-logs/03_WASTE-MARKET-T5-UNAVAILABLE_json.json))

```json
{
  "message_id": "6fe0e990-39d0-4ae2-b731-94257a53ad46",
  "message_type": "task_ack",
  "source_module": "transportation",
  "source_agent_id": "transportation.transportation-coordination",
  "target_module": "waste",
  "relationship_id": "R06",
  "task_id": "c0b7aa74-081b-4c80-82e8-a3dea06f2f29",
  "status": "rejected",
  "payload": { "task_type": "transportation.route.plan", "reason_code": "SERVICE_UNAVAILABLE" }
}
```

More examples for every Waste contract: [docs/API_EXAMPLES.md](docs/API_EXAMPLES.md).

## 6. Integration (Task 2)

| R ID | Partner | Phase | Contracts |
|---|---|---|---|
| **R06** | Transportation | 1 | B4 → T5 `transportation.route.plan` (task) · T2 → B4 `road.closed` / `road.reopened` · T1 → B4 `traffic.updated` · B4 → T5 `waste.fleet.summary` |
| **R24** | Education | 1 | B5 → ED1 `waste.collection.summary` |
| **R12** | Healthcare | 2 | H5 → B5 `healthcare.medical_waste.ready` · H5 → B5 `waste.medical_waste.collect` (we provide) |
| **R17** | Energy | 2 | B5 → E5 `energy.residue.intake` |
| **R21** | Water | 2 | B2 → W5 `water.report.review` |
| **R26** | Emergency | 2 | B2 → C1 `emergency.report.review` · C3 → B5 `emergency.incident.status` |
| **R28** | Agriculture | 2 | A5 → B5 `waste.residue.pickup` (we provide) |
| – | Platform | – | B4 → `waste.fleet.position` · all agents → `agent_activity` |

**Switching to the real Hub needs no code change:** copy `.env.example` to `.env` and set `HUB_MODE=live`,
`HUB_URL`, `HUB_API_KEY` and `ENABLED_RIDS` (the relationships Management has enabled). Simulated partner
answers are replaced by the real ones because both use the same envelopes and fields
([`schemas/`](schemas/), [`src/contracts.js`](src/contracts.js)). Handover notes for the Integration team:
**[docs/INTEGRATION_HANDOFF.md](docs/INTEGRATION_HANDOFF.md)**.

**Errors, missing data and connection problems**

- Every incoming and outgoing envelope is checked (fields, types, UUIDs, timestamps ≤ 5 min ahead, contract, R ID and direction). Bad input → `400`; an invalid task request still gets a `rejected` ack with `INVALID_INPUT`, never a fake result.
- Duplicate `message_id` → one effect; same id with different content → `409 CONFLICT`. Old road versions, expired traffic and out-of-order incident status are ignored.
- Hub errors are retried with the **same** `message_id` (2 s, 10 s, 30 s); then the failure is visible and events are resent when the Hub is back. Missing acks → `timeout` after 30 s (P1/P2) / 120 s.
- A relationship not in `ENABLED_RIDS` is never sent: the adapter answers `SERVICE_UNAVAILABLE` (503) locally.
- No valid route → no dispatch: B5 keeps a pending collection. *Integration* tab: **Check Hub now** and **Simulate Hub outage**.

**Partner status:** all links are **NOT TESTED with the real teams yet** — the Hub URL and keys have not been
published. Our side is tested against simulated partners that use the exact V3 contracts (7 scenarios, success and
failure paths, see [docs/TEST_RESULTS.md](docs/TEST_RESULTS.md)).

## 7. Project structure

```
server.js · start.bat                 entry point (Windows double-click)
cases/                                case files (+ cases/invalid/ for error tests)
src/
  agents/B1..B5 + index.js            the five agents and the internal workflow/router
  cases.js                            case runner (JSON playback = manual entry)
  clock.js                            simulation clock (shared test clock)
  envelope.js · contracts.js          v3.0 envelope + Waste contracts, R IDs, direction check
  tasks.js · activity.js              task lifecycle · agent_activity
  hub/adapter.js                      Hub client (mock | live): retries, resend, polling, webhook
  hub/mockHub.js · mockPartners.js    local Hub + simulated partners (T1/T2/T5, C1/C3, W5, E5, H5, ED1, A5)
  scenarios.js · db.js · http/server.js · version.js
public/                               dashboard (HTML/CSS/JS), Leaflet in public/vendor
data/fixtures/                        synthetic Hebron data + shared fixtures
schemas/                              JSON Schema: envelope, Waste payloads, case files
docs/                                 TEST_RESULTS, evidence/, screenshots/, API_EXAMPLES, INTEGRATION_HANDOFF
tests/                                node:test suites (37 tests)
tools/                                evidence generator, CLI case runner, schema/example generators
```

## 8. Changes from our initial plan (to follow Integration Pack v3.0)

- Telegram bots → Integration Hub REST/JSON (Telegram may stay an optional UI).
- Crew rounds instead of real sensors: B1 ingests container status sent by the crew (simulated).
- Medical waste: separate dedicated mock service with two approvals, never an ordinary truck.
- Energy: synthetic *organic* intake only; no burning or energy-production claim.
