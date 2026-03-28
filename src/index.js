require("dotenv").config();

const { createApp } = require("./app");
const { closeDatabase, connectToDatabase } = require("./db");
const { config } = require("./config");
const { ensureIndexes, seedDatabase } = require("./services/seed");

async function start() {
  const db = await connectToDatabase();
  await ensureIndexes(db);
  await seedDatabase(db);

  const app = createApp(db);
  const server = app.listen(config.port, () => {
    console.log(`Collaborative wiki API listening on port ${config.port}`);
  });

  const shutdown = async () => {
    console.log("Shutting down application...");
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

start().catch((error) => {
  console.error("Failed to start application", error);
  process.exit(1);
});
