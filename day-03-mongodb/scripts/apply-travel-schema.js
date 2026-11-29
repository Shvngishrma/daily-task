import { MongoClient } from 'mongodb';
import { applyTravelPlannerSchema } from '../src/travel-planner-schema.js';

const uri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DB ?? 'travel_planner';

if (!uri) {
  throw new Error('Set MONGODB_URI before running this script, for example mongodb://127.0.0.1:27017.');
}

const client = new MongoClient(uri);

try {
  await client.connect();
  const collections = await applyTravelPlannerSchema(client.db(databaseName));
  console.log(JSON.stringify({ database: databaseName, collections }, null, 2));
} finally {
  await client.close();
}
