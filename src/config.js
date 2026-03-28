const path = require("path");

const config = {
  port: Number(process.env.PORT || 3000),
  mongoUri: process.env.MONGO_URI || "mongodb://localhost:27017",
  databaseName: process.env.DATABASE_NAME || "collaborative_wiki",
  seedDocumentCount: Number(process.env.SEED_DOCUMENT_COUNT || 10000),
  seedXmlPath: path.resolve(process.cwd(), process.env.SEED_XML_PATH || "./data/wiki_stub.xml"),
  revisionHistoryLimit: Number(process.env.REVISION_HISTORY_LIMIT || 20)
};

module.exports = {
  config
};
