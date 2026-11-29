import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyTravelPlannerSchema,
  ITINERARY_ITEMS_COLLECTION,
  TRIPS_COLLECTION,
  travelPlannerCollections
} from '../src/travel-planner-schema.js';

function fakeDb() {
  const existing = new Set();
  const created = [];
  const modified = [];
  const indexes = new Map();

  return {
    created,
    modified,
    indexes,
    listCollections({ name }) {
      return { toArray: async () => existing.has(name) ? [{ name }] : [] };
    },
    async createCollection(name, options) {
      existing.add(name);
      created.push({ name, options });
    },
    async command(command) {
      modified.push(command);
    },
    collection(name) {
      return {
        async createIndexes(definitions) {
          indexes.set(name, definitions);
          return definitions.map(({ name: indexName }) => indexName);
        }
      };
    }
  };
}

test('declares exactly two related travel-planner collections', () => {
  assert.deepEqual(travelPlannerCollections.map(({ name }) => name), [TRIPS_COLLECTION, ITINERARY_ITEMS_COLLECTION]);
  assert.equal(travelPlannerCollections.flatMap(({ indexes }) => indexes).length, 2);
});

test('makes trip writes strict and requires the owner to be a collaborator', () => {
  const trips = travelPlannerCollections.find(({ name }) => name === TRIPS_COLLECTION);
  assert.equal(trips.options.validationLevel, 'strict');
  assert.equal(trips.options.validationAction, 'error');
  assert.deepEqual(trips.options.validator.$and[1], { $expr: { $lt: ['$startDate', '$endDate'] } });
  assert.deepEqual(trips.options.validator.$and[2], { $expr: { $in: ['$ownerId', '$collaborators.userId'] } });
});

test('rejects an itinerary shape whose end time is not after its start time', () => {
  const itinerary = travelPlannerCollections.find(({ name }) => name === ITINERARY_ITEMS_COLLECTION);
  assert.deepEqual(itinerary.options.validator.$and[1], { $expr: { $lt: ['$startsAt', '$endsAt'] } });
  assert.deepEqual(
    itinerary.options.validator.$and[0].$jsonSchema.required,
    ['tripId', 'title', 'kind', 'startsAt', 'endsAt', 'location', 'createdBy', 'createdAt', 'updatedAt']
  );
});

test('applies validators and the collaboration plus chronological indexes', async () => {
  const db = fakeDb();
  const firstApply = await applyTravelPlannerSchema(db);

  assert.deepEqual(firstApply, [
    {
      collection: TRIPS_COLLECTION,
      action: 'created',
      indexes: ['trips_by_collaborator_recently_updated']
    },
    {
      collection: ITINERARY_ITEMS_COLLECTION,
      action: 'created',
      indexes: ['itinerary_by_trip_chronological']
    }
  ]);
  assert.deepEqual(db.indexes.get(TRIPS_COLLECTION)[0].key, { 'collaborators.userId': 1, updatedAt: -1 });
  assert.deepEqual(db.indexes.get(ITINERARY_ITEMS_COLLECTION)[0].key, { tripId: 1, startsAt: 1, _id: 1 });

  const secondApply = await applyTravelPlannerSchema(db);
  assert.equal(secondApply[0].action, 'validator updated');
  assert.equal(secondApply[1].action, 'validator updated');
  assert.equal(db.modified.length, 2);
});
