require("dotenv").config();

const { MongoClient } = require("mongodb");

const mongoUri = process.env.MONGO_URI || "mongodb://localhost:27017";
const databaseName = process.env.DATABASE_NAME || "collaborative_wiki";
const batchSize = 1000;

async function migrate() {
  const client = new MongoClient(mongoUri);

  try {
    await client.connect();
    const db = client.db(databaseName);
    const collection = db.collection("documents");
    let processed = 0;

    console.log(`Starting author schema migration on database "${databaseName}"`);

    while (true) {
      const legacyDocuments = await collection
        .find(
          {
            "metadata.author": {
              $type: "string"
            }
          },
          {
            projection: {
              _id: 1,
              "metadata.author": 1
            }
          }
        )
        .limit(batchSize)
        .toArray();

      if (legacyDocuments.length === 0) {
        break;
      }

      const operations = legacyDocuments.map((document) => ({
        updateOne: {
          filter: {
            _id: document._id,
            "metadata.author": {
              $type: "string"
            }
          },
          update: {
            $set: {
              "metadata.author": {
                id: null,
                name: document.metadata.author,
                email: null
              }
            }
          }
        }
      }));

      const result = await collection.bulkWrite(operations, { ordered: false });
      processed += result.modifiedCount;
      console.log(`Migrated ${processed} documents so far...`);
    }

    console.log(`Author schema migration complete. Total migrated: ${processed}`);
  } finally {
    await client.close();
  }
}

migrate().catch((error) => {
  console.error("Author schema migration failed", error);
  process.exit(1);
});
