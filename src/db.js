const { MongoClient } = require("mongodb");
const { config } = require("./config");

let client;
let database;

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function connectToDatabase() {
  if (database) {
    return database;
  }

  const maxAttempts = 15;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      client = new MongoClient(config.mongoUri, {
        maxPoolSize: 20,
        minPoolSize: 5
      });

      await client.connect();
      database = client.db(config.databaseName);
      return database;
    } catch (error) {
      if (attempt === maxAttempts) {
        throw error;
      }

      console.log(`MongoDB connection attempt ${attempt} failed. Retrying...`);
      await sleep(2000);
    }
  }

  throw new Error("Unable to connect to MongoDB.");
}

function getDb() {
  if (!database) {
    throw new Error("Database has not been initialized.");
  }

  return database;
}

async function closeDatabase() {
  if (client) {
    await client.close();
  }
}

module.exports = {
  closeDatabase,
  connectToDatabase,
  getDb
};
