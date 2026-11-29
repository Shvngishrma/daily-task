/**
 * MongoDB collection definitions for a collaborative travel itinerary planner.
 *
 * The driver treats these as MongoDB commands: ObjectIds and Dates are supplied
 * by callers as BSON values, not as string stand-ins.
 */
export const TRIPS_COLLECTION = 'trips';
export const ITINERARY_ITEMS_COLLECTION = 'itineraryItems';

const collaboratorSchema = {
  bsonType: 'object',
  required: ['userId', 'role', 'addedAt'],
  additionalProperties: false,
  properties: {
    userId: { bsonType: 'objectId', description: 'A collaborator must be a MongoDB ObjectId.' },
    role: { enum: ['owner', 'editor', 'viewer'], description: 'Controls whether this person can edit the trip.' },
    addedAt: { bsonType: 'date' }
  }
};

const locationSchema = {
  bsonType: 'object',
  required: ['name'],
  additionalProperties: false,
  properties: {
    name: { bsonType: 'string', minLength: 1, maxLength: 160 },
    city: { bsonType: 'string', minLength: 1, maxLength: 100 },
    country: { bsonType: 'string', minLength: 2, maxLength: 100 },
    address: { bsonType: 'string', minLength: 1, maxLength: 300 }
  }
};

export const travelPlannerCollections = Object.freeze([
  {
    name: TRIPS_COLLECTION,
    options: {
      validationLevel: 'strict',
      validationAction: 'error',
      validator: {
        $and: [
          {
            $jsonSchema: {
              bsonType: 'object',
              required: ['ownerId', 'title', 'startDate', 'endDate', 'timezone', 'collaborators', 'createdAt', 'updatedAt'],
              properties: {
                ownerId: { bsonType: 'objectId' },
                title: { bsonType: 'string', minLength: 1, maxLength: 120 },
                startDate: { bsonType: 'date' },
                endDate: { bsonType: 'date' },
                timezone: {
                  bsonType: 'string',
                  pattern: '^[A-Za-z]+(?:/[A-Za-z_+\\-]+)+$',
                  description: 'Use an IANA timezone such as Asia/Kolkata.'
                },
                collaborators: {
                  bsonType: 'array',
                  minItems: 1,
                  items: collaboratorSchema
                },
                createdAt: { bsonType: 'date' },
                updatedAt: { bsonType: 'date' }
              }
            }
          },
          { $expr: { $lt: ['$startDate', '$endDate'] } },
          { $expr: { $in: ['$ownerId', '$collaborators.userId'] } },
          {
            $expr: {
              $eq: [
                { $size: '$collaborators' },
                { $size: { $setUnion: ['$collaborators.userId', []] } }
              ]
            }
          }
        ]
      }
    },
    indexes: [
      {
        key: { 'collaborators.userId': 1, updatedAt: -1 },
        name: 'trips_by_collaborator_recently_updated'
      }
    ]
  },
  {
    name: ITINERARY_ITEMS_COLLECTION,
    options: {
      validationLevel: 'strict',
      validationAction: 'error',
      validator: {
        $and: [
          {
            $jsonSchema: {
              bsonType: 'object',
              required: ['tripId', 'title', 'kind', 'startsAt', 'endsAt', 'location', 'createdBy', 'createdAt', 'updatedAt'],
              properties: {
                tripId: { bsonType: 'objectId', description: 'References trips._id.' },
                title: { bsonType: 'string', minLength: 1, maxLength: 160 },
                kind: { enum: ['transport', 'stay', 'activity', 'meal', 'other'] },
                startsAt: { bsonType: 'date' },
                endsAt: { bsonType: 'date' },
                location: locationSchema,
                notes: { bsonType: 'string', maxLength: 4_000 },
                createdBy: { bsonType: 'objectId' },
                createdAt: { bsonType: 'date' },
                updatedAt: { bsonType: 'date' }
              }
            }
          },
          { $expr: { $lt: ['$startsAt', '$endsAt'] } }
        ]
      }
    },
    indexes: [
      {
        key: { tripId: 1, startsAt: 1, _id: 1 },
        name: 'itinerary_by_trip_chronological'
      }
    ]
  }
]);

/**
 * Creates new collections or upgrades the validator on existing ones, then
 * ensures the two query-oriented indexes exist. The passed object is a MongoDB
 * Db instance, which keeps this module easy to test without a running server.
 */
export async function applyTravelPlannerSchema(db) {
  const applied = [];

  for (const definition of travelPlannerCollections) {
    const exists = (await db.listCollections({ name: definition.name }).toArray()).length > 0;

    if (exists) {
      await db.command({ collMod: definition.name, ...definition.options });
    } else {
      await db.createCollection(definition.name, definition.options);
    }

    await db.collection(definition.name).createIndexes(definition.indexes);
    applied.push({
      collection: definition.name,
      action: exists ? 'validator updated' : 'created',
      indexes: definition.indexes.map(({ name }) => name)
    });
  }

  return applied;
}
