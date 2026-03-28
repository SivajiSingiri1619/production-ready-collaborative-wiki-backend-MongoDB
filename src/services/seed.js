const fs = require("fs/promises");
const xml2js = require("xml2js");
const { slugify, countWords } = require("../utils/document");
const { config } = require("../config");

const DOCUMENTS_COLLECTION = "documents";

async function ensureIndexes(db) {
  const collection = db.collection(DOCUMENTS_COLLECTION);

  await collection.createIndexes([
    { key: { slug: 1 }, name: "slug_unique_idx", unique: true },
    { key: { title: "text", content: "text" }, name: "title_content_text_idx" }
  ]);
}

async function loadSeedPages() {
  const xmlContent = await fs.readFile(config.seedXmlPath, "utf8");
  const parser = new xml2js.Parser();
  const parsed = await parser.parseStringPromise(xmlContent);
  const pages = parsed.mediawiki.page || [];

  if (pages.length === 0) {
    throw new Error("Seed XML did not contain any pages.");
  }

  return pages.map((page, index) => {
    const title = page.title?.[0] || `Seed Page ${index + 1}`;
    const content = page.revision?.[0]?.text?.[0]?._ || page.revision?.[0]?.text?.[0] || `${title} content`;

    return { title, content };
  });
}

function buildTags(title, content, index) {
  const lower = `${title} ${content}`.toLowerCase();
  const tags = new Set();

  const keywordMap = [
    ["mongodb", "mongodb"],
    ["database", "database"],
    ["search", "search"],
    ["analytics", "analytics"],
    ["api", "api-design"],
    ["schema", "schema-evolution"],
    ["docker", "docker"],
    ["collaboration", "collaboration"],
    ["revision", "revision-history"],
    ["query", "querying"]
  ];

  keywordMap.forEach(([needle, tag]) => {
    if (lower.includes(needle)) {
      tags.add(tag);
    }
  });

  const fallbackTagGroups = [
    ["guide", "backend"],
    ["wiki", "knowledge-base"],
    ["performance", "scaling"],
    ["engineering", "content-management"]
  ];

  fallbackTagGroups[index % fallbackTagGroups.length].forEach((tag) => tags.add(tag));

  return Array.from(tags).slice(0, 5);
}

function buildRevisionHistory(index, version) {
  const revisionCount = version - 1;
  const now = Date.now();
  const history = [];

  for (let revisionIndex = 0; revisionIndex < revisionCount; revisionIndex += 1) {
    const revisionVersion = revisionIndex + 2;
    history.push({
      version: revisionVersion,
      updatedAt: new Date(now - (revisionCount - revisionIndex) * 86400000),
      authorId: `seed-user-${(index + revisionIndex) % 250}`,
      contentDiff: `Seed revision ${revisionVersion} applied during dataset generation`
    });
  }

  return history.slice(-config.revisionHistoryLimit);
}

function buildSeedDocument(page, index) {
  const title = `${page.title} ${index + 1}`;
  const content = `${page.content}\n\nGenerated seed variation ${index + 1} focuses on collaborative editing, MongoDB query patterns, and production backend design.`;
  const tags = buildTags(title, content, index);
  const createdAt = new Date(Date.now() - (index % 365) * 86400000);
  const updatedAt = new Date(createdAt.getTime() + ((index % 30) + 1) * 3600000);
  const version = (index % 12) + 1;
  const isLegacyAuthor = index > 0 && index % 10 === 0;

  return {
    slug: `${slugify(page.title)}-${index + 1}`,
    title,
    content,
    version,
    tags,
    metadata: {
      author: isLegacyAuthor
        ? `Legacy Author ${index + 1}`
        : {
            id: `seed-user-${index % 250}`,
            name: `Seed Author ${index % 250}`,
            email: `seed${index % 250}@example.com`
          },
      createdAt,
      updatedAt,
      wordCount: countWords(content)
    },
    revision_history: buildRevisionHistory(index, version)
  };
}

async function seedDatabase(db) {
  const collection = db.collection(DOCUMENTS_COLLECTION);
  const existingCount = await collection.estimatedDocumentCount();

  if (existingCount > 0) {
    console.log(`Seed skipped. Found ${existingCount} existing documents.`);
    return;
  }

  console.log(`Seeding ${config.seedDocumentCount} wiki documents from XML stub...`);
  const pages = await loadSeedPages();
  const batchSize = 1000;

  for (let start = 0; start < config.seedDocumentCount; start += batchSize) {
    const documents = [];
    const end = Math.min(start + batchSize, config.seedDocumentCount);

    for (let index = start; index < end; index += 1) {
      const page = pages[index % pages.length];
      documents.push(buildSeedDocument(page, index));
    }

    await collection.insertMany(documents, { ordered: false });
    console.log(`Seeded ${end}/${config.seedDocumentCount} documents`);
  }
}

module.exports = {
  DOCUMENTS_COLLECTION,
  ensureIndexes,
  seedDatabase
};
