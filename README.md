# Collaborative Wiki Backend

Production-ready collaborative wiki backend built with Express and MongoDB. The project includes optimistic concurrency control for conflict-safe editing, automatic first-run seeding, lazy plus background schema migration, full-text search, analytics endpoints, and a Docker Compose workflow that starts everything with a single command.

## Architecture Overview

- `api` service: Node.js + Express REST API
- `mongo` service: MongoDB 7 with a health check and persistent volume
- `documents` collection: stores wiki pages, metadata, versions, and capped revision history
- `scripts/migrate_author_schema.js`: background migration tool for legacy author schema

## Data Model

Each document in `documents` looks like this:

```json
{
  "_id": "ObjectId",
  "slug": "optimistic-concurrency-control-42",
  "title": "Optimistic Concurrency Control 42",
  "content": "Markdown or plain text content",
  "version": 6,
  "tags": ["mongodb", "guide", "backend"],
  "metadata": {
    "author": {
      "id": "user-jane-example-com",
      "name": "Jane Doe",
      "email": "jane@example.com"
    },
    "createdAt": "2026-03-28T07:00:00.000Z",
    "updatedAt": "2026-03-28T08:00:00.000Z",
    "wordCount": 123
  },
  "revision_history": [
    {
      "version": 6,
      "updatedAt": "2026-03-28T08:00:00.000Z",
      "authorId": "user-jane-example-com",
      "contentDiff": "updated title, edited content (21 changed tokens)"
    }
  ]
}
```

## Run With Docker

Start the stack:

```bash
docker compose up --build
```

API base URL:

```text
http://localhost:3000
```

No setup step is required before that command. The Compose file includes safe defaults for all required environment variables.

If you want to override defaults such as port, database name, or seed size, you can optionally create a `.env` file from `.env.example`.

On first startup the API:

- connects to MongoDB
- creates the `slug` unique index
- creates the text index on `title` and `content`
- seeds 10,000 documents from the bundled XML wiki stub

## Environment Variables

- `PORT`
- `MONGO_URI`
- `DATABASE_NAME`
- `SEED_DOCUMENT_COUNT`
- `SEED_XML_PATH`
- `REVISION_HISTORY_LIMIT`

See `.env.example` for defaults.

## API Endpoints

### Create Document

```http
POST /api/documents
Content-Type: application/json
```

```json
{
  "title": "MongoDB OCC Guide",
  "content": "A collaborative editing walkthrough.",
  "tags": ["mongodb", "guide"],
  "authorName": "Jane Doe",
  "authorEmail": "jane@example.com"
}
```

### Get Document

```http
GET /api/documents/:slug
```

If a stored document uses the legacy schema `"metadata.author": "Old Author Name"`, the API upgrades it in the response to:

```json
{
  "id": null,
  "name": "Old Author Name",
  "email": null
}
```

### Update Document With OCC

```http
PUT /api/documents/:slug
Content-Type: application/json
```

```json
{
  "title": "MongoDB OCC Guide",
  "content": "Updated content",
  "version": 1,
  "tags": ["mongodb", "guide", "api-design"]
}
```

- `200 OK`: update succeeded and version increments
- `409 Conflict`: client version is stale, response returns latest document

### Delete Document

```http
DELETE /api/documents/:slug
```

### Search

```http
GET /api/search?q=mongodb
GET /api/search?q=mongodb&tags=guide,backend
```

The search response includes MongoDB text score metadata and returns only documents matching all requested tags.

### Analytics

```http
GET /api/analytics/most-edited
GET /api/analytics/tag-cooccurrence
```

## Run The Background Migration

From the host machine:

```bash
node scripts/migrate_author_schema.js
```

Or inside the running API container:

```bash
docker compose exec api node scripts/migrate_author_schema.js
```

The script updates documents where `metadata.author` is a string into the structured object schema, using batched `bulkWrite` operations.

## How To Verify It Works

If you are using PowerShell on Windows, use `curl.exe` instead of the PowerShell `curl` alias, or run the same requests from Postman/Insomnia.

### 1. Confirm containers are healthy

```bash
docker compose ps
```

### 2. Confirm seeded document count and indexes

```bash
docker compose exec mongo mongosh "mongodb://localhost:27017/collaborative_wiki" --quiet --eval "db.documents.countDocuments()"
docker compose exec mongo mongosh "mongodb://localhost:27017/collaborative_wiki" --quiet --eval "db.documents.getIndexes()"
```

### 3. Create a document

```bash
curl -X POST http://localhost:3000/api/documents \
  -H "Content-Type: application/json" \
  -d "{\"title\":\"MongoDB OCC Guide\",\"content\":\"A collaborative editing walkthrough.\",\"tags\":[\"mongodb\",\"guide\"],\"authorName\":\"Jane Doe\",\"authorEmail\":\"jane@example.com\"}"
```

### 4. Read it back

```bash
curl http://localhost:3000/api/documents/mongodb-occ-guide
```

### 5. Test optimistic concurrency success

```bash
curl -X PUT http://localhost:3000/api/documents/mongodb-occ-guide \
  -H "Content-Type: application/json" \
  -d "{\"title\":\"MongoDB OCC Guide\",\"content\":\"Updated collaborative editing walkthrough.\",\"version\":1,\"tags\":[\"mongodb\",\"guide\",\"api-design\"]}"
```

### 6. Test optimistic concurrency conflict

```bash
curl -X PUT http://localhost:3000/api/documents/mongodb-occ-guide \
  -H "Content-Type: application/json" \
  -d "{\"title\":\"MongoDB OCC Guide\",\"content\":\"Outdated update attempt.\",\"version\":1}"
```

Expected result: HTTP `409 Conflict` with the latest stored document in the response body.

### 7. Test search

```bash
curl "http://localhost:3000/api/search?q=mongodb&tags=guide"
```

### 8. Test analytics

```bash
curl http://localhost:3000/api/analytics/most-edited
curl http://localhost:3000/api/analytics/tag-cooccurrence
```

## Notes For GitHub Submission

- No secrets are committed. Runtime configuration is documented in `.env.example`.
- MongoDB data persists in the Docker volume `mongo_data`.
- The app is designed to start cleanly with `docker compose up --build`.
