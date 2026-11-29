# Day 3 — MongoDB schema and indexes: collaborative travel planner

The design has two collections: `trips` (one saved trip plus its small, access-control-oriented collaborator list) and `itineraryItems` (the independently editable, potentially unbounded itinerary entries).

## Relationship strategy

`itineraryItems.tripId` references `trips._id`; the itinerary is deliberately **not** embedded in `trips`. Collaborators can make many edits and a long trip can acquire many items, so putting all items inside the parent would make each edit rewrite a growing trip document and risk MongoDB's 16 MiB document limit. The service loads a trip first to authorize the requester, then queries its items by `tripId`.

The bounded `collaborators` array is embedded in `trips`, including the owner with role `owner`. That is purposeful denormalization: the one document needed for authorization also answers “which saved trips can this user see?” without a join. The database validator requires the owner to be listed and prevents duplicate collaborator IDs. Cross-collection checks—such as confirming that `createdBy` is still an editor—belong in the application/service transaction because a MongoDB collection validator cannot enforce a foreign key.

## Validation

Both collections use `validationLevel: "strict"` and `validationAction: "error"`, so invalid inserts and updates are rejected. `$jsonSchema` enforces BSON types, required fields, bounded text, valid roles/item kinds, and nested location/collaborator shapes. `$expr` additionally enforces:

- `trips.startDate < trips.endDate`
- the trip owner occurs in `collaborators.userId`
- collaborator IDs are unique
- `itineraryItems.startsAt < itineraryItems.endsAt`

Dates and IDs are BSON `Date` and `ObjectId` values in the driver, not strings.

## Indexes and trade-offs

| Index | Query it improves | Why it fits | Trade-off |
| --- | --- | --- | --- |
| `trips_by_collaborator_recently_updated`: `{ "collaborators.userId": 1, updatedAt: -1 }` | `db.trips.find({ "collaborators.userId": userId }).sort({ updatedAt: -1 })` for a user's saved-trips screen | Finds the user's membership entries and yields recent trips in display order. It is a compound multikey index because `collaborators` is an array, but only that one indexed field is an array. | Every collaborator adds an index key; changing membership or `updatedAt` makes writes more expensive and increases RAM/disk use. Keep the collaborator array bounded. |
| `itinerary_by_trip_chronological`: `{ tripId: 1, startsAt: 1, _id: 1 }` | `db.itineraryItems.find({ tripId }).sort({ startsAt: 1, _id: 1 })` for a chronological itinerary, including stable cursor pagination | An equality match on the leading `tripId` narrows to one trip, and the remaining keys provide chronological order with `_id` as a deterministic tie-breaker. | Adds an index entry per itinerary item and slows inserts/time edits. It does not help a cross-trip “all activities this week” query; add that only after measuring a real need. |

## Run it

Install dependencies and run the automated structural test:

```bash
npm install
npm run test:day3
```

Run the commands from the `day-03-mongodb` directory. The captured four-pass output is in [`evidence/day-3-test-output.txt`](evidence/day-3-test-output.txt). The tests check the definitions and simulate database calls; they do not test MongoDB's actual validation or query plans.

Apply the actual validators and indexes to a development database (reruns update validators with `collMod` and keep indexes idempotent):

```bash
MONGODB_URI='mongodb://127.0.0.1:27017' MONGODB_DB='travel_planner_day3' npm run schema:apply
```

The test uses a fake `Db` only to verify the driver commands without requiring a local MongoDB instance. The production script uses the official Node.js driver and applies the same exported definitions to MongoDB.
