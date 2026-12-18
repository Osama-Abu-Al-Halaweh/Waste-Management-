# Integration handoff — Waste Management (`module_id: waste`)

For the Management / Integration team. Contract source: Shared Technical Reference v3.0 and the Waste sector guide.

## Module

| | |
|---|---|
| Release | `v2.2.0` (code commit `48c9bf6`) |
| Start | `node server.js` (Node ≥ 22.13, no install) · port `4007` (`PORT`) |
| Health | `GET /health` → `{"status":"ok","version":"3.0","time":"…"}` |
| Push delivery (optional) | `POST /v1/webhook` with one envelope · header `X-API-Key: <WEBHOOK_KEY>` if set · `200` received / duplicate, `400` invalid, `409` conflicting `message_id` |
| Pull delivery (baseline) | the adapter polls `GET {HUB_URL}/v1/events?since=<cursor>` every 1.5 s and saves the cursor after each batch |
| Outgoing | `POST {HUB_URL}/v1/events` (one envelope) · `POST {HUB_URL}/v1/incidents` (bin smoke) · `POST {HUB_URL}/v1/agents` (registration) · header `X-API-Key: <HUB_API_KEY>` |

### Configuration (`.env`)

```
HUB_MODE=live
HUB_URL=https://<hub>
HUB_API_KEY=<waste module key>
WEBHOOK_KEY=<optional>
ENABLED_RIDS=R06,R24            # only the directions Management has enabled; others → local 503 SERVICE_UNAVAILABLE
```

## Agents registered at startup

`waste.bin-monitoring` (B1) · `waste.citizen-reports` (B2) · `waste.prediction` (B3) · `waste.route-planning` (B4) · `waste.coordination` (B5)

## Contracts

| R ID | Direction | Contract | Kind | Our role |
|---|---|---|---|---|
| R06 | B4 → T5 | `transportation.route.plan` | task | requester (expects ack + `completed` with `route_id, geometry, eta_s, road_state_version, valid_until, ordered_stop_ids`) |
| R06 | T2 → B4 | `transportation.road.closed` / `transportation.road.reopened` | event | consumer (replans on higher `road_state_version`, ignores older) |
| R06 | T1 → B4 | `transportation.traffic.updated` | event | consumer (ignores expired `valid_until`) |
| R06 | B4 → T5 | `waste.fleet.summary` | event | publisher (Phase 2) |
| R24 | B5 → ED1 | `waste.collection.summary` | event | publisher |
| R12 | H5 → B5 | `healthcare.medical_waste.ready` | event | consumer |
| R12 | H5 → B5 | `waste.medical_waste.collect` | task | **provider** (ack + `completed` `simulated_scheduled`, or `rejected` `APPROVAL_REQUIRED` / `INSUFFICIENT_CAPACITY` / `INVALID_INPUT`) |
| R17 | B5 → E5 | `energy.residue.intake` | task | requester |
| R21 | B2 → W5 | `water.report.review` | task | requester |
| R26 | B2 → C1 | `emergency.report.review` | task | requester |
| R26 | C3 → B5 | `emergency.incident.status` | event | consumer (hold until `closed` and `collection_hold=false`) |
| R28 | A5 → B5 | `waste.residue.pickup` | task | **provider** (organic only, 50 kg mock capacity) |
| – | B4 → platform | `waste.fleet.position` | event | publisher, every 2 s while moving, `location` included |
| – | all → platform | `agent_activity` | activity | publisher |

Exact fields: [`schemas/waste.payloads.v3.0.json`](../schemas/waste.payloads.v3.0.json) · examples: [`API_EXAMPLES.md`](API_EXAMPLES.md).

## What we need from Management

1. `HUB_URL`, the Waste API key, and the list of enabled relationships.
2. Shared fixture and GIS IDs (we use `ZONE-DEMO-01`, `SEG-DEMO-01`, `BIN-DEMO-01/02`, `TRUCK-DEMO-01`, `FIX-MEDWASTE-01`, `FIX-INTAKE-01`, `FIX-LEARN-01` as in the V3 examples).
3. A time slot for each joint test below.

## Joint tests (status)

| R ID | Scenario | Acceptance | Status |
|---|---|---|---|
| R06 | SCN-waste-market, SCN-water-road-01 | every stop once; closures excluded; stale truck position ignored | NOT TESTED with partner (mock ✅) |
| R24 | SCN-waste-learning | 55 − 40 = 15 kg, 37.5 %; mismatched material rejected | NOT TESTED with partner (mock ✅) |
| R12 | SCN-medical-waste | approved fixture accepted; unapproved / no capacity rejected; no ordinary truck | NOT TESTED with partner (mock ✅) |
| R17 | SCN-organic-intake | 30 kg organic within 50 kg accepted; mixed/medical/over-capacity rejected | NOT TESTED with partner (mock ✅) |
| R21 | SCN-drain-report | verified or rejected on evidence; no contamination inferred | NOT TESTED with partner (mock ✅) |
| R26 | SCN-bin-smoke | hold while unresolved; release only after confirmed safe status | NOT TESTED with partner (mock ✅) |
| R28 | SCN-organic-intake | organic within capacity accepted; unsupported/over-capacity rejected | NOT TESTED with partner (mock ✅) |

During a joint test, the *Integration* tab shows every envelope sent and received (click for JSON) and the task
lifecycle; `GET /api/messages` and `GET /api/tasks` return the same data for the trace files.
