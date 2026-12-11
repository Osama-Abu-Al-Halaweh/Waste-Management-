# Palestine Smart Waste ♻️

**Smart City Multi-Agent Ecosystem · Waste Management module** (`module_id: waste`, Integration Pack **v3.0**)

Five AI agents that decide **where and when** to collect waste in Hebron based on what is actually happening
(crew reports, resident reports, predictions, road state), and that exchange data with the other Smart City
sectors only through the Integration Hub.

**Team:** Mostafa Alnatshe (team leader), Islam Jaradat, Osama Abu Al-Halaweh, Mohanad Idais, Hamza Taradeh
**Course:** Modern Trends · Palestine Polytechnic University

> All data is synthetic. No real collection, dispatch, medical-waste handling or physical control.
> Every message carries `"simulated": true`.

---

## Task 1 – System Foundation: status

| Requirement | Status | Where |
|---|---|---|
| Frontend (basic interfaces) | ✅ Dashboard, AI Agents, Residents & Crew, Integration, Scenarios | `public/` |
| Backend structure | ✅ Node.js HTTP server, `/health`, local API, webhook | `server.js`, `src/http/` |
| Database + mock data | ✅ SQLite (built into Node), seeded synthetic Hebron data + shared fixtures | `src/db.js`, `data/fixtures/` |
| 5 AI agents + how they communicate | ✅ B1–B5 with internal handoffs and `agent_activity` for every step | `src/agents/` |
| APIs for the other sectors (V3 contracts) | ✅ Hub adapter, all Waste R-IDs: R06, R24 (Phase 1) and R12, R17, R21, R26, R28 (Phase 2) | `src/hub/`, `src/contracts.js` |
| JSON schemas + API examples | ✅ generated from the code | `schemas/`, `docs/API_EXAMPLES.md` |
| Tests (success **and** failure paths) | ✅ 23 automated tests, 7 scenarios × 2 variants | `tests/` |
| Joint tests with partner teams | ⏳ **NOT TESTED yet** — waiting for Management Hub URL/keys and partner teams | see *Next steps* |

---

## Quick start

Requirements: **Node.js 22.13 or newer** (Node 24 recommended). **No `npm install` needed** — the project has zero dependencies.

```bash
git clone https://github.com/Osama-Abu-Al-Halaweh/Waste-Management-.git
cd Waste-Management-
node server.js          # or double-click start.bat on Windows
```

Open **http://localhost:4007** → go to **Scenarios** and press *Run success* / *Run failure*, then watch the
**AI Agents** tab and the map.

```bash
npm test                # 23 tests (on Windows PowerShell use: npm.cmd test)
npm run reset           # delete the local database; it is re-seeded on next start
npm run schemas         # regenerate JSON schemas from src/contracts.js
npm run examples        # regenerate docs/API_EXAMPLES.md from real messages
```

### Configuration (`.env`)

Copy `.env.example` to `.env`.

| Variable | Default | Meaning |
|---|---|---|
| `HUB_MODE` | `mock` | `mock` = in-process Hub + simulated partners (works today). `live` = Management Integration Hub |
| `HUB_URL`, `HUB_API_KEY` | – | Given by Management for live mode (sent as `X-API-Key`) |
| `WEBHOOK_KEY` | – | Key the Hub must send when it pushes to `POST /v1/webhook` |
| `PORT` | `4007` | Dashboard and `/health` |
| `POLL_INTERVAL_MS` | `1500` | Polling `GET /v1/events?since=cursor` (baseline delivery) |

Switching to the real Hub is one line: `HUB_MODE=live` + URL + key. The agent code does not change.

---

## Architecture

```mermaid
flowchart LR
  subgraph WASTE["Waste module (this repo)"]
    UI["Dashboard<br/>public/"] --- API["HTTP server<br/>/health · /api · /v1/webhook"]
    API --- AG
    subgraph AG["5 AI agents"]
      B1["B1 Bin Monitoring"] --> B3["B3 Prediction"]
      B1 --> B5["B5 Coordination"]
      B2["B2 Citizen Reports"] <--> B1
      B2 --> B5
      B3 --> B4["B4 Route Planning"]
      B4 --> B5
      B5 -. completion .-> B1
      B5 -. completion .-> B3
    end
    AG --- DB[("SQLite<br/>own database")]
    AG --- AD["Hub adapter<br/>validate · retry · dedupe"]
  end
  AD <-->|"REST/JSON v3.0<br/>X-API-Key"| HUB["Integration Hub<br/>(Management)"]
  HUB <--> T["Transportation"]
  HUB <--> ED["Education"]
  HUB <--> H["Healthcare"]
  HUB <--> E["Energy"]
  HUB <--> W["Water"]
  HUB <--> C["Emergency"]
  HUB <--> A["Agriculture"]
  HUB --> P["Platform: Dashboard · Global Agent Network · City Map"]
```

**Message path:** Waste agent → our adapter → Integration Hub → partner adapter → partner agent.
No direct database access and no private cross-team APIs (Student Integration Guide §3).

### The five agents

| | Wire ID | What it does in the code |
|---|---|---|
| **B1** Bin Monitoring | `waste.bin-monitoring` | Ingests crew readings, classifies containers (normal / almost full / full / overflowing), flags stale containers, opens an incident (`POST /v1/incidents`) for suspected smoke |
| **B2** Citizen Reports | `waste.citizen-reports` | Classifies resident reports (Arabic + English keywords), links them to the nearest container (B2 ↔ B1), merges duplicates, scores reliability, refers drain reports to Water (R21) and smoke to Emergency (R26), sorting guide |
| **B3** Prediction | `waste.prediction` | Least-squares fill rate from recent readings × busy-day factors (Friday, market, Eid mode) → hours to full → prioritized stops; skips containers on hold |
| **B4** Route Planning | `waste.route-planning` | Checks truck load before asking for a route, sends `transportation.route.plan` to T5, validates the result (every stop once, current road version, not expired, capacity), replans on higher `road_state_version`, publishes `waste.fleet.position` every 2 s and `waste.fleet.summary` to T5 |
| **B5** Coordination | `waste.coordination` | Assigns crews, records collections, holds/releases containers, publishes aggregate weights (R24), owns the dedicated medical-waste mock service (R12) and organic pickup (R28), requests Energy mock intake (R17) |

Every meaningful step is stored locally and sent to the platform as `message_type: "agent_activity"`
(with `counterpart_agent_id` for internal handoffs), so the agents' work is visible — not hidden in the background.

### Integration contracts (Waste)

| R ID | Partner | Phase | Contracts (we implement) |
|---|---|---|---|
| **R06** | Transportation | 1 | B4 → T5 `transportation.route.plan` (task, requester) · T2 → B4 `road.closed` / `road.reopened` · T1 → B4 `traffic.updated` (events, consumer) · B4 → T5 `waste.fleet.summary` (Phase 2) |
| **R24** | Education | 1 | B5 → ED1 `waste.collection.summary` (event) |
| **R12** | Healthcare | 2 / new | H5 → B5 `healthcare.medical_waste.ready` (event) · H5 → B5 `waste.medical_waste.collect` (task, **provider**) |
| **R17** | Energy | 2 / new | B5 → E5 `energy.residue.intake` (task, requester) |
| **R21** | Water | 2 | B2 → W5 `water.report.review` (task, requester) |
| **R26** | Emergency | 2 | B2 → C1 `emergency.report.review` (task) · C3 → B5 `emergency.incident.status` (event) |
| **R28** | Agriculture | 2 | A5 → B5 `waste.residue.pickup` (task, **provider**) |
| – | Platform | – | B4 → platform `waste.fleet.position` · all agents → platform `agent_activity` |

Rules implemented in `src/envelope.js`, `src/contracts.js`, `src/tasks.js`, `src/hub/adapter.js`:

- exact v3.0 envelope fields, UUID v4 ids, ISO 8601 times with offset, `simulated: true`, timestamps ≤ 5 min ahead
- contract, R ID **and direction** checked on everything we send and receive
- `task_request → task_ack (accepted|rejected) → task_status`; *rejected* always has a `reason_code` and is terminal; a completion missing required result fields is **not** accepted
- idempotency: one effect per `message_id`; same id with different content → `409`
- retries with the **same** `message_id` (2 s, 10 s, 30 s); ack deadline 30 s (P1/P2) / 120 s → visible `timeout`
- polling cursor saved only after the whole batch is processed; optional webhook with its own key

### Scenarios (Shared Technical Reference §10)

Run from the **Scenarios** tab or `POST /api/scenarios/{id}/run` with `{"variant":"success"|"failure"}`.

| Scenario | R IDs | Success check | Failure path checked |
|---|---|---|---|
| `SCN-waste-market` | R06 | every stop once, closed segment avoided, capacity respected | T5 returns a duplicate stop → B4 rejects and asks again |
| `SCN-water-road-01` | R06 | higher road version → old route replaced → new valid route → reopened | an older road version is ignored |
| `SCN-waste-learning` | R24 | 40 → 55 kg = **15 kg, 37.5 %** | plastic vs organic snapshot is not sent |
| `SCN-bin-smoke` | R26 | incident created, held until C3 says *closed* | hold lifted while *responding* → bin stays held |
| `SCN-drain-report` | R21 | W5 verifies the report | W5 rejects → `report_state: rejected` |
| `SCN-medical-waste` | R12 | `simulated_scheduled`, no ordinary truck | no operator approval → `APPROVAL_REQUIRED`; 25 kg → `INSUFFICIENT_CAPACITY` |
| `SCN-organic-intake` | R28 R17 | 30 kg accepted within 50 kg, `simulated_accepted` | mixed pickup rejected; medical load rejected by E5 |

In mock mode the partner side is simulated **only so we can build and test our side now**. Real joint tests
with each partner team are still required; the Integration tab shows every partner link as **NOT TESTED**.

---

## Project structure

```
server.js                 entry point
start.bat                 Windows double-click start
src/
  config.js               .env loader and settings
  envelope.js             v3.0 envelope builder + validator, time/UUID helpers
  contracts.js            Waste contracts, R-IDs, agent IDs, direction check
  tasks.js                task lifecycle (requester + provider)
  activity.js             agent_activity log + base Agent class
  db.js                   SQLite schema + seed
  agents/                 B1..B5 + workflow/router (index.js)
  hub/adapter.js          Hub client (mock | live), retries, polling, webhook handling
  hub/mockHub.js          local Hub with the same endpoints as the real one
  hub/mockPartners.js     simulated partner agents (T1/T2/T5, C1/C3, W5, E5, H5, ED1, A5)
  scenarios.js            scenario runner with acceptance checks
  http/server.js          HTTP routes + static files
public/                   dashboard (HTML/CSS/JS, Leaflet map)
data/fixtures/            synthetic Hebron data + shared fixtures (FIX-MEDWASTE-01, FIX-INTAKE-01, FIX-LEARN-01)
schemas/                  JSON Schema for the envelope and every Waste payload
docs/API_EXAMPLES.md      real request/ack/result/event examples
tests/                    node:test suites
```

## Changes from our initial plan (to follow Integration Pack v3.0)

- **Telegram bots → Integration Hub REST/JSON.** V3 forbids cross-team Telegram dependencies; Telegram can stay an optional UI.
- **Crew rounds instead of sensors.** B1 ingests container status sent by the crew (simulated), as in our plan.
- **Medical waste:** handled by a separate dedicated mock service with two approvals; never an ordinary truck.
- **Energy:** only synthetic *organic* intake at a mock facility; no burning or energy-production claim.

## Next steps (Task 2)

1. Get `HUB_URL`, the Waste API key, registry and fixture IDs from Management → run with `HUB_MODE=live`.
2. Phase 1 joint tests with **Transportation (R06)** and **Education (R24)**; save request/ack/result traces.
3. Phase 2 joint tests: Healthcare (R12), Energy (R17), Water (R21), Emergency (R26), Agriculture (R28).
4. Use the shared GIS IDs/geometry for the City Map; replace demo coordinates.
5. Improve B2 with a real image classifier and B3 with more history; add a simple login for crew/municipality pages.
