# API examples (captured from the running module)

Every example below is a real envelope produced or accepted by this module in `HUB_MODE=mock`
(`npm run examples`). Partner messages come from the simulated partners; field names follow
Shared Technical Reference v3.0 §6 exactly. All data is synthetic (`"simulated": true`).

## Local endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | `{"status":"ok","version":"3.0","time":...}` |
| POST | `/v1/webhook` | Hub push delivery (optional; polling is the baseline). 200 received, 400 invalid, 409 conflicting message_id |
| GET | `/api/state` | everything the dashboard shows |
| GET | `/api/activity?since=ID` | agent activity log |
| GET | `/api/messages?limit=N` | envelopes sent/received through the Hub |
| GET | `/api/tasks` | task lifecycle (requester and provider) |
| GET | `/api/relationships` | R-IDs, contracts, test status |
| POST | `/api/crew/readings` | `{bin_id, fill_pct, smoke}` (B1) |
| POST | `/api/reports` | `{description, lat, lon, photo_name?}` (B2) |
| POST | `/api/collection/plan` | B3 prioritize + B4 route request |
| POST | `/api/summary/publish` | `{zone_id, material}` R24 summary (B5) |
| POST | `/api/approvals` | `{kind, subject_id}` simulated Waste operator approval |
| GET | `/api/scenarios` / POST `/api/scenarios/{id}/run` | `{variant: "success"|"failure"}` |

## Hub messages

### IN · emergency.incident.status · event · R26

```json
{
  "schema_version": "3.0",
  "message_id": "3c22b084-893c-44b4-88f5-32f4805fcdc3",
  "message_type": "event",
  "source_module": "emergency",
  "source_agent_id": "emergency.crisis-coordination",
  "target_module": "waste",
  "correlation_id": "cd6b31e5-37cc-4a1b-a081-83987485337a",
  "timestamp": "2026-12-11T20:30:49+02:00",
  "simulated": true,
  "payload": {
    "report_id": "RPT-9A16E631",
    "incident_state": "responding",
    "collection_hold": true,
    "observed_at": "2026-12-11T20:30:49+02:00"
  },
  "relationship_id": "R26",
  "event_type": "emergency.incident.status",
  "incident_id": "INC-20261211-0001",
  "scenario_id": "SCN-bin-smoke"
}
```

### IN · emergency.report.review · task_ack (accepted) · R26

```json
{
  "schema_version": "3.0",
  "message_id": "91c1af97-3232-43ce-9117-d4781a3a7df0",
  "message_type": "task_ack",
  "source_module": "emergency",
  "source_agent_id": "emergency.intake-assessment",
  "target_module": "waste",
  "correlation_id": "cd6b31e5-37cc-4a1b-a081-83987485337a",
  "timestamp": "2026-12-11T20:30:48+02:00",
  "simulated": true,
  "payload": {
    "task_type": "emergency.report.review"
  },
  "relationship_id": "R26",
  "task_id": "77bd65d7-d4bd-4caa-bde0-2045e5d7881a",
  "incident_id": "INC-20261211-0001",
  "status": "accepted",
  "priority": "P2",
  "scenario_id": "SCN-bin-smoke"
}
```

### OUT · emergency.report.review · task_request · R26

```json
{
  "schema_version": "3.0",
  "message_id": "91686526-60ab-4fbd-8fe0-be59510e2795",
  "message_type": "task_request",
  "source_module": "waste",
  "source_agent_id": "waste.citizen-reports",
  "target_module": "emergency",
  "correlation_id": "cd6b31e5-37cc-4a1b-a081-83987485337a",
  "timestamp": "2026-12-11T20:30:48+02:00",
  "simulated": true,
  "payload": {
    "task_type": "emergency.report.review",
    "report_id": "RPT-9A16E631",
    "source_ref": "WASTE-REPORT-RPT-9A16E631",
    "category": "bin-smoke",
    "observed_at": "2026-12-11T20:30:48+02:00",
    "reliability": 0.8
  },
  "relationship_id": "R26",
  "task_id": "77bd65d7-d4bd-4caa-bde0-2045e5d7881a",
  "incident_id": "INC-20261211-0001",
  "priority": "P2",
  "scenario_id": "SCN-bin-smoke"
}
```

### IN · emergency.report.review · task_status (completed) · R26

```json
{
  "schema_version": "3.0",
  "message_id": "a2cfa158-2963-454b-9ad4-d8b7e5e5e035",
  "message_type": "task_status",
  "source_module": "emergency",
  "source_agent_id": "emergency.intake-assessment",
  "target_module": "waste",
  "correlation_id": "cd6b31e5-37cc-4a1b-a081-83987485337a",
  "timestamp": "2026-12-11T20:30:49+02:00",
  "simulated": true,
  "payload": {
    "task_type": "emergency.report.review",
    "report_id": "RPT-9A16E631",
    "incident_ref": "INC-20261211-0001",
    "report_state": "verified"
  },
  "relationship_id": "R26",
  "task_id": "77bd65d7-d4bd-4caa-bde0-2045e5d7881a",
  "incident_id": "INC-20261211-0001",
  "status": "completed",
  "priority": "P2",
  "scenario_id": "SCN-bin-smoke"
}
```

### IN · energy.residue.intake · task_ack (accepted) · R17

```json
{
  "schema_version": "3.0",
  "message_id": "16dada1b-d648-466e-bc0b-5168e442e7d4",
  "message_type": "task_ack",
  "source_module": "energy",
  "source_agent_id": "energy.energy-optimization",
  "target_module": "waste",
  "correlation_id": "99374ce1-0b78-41fb-975c-32a1329d06ed",
  "timestamp": "2026-12-11T20:30:58+02:00",
  "simulated": true,
  "payload": {
    "task_type": "energy.residue.intake"
  },
  "relationship_id": "R17",
  "task_id": "e241e228-b7a6-4041-9f26-7efad4866878",
  "status": "accepted",
  "scenario_id": "SCN-organic-intake"
}
```

### IN · energy.residue.intake · task_ack (rejected) · R17

```json
{
  "schema_version": "3.0",
  "message_id": "0da725a3-ae9f-4685-ad7e-738e92321982",
  "message_type": "task_ack",
  "source_module": "energy",
  "source_agent_id": "energy.energy-optimization",
  "target_module": "waste",
  "correlation_id": "0eda6e94-17f1-4b72-81c6-86729ddd9b86",
  "timestamp": "2026-12-11T20:31:00+02:00",
  "simulated": true,
  "payload": {
    "task_type": "energy.residue.intake",
    "reason_code": "INVALID_INPUT"
  },
  "relationship_id": "R17",
  "task_id": "a01270dc-095c-4c88-a276-c68bd63fb694",
  "status": "rejected",
  "scenario_id": "SCN-organic-intake"
}
```

### OUT · energy.residue.intake · task_request · R17

```json
{
  "schema_version": "3.0",
  "message_id": "38309b17-9cbe-4f82-8bd2-a8ac10030b73",
  "message_type": "task_request",
  "source_module": "waste",
  "source_agent_id": "waste.coordination",
  "target_module": "energy",
  "correlation_id": "99374ce1-0b78-41fb-975c-32a1329d06ed",
  "timestamp": "2026-12-11T20:30:58+02:00",
  "simulated": true,
  "payload": {
    "task_type": "energy.residue.intake",
    "load_id": "LOAD-DEMO-01",
    "material": "organic",
    "weight_kg": 30,
    "destination_facility_id": "INTAKE-DEMO-01",
    "approval_ref": "APR-B5-ORGANI-LOAD-DEMO-01"
  },
  "relationship_id": "R17",
  "task_id": "e241e228-b7a6-4041-9f26-7efad4866878",
  "scenario_id": "SCN-organic-intake"
}
```

### IN · energy.residue.intake · task_status (completed) · R17

```json
{
  "schema_version": "3.0",
  "message_id": "391f817e-13cf-4602-8fdb-9c2e2c44745d",
  "message_type": "task_status",
  "source_module": "energy",
  "source_agent_id": "energy.energy-optimization",
  "target_module": "waste",
  "correlation_id": "99374ce1-0b78-41fb-975c-32a1329d06ed",
  "timestamp": "2026-12-11T20:30:59+02:00",
  "simulated": true,
  "payload": {
    "task_type": "energy.residue.intake",
    "load_id": "LOAD-DEMO-01",
    "accepted_weight_kg": 30,
    "intake_state": "simulated_accepted",
    "facility_id": "INTAKE-DEMO-01",
    "source_ref": "FIX-INTAKE-01"
  },
  "relationship_id": "R17",
  "task_id": "e241e228-b7a6-4041-9f26-7efad4866878",
  "status": "completed",
  "scenario_id": "SCN-organic-intake"
}
```

### IN · healthcare.medical_waste.ready · event · R12

```json
{
  "schema_version": "3.0",
  "message_id": "0a584b1a-1291-4de9-8ac7-d1654b1595e0",
  "message_type": "event",
  "source_module": "healthcare",
  "source_agent_id": "healthcare.preparation-handover",
  "target_module": "waste",
  "correlation_id": "3501bfd6-54eb-4f88-b8f3-990f09d07660",
  "timestamp": "2026-12-11T20:30:56+02:00",
  "simulated": true,
  "payload": {
    "pickup_id": "PICKUP-DEMO-01",
    "facility_id": "FAC-DEMO-01",
    "waste_type": "sealed_fictional",
    "quantity_kg": 10,
    "containers_count": 2,
    "ready_at": "2026-12-11T20:30:56+02:00",
    "approval_ref": "APR-H5-DEMO-01",
    "source_ref": "FIX-MEDWASTE-01"
  },
  "relationship_id": "R12",
  "event_type": "healthcare.medical_waste.ready",
  "scenario_id": "SCN-medical-waste"
}
```

### IN · transportation.road.closed · event · R06

```json
{
  "schema_version": "3.0",
  "message_id": "abfdee6a-6cf8-4118-acba-cabf0590dcfe",
  "message_type": "event",
  "source_module": "transportation",
  "source_agent_id": "transportation.road-status",
  "target_module": "waste",
  "correlation_id": "37e43148-29d8-476c-a1e3-12fa9fbe211d",
  "timestamp": "2026-12-11T20:30:38+02:00",
  "simulated": true,
  "payload": {
    "segment_id": "SEG-DEMO-01",
    "effective_from": "2026-12-11T20:30:38+02:00",
    "road_state_version": 2,
    "approval_ref": "APR-T2-2",
    "effective_until": "2026-12-11T22:30:38+02:00"
  },
  "relationship_id": "R06",
  "event_type": "transportation.road.closed",
  "scenario_id": "SCN-waste-market"
}
```

### IN · transportation.road.reopened · event · R06

```json
{
  "schema_version": "3.0",
  "message_id": "7a708435-05e2-4bf8-acdc-489d659888ac",
  "message_type": "event",
  "source_module": "transportation",
  "source_agent_id": "transportation.road-status",
  "target_module": "waste",
  "correlation_id": "cae99836-474b-400b-b2dd-6cfc89652d86",
  "timestamp": "2026-12-11T20:30:44+02:00",
  "simulated": true,
  "payload": {
    "segment_id": "SEG-DEMO-01",
    "effective_from": "2026-12-11T20:30:44+02:00",
    "road_state_version": 5,
    "approval_ref": "APR-T2-5"
  },
  "relationship_id": "R06",
  "event_type": "transportation.road.reopened",
  "scenario_id": "SCN-water-road-01"
}
```

### IN · transportation.route.plan · task_ack (accepted) · R06

```json
{
  "schema_version": "3.0",
  "message_id": "541a8245-a340-4058-85c0-00074cb97d87",
  "message_type": "task_ack",
  "source_module": "transportation",
  "source_agent_id": "transportation.transportation-coordination",
  "target_module": "waste",
  "correlation_id": "37e43148-29d8-476c-a1e3-12fa9fbe211d",
  "timestamp": "2026-12-11T20:30:39+02:00",
  "simulated": true,
  "payload": {
    "task_type": "transportation.route.plan"
  },
  "relationship_id": "R06",
  "task_id": "927bba92-0e2a-480b-a5e4-0eb6f5e71285",
  "status": "accepted",
  "scenario_id": "SCN-waste-market"
}
```

### OUT · transportation.route.plan · task_request · R06

```json
{
  "schema_version": "3.0",
  "message_id": "37deb741-0fc3-4c96-a1ef-301a7555fda7",
  "message_type": "task_request",
  "source_module": "waste",
  "source_agent_id": "waste.route-planning",
  "target_module": "transportation",
  "correlation_id": "37e43148-29d8-476c-a1e3-12fa9fbe211d",
  "timestamp": "2026-12-11T20:30:38+02:00",
  "simulated": true,
  "payload": {
    "task_type": "transportation.route.plan",
    "origin": {
      "lat": 31.545,
      "lon": 35.085
    },
    "destination": {
      "lat": 31.545,
      "lon": 35.085
    },
    "mode": "collection",
    "purpose": "waste collection: 3 containers",
    "stops": [
      {
        "stop_id": "BIN-DEMO-01",
        "lat": 31.53,
        "lon": 35.1
      },
      {
        "stop_id": "BIN-DEMO-03",
        "lat": 31.5294,
        "lon": 35.0986
      },
      {
        "stop_id": "BIN-DEMO-04",
        "lat": 31.5317,
        "lon": 35.0972
      }
    ],
    "vehicle_capacity_kg": 600,
    "avoid_segment_ids": [
      "SEG-DEMO-01"
    ]
  },
  "relationship_id": "R06",
  "task_id": "927bba92-0e2a-480b-a5e4-0eb6f5e71285",
  "scenario_id": "SCN-waste-market"
}
```

### IN · transportation.route.plan · task_status (completed) · R06

```json
{
  "schema_version": "3.0",
  "message_id": "f7a672eb-5a42-4d63-9af8-66048085e657",
  "message_type": "task_status",
  "source_module": "transportation",
  "source_agent_id": "transportation.transportation-coordination",
  "target_module": "waste",
  "correlation_id": "37e43148-29d8-476c-a1e3-12fa9fbe211d",
  "timestamp": "2026-12-11T20:30:40+02:00",
  "simulated": true,
  "payload": {
    "task_type": "transportation.route.plan",
    "route_id": "ROUTE-927BBA92",
    "geometry": {
      "type": "LineString",
      "coordinates": [
        [
          35.085,
          31.545
        ],
        [
          35.0972,
          31.5317
        ],
        [
          35.0986,
          31.5294
        ],
        [
          35.1,
          31.53
        ],
        [
          35.085,
          31.545
        ]
      ]
    },
    "eta_s": 901,
    "road_state_version": 2,
    "valid_until": "2026-12-11T20:45:40+02:00",
    "ordered_stop_ids": [
      "BIN-DEMO-04",
      "BIN-DEMO-03",
      "BIN-DEMO-01"
    ]
  },
  "relationship_id": "R06",
  "task_id": "927bba92-0e2a-480b-a5e4-0eb6f5e71285",
  "status": "completed",
  "scenario_id": "SCN-waste-market"
}
```

### IN · transportation.traffic.updated · event · R06

```json
{
  "schema_version": "3.0",
  "message_id": "0bad006e-6068-4a7a-80f3-f0dc64f009e6",
  "message_type": "event",
  "source_module": "transportation",
  "source_agent_id": "transportation.traffic-monitoring",
  "target_module": "waste",
  "correlation_id": "37e43148-29d8-476c-a1e3-12fa9fbe211d",
  "timestamp": "2026-12-11T20:30:38+02:00",
  "simulated": true,
  "payload": {
    "segment_id": "SEG-DEMO-01",
    "congestion_state": "high",
    "observed_at": "2026-12-11T20:30:38+02:00",
    "valid_until": "2026-12-11T20:45:38+02:00",
    "road_state_version": 1
  },
  "relationship_id": "R06",
  "event_type": "transportation.traffic.updated",
  "scenario_id": "SCN-waste-market"
}
```

### OUT · waste.collection.summary · event · R24

```json
{
  "schema_version": "3.0",
  "message_id": "5dd45988-3da1-463c-bff1-bd02d7c892b1",
  "message_type": "event",
  "source_module": "waste",
  "source_agent_id": "waste.coordination",
  "target_module": "education",
  "correlation_id": "9c1f2323-b9ed-4a1f-95f9-e960b14dc990",
  "timestamp": "2026-12-11T20:30:48+02:00",
  "simulated": true,
  "payload": {
    "dataset_id": "WASTE-DEMO-01",
    "zone_id": "ZONE-DEMO-01",
    "material": "organic",
    "weight_kg": 40,
    "window_start": "2026-12-04T09:00:00+02:00",
    "window_end": "2026-12-04T10:00:00+02:00",
    "source_ref": "FIX-LEARN-01",
    "data_kind": "observed"
  },
  "relationship_id": "R24",
  "event_type": "waste.collection.summary",
  "scenario_id": "SCN-waste-learning"
}
```

### OUT · waste.fleet.position · event

```json
{
  "schema_version": "3.0",
  "message_id": "6571ee4f-1a8a-47a5-a772-327983f9faf5",
  "message_type": "event",
  "source_module": "waste",
  "source_agent_id": "waste.route-planning",
  "target_module": "platform",
  "correlation_id": "37e43148-29d8-476c-a1e3-12fa9fbe211d",
  "timestamp": "2026-12-11T20:30:40+02:00",
  "simulated": true,
  "payload": {
    "object_id": "TRUCK-DEMO-01",
    "sequence": 1,
    "observed_at": "2026-12-11T20:30:40+02:00",
    "status": "en_route",
    "route_id": "ROUTE-927BBA92"
  },
  "event_type": "waste.fleet.position",
  "scenario_id": "SCN-waste-market",
  "location": {
    "lat": 31.545,
    "lon": 35.085
  }
}
```

### OUT · waste.fleet.summary · event · R06

```json
{
  "schema_version": "3.0",
  "message_id": "376f0800-de62-4112-8647-b43208ebc7c0",
  "message_type": "event",
  "source_module": "waste",
  "source_agent_id": "waste.route-planning",
  "target_module": "transportation",
  "correlation_id": "37e43148-29d8-476c-a1e3-12fa9fbe211d",
  "timestamp": "2026-12-11T20:30:40+02:00",
  "simulated": true,
  "payload": {
    "object_id": "TRUCK-DEMO-01",
    "sequence": 1,
    "observed_at": "2026-12-11T20:30:40+02:00",
    "status": "en_route",
    "route_id": "ROUTE-927BBA92"
  },
  "relationship_id": "R06",
  "event_type": "waste.fleet.summary",
  "scenario_id": "SCN-waste-market",
  "location": {
    "lat": 31.545,
    "lon": 35.085
  }
}
```

### OUT · waste.medical_waste.collect · task_ack (accepted) · R12

```json
{
  "schema_version": "3.0",
  "message_id": "1f14d56d-7547-47b6-b8e0-91b254a0530a",
  "message_type": "task_ack",
  "source_module": "waste",
  "source_agent_id": "waste.coordination",
  "target_module": "healthcare",
  "correlation_id": "3501bfd6-54eb-4f88-b8f3-990f09d07660",
  "timestamp": "2026-12-11T20:30:57+02:00",
  "simulated": true,
  "payload": {
    "task_type": "waste.medical_waste.collect"
  },
  "relationship_id": "R12",
  "task_id": "72ee9bad-877d-4364-b88b-607b401ad985",
  "status": "accepted",
  "priority": "P2",
  "scenario_id": "SCN-medical-waste"
}
```

### OUT · waste.medical_waste.collect · task_ack (rejected) · R12

```json
{
  "schema_version": "3.0",
  "message_id": "ba801381-040d-44c4-8fe4-a94ea17a9179",
  "message_type": "task_ack",
  "source_module": "waste",
  "source_agent_id": "waste.coordination",
  "target_module": "healthcare",
  "correlation_id": "9107849a-a225-43b5-8f31-5d34a3af08be",
  "timestamp": "2026-12-11T20:30:57+02:00",
  "simulated": true,
  "payload": {
    "task_type": "waste.medical_waste.collect",
    "reason_code": "APPROVAL_REQUIRED"
  },
  "relationship_id": "R12",
  "task_id": "e8e61b7b-a4a1-4ee3-b931-ddab58708686",
  "status": "rejected",
  "priority": "P2",
  "scenario_id": "SCN-medical-waste"
}
```

### IN · waste.medical_waste.collect · task_request · R12

```json
{
  "schema_version": "3.0",
  "message_id": "12413f85-4c0b-4e1c-8a2c-65eb5f517654",
  "message_type": "task_request",
  "source_module": "healthcare",
  "source_agent_id": "healthcare.preparation-handover",
  "target_module": "waste",
  "correlation_id": "3501bfd6-54eb-4f88-b8f3-990f09d07660",
  "timestamp": "2026-12-11T20:30:57+02:00",
  "simulated": true,
  "payload": {
    "task_type": "waste.medical_waste.collect",
    "pickup_id": "PICKUP-DEMO-01",
    "facility_id": "FAC-DEMO-01",
    "approval_ref": "APR-H5-DEMO-01"
  },
  "relationship_id": "R12",
  "task_id": "72ee9bad-877d-4364-b88b-607b401ad985",
  "priority": "P2",
  "scenario_id": "SCN-medical-waste"
}
```

### OUT · waste.medical_waste.collect · task_status (completed) · R12

```json
{
  "schema_version": "3.0",
  "message_id": "e44381bc-6e01-4072-ac93-9176b59b710e",
  "message_type": "task_status",
  "source_module": "waste",
  "source_agent_id": "waste.coordination",
  "target_module": "healthcare",
  "correlation_id": "3501bfd6-54eb-4f88-b8f3-990f09d07660",
  "timestamp": "2026-12-11T20:30:57+02:00",
  "simulated": true,
  "payload": {
    "task_type": "waste.medical_waste.collect",
    "pickup_id": "PICKUP-DEMO-01",
    "collection_ref": "MWC-PICKUP-DEMO-01",
    "collection_state": "simulated_scheduled",
    "approved_at": "2026-12-11T20:30:56+02:00",
    "source_ref": "FIX-MEDWASTE-01"
  },
  "relationship_id": "R12",
  "task_id": "72ee9bad-877d-4364-b88b-607b401ad985",
  "status": "completed",
  "priority": "P2",
  "scenario_id": "SCN-medical-waste"
}
```

### OUT · waste.residue.pickup · task_ack (accepted) · R28

```json
{
  "schema_version": "3.0",
  "message_id": "bd51f8ec-c0c2-41ed-a250-901493d973c7",
  "message_type": "task_ack",
  "source_module": "waste",
  "source_agent_id": "waste.coordination",
  "target_module": "agriculture",
  "correlation_id": "99374ce1-0b78-41fb-975c-32a1329d06ed",
  "timestamp": "2026-12-11T20:30:58+02:00",
  "simulated": true,
  "payload": {
    "task_type": "waste.residue.pickup"
  },
  "relationship_id": "R28",
  "task_id": "fd12da19-58f7-4bee-ab30-b9dd850a2812",
  "status": "accepted",
  "scenario_id": "SCN-organic-intake"
}
```

### OUT · waste.residue.pickup · task_ack (rejected) · R28

```json
{
  "schema_version": "3.0",
  "message_id": "239f9061-da68-432c-8cea-4acc7ef222ef",
  "message_type": "task_ack",
  "source_module": "waste",
  "source_agent_id": "waste.coordination",
  "target_module": "agriculture",
  "correlation_id": "0eda6e94-17f1-4b72-81c6-86729ddd9b86",
  "timestamp": "2026-12-11T20:30:59+02:00",
  "simulated": true,
  "payload": {
    "task_type": "waste.residue.pickup",
    "reason_code": "INVALID_INPUT"
  },
  "relationship_id": "R28",
  "task_id": "f8f1863d-1291-4906-bd6b-cea0518a6cfc",
  "status": "rejected",
  "scenario_id": "SCN-organic-intake"
}
```

### IN · waste.residue.pickup · task_request · R28

```json
{
  "schema_version": "3.0",
  "message_id": "f459ae24-1360-4f00-b5d0-8fee74dcae85",
  "message_type": "task_request",
  "source_module": "agriculture",
  "source_agent_id": "agriculture.harvest-distribution",
  "target_module": "waste",
  "correlation_id": "99374ce1-0b78-41fb-975c-32a1329d06ed",
  "timestamp": "2026-12-11T20:30:58+02:00",
  "simulated": true,
  "payload": {
    "task_type": "waste.residue.pickup",
    "pickup_id": "PICKUP-ORG-01",
    "material": "organic",
    "weight_kg": 30,
    "pickup_point": {
      "lat": 31.5205,
      "lon": 35.1102
    },
    "window_start": "2026-12-11T21:30:58+02:00",
    "window_end": "2026-12-11T23:30:58+02:00"
  },
  "relationship_id": "R28",
  "task_id": "fd12da19-58f7-4bee-ab30-b9dd850a2812",
  "scenario_id": "SCN-organic-intake"
}
```

### OUT · waste.residue.pickup · task_status (completed) · R28

```json
{
  "schema_version": "3.0",
  "message_id": "c33e8750-7f0f-45cd-a25d-f519c57f674d",
  "message_type": "task_status",
  "source_module": "waste",
  "source_agent_id": "waste.coordination",
  "target_module": "agriculture",
  "correlation_id": "99374ce1-0b78-41fb-975c-32a1329d06ed",
  "timestamp": "2026-12-11T20:30:58+02:00",
  "simulated": true,
  "payload": {
    "task_type": "waste.residue.pickup",
    "pickup_id": "PICKUP-ORG-01",
    "accepted_weight_kg": 30,
    "pickup_window_start": "2026-12-11T21:30:58+02:00",
    "pickup_window_end": "2026-12-11T23:30:58+02:00"
  },
  "relationship_id": "R28",
  "task_id": "fd12da19-58f7-4bee-ab30-b9dd850a2812",
  "status": "completed",
  "scenario_id": "SCN-organic-intake"
}
```

### IN · water.report.review · task_ack (accepted) · R21

```json
{
  "schema_version": "3.0",
  "message_id": "d2d8f31d-bbf3-4119-94b3-e8b3f1a066cf",
  "message_type": "task_ack",
  "source_module": "water",
  "source_agent_id": "water.citizen-support",
  "target_module": "waste",
  "correlation_id": "8d3aa1ba-3725-478f-9bd7-38effbff6a1c",
  "timestamp": "2026-12-11T20:30:55+02:00",
  "simulated": true,
  "payload": {
    "task_type": "water.report.review"
  },
  "relationship_id": "R21",
  "task_id": "c818c46d-449f-4ad1-99bf-e43375140d4b",
  "status": "accepted",
  "scenario_id": "SCN-drain-report"
}
```

### OUT · water.report.review · task_request · R21

```json
{
  "schema_version": "3.0",
  "message_id": "e86ae3e1-3b8e-4843-ac9c-228092ae339e",
  "message_type": "task_request",
  "source_module": "waste",
  "source_agent_id": "waste.citizen-reports",
  "target_module": "water",
  "correlation_id": "8d3aa1ba-3725-478f-9bd7-38effbff6a1c",
  "timestamp": "2026-12-11T20:30:54+02:00",
  "simulated": true,
  "payload": {
    "task_type": "water.report.review",
    "report_id": "RPT-E84F61EA",
    "source_ref": "WASTE-REPORT-RPT-E84F61EA",
    "category": "drain-blocked",
    "observed_at": "2026-12-11T20:30:54+02:00",
    "zone_id": "ZONE-DEMO-02"
  },
  "relationship_id": "R21",
  "task_id": "c818c46d-449f-4ad1-99bf-e43375140d4b",
  "scenario_id": "SCN-drain-report"
}
```

### IN · water.report.review · task_status (completed) · R21

```json
{
  "schema_version": "3.0",
  "message_id": "262ba478-b9a9-4c92-9f8a-c8355590944e",
  "message_type": "task_status",
  "source_module": "water",
  "source_agent_id": "water.citizen-support",
  "target_module": "waste",
  "correlation_id": "8d3aa1ba-3725-478f-9bd7-38effbff6a1c",
  "timestamp": "2026-12-11T20:30:55+02:00",
  "simulated": true,
  "payload": {
    "task_type": "water.report.review",
    "report_id": "RPT-E84F61EA",
    "report_state": "verified",
    "reason_code": "OK"
  },
  "relationship_id": "R21",
  "task_id": "c818c46d-449f-4ad1-99bf-e43375140d4b",
  "status": "completed",
  "scenario_id": "SCN-drain-report"
}
```

### OUT · agent_activity (to platform)

```json
{
  "schema_version": "3.0",
  "message_id": "2184b566-ef0b-45bd-9dd1-93b2a20df0cc",
  "message_type": "agent_activity",
  "source_module": "waste",
  "source_agent_id": "waste.prediction",
  "target_module": "platform",
  "correlation_id": "a69bf6c0-1da3-40c5-a549-79dc7d76b988",
  "timestamp": "2026-12-11T20:31:00+02:00",
  "simulated": true,
  "payload": {
    "action": "forecast",
    "summary": "forecasting fill for all containers (horizon 4 h)"
  },
  "status": "active",
  "scenario_id": "SCN-waste-market"
}
```

