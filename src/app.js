const express = require("express");
const compression = require("compression");
const helmet = require("helmet");
const {
  createDocument,
  deleteDocumentBySlug,
  getDocumentBySlug,
  getMostEditedDocuments,
  getTagCooccurrence,
  searchDocuments,
  updateDocumentWithOcc
} = require("./services/documents");

function validateCreatePayload(body) {
  const errors = [];

  if (!body || typeof body.title !== "string" || body.title.trim().length === 0) {
    errors.push("title is required");
  }

  if (!body || typeof body.content !== "string" || body.content.trim().length === 0) {
    errors.push("content is required");
  }

  if (!Array.isArray(body?.tags)) {
    errors.push("tags must be an array");
  }

  if (!body || typeof body.authorName !== "string" || body.authorName.trim().length === 0) {
    errors.push("authorName is required");
  }

  if (!body || typeof body.authorEmail !== "string" || body.authorEmail.trim().length === 0) {
    errors.push("authorEmail is required");
  }

  return errors;
}

function validateUpdatePayload(body) {
  const errors = [];

  if (!body || typeof body.title !== "string" || body.title.trim().length === 0) {
    errors.push("title is required");
  }

  if (!body || typeof body.content !== "string" || body.content.trim().length === 0) {
    errors.push("content is required");
  }

  if (typeof body?.version !== "number" || !Number.isInteger(body.version) || body.version < 1) {
    errors.push("version must be a positive integer");
  }

  if (body?.tags !== undefined && !Array.isArray(body.tags)) {
    errors.push("tags must be an array when provided");
  }

  return errors;
}

function createApp(db) {
  const app = express();

  app.use(helmet());
  app.use(compression());
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", async (_request, response) => {
    response.status(200).json({ status: "ok" });
  });

  app.post("/api/documents", async (request, response, next) => {
    try {
      const errors = validateCreatePayload(request.body);

      if (errors.length > 0) {
        return response.status(400).json({ errors });
      }

      const document = await createDocument(db, {
        title: request.body.title.trim(),
        content: request.body.content.trim(),
        tags: request.body.tags,
        authorName: request.body.authorName.trim(),
        authorEmail: request.body.authorEmail.trim()
      });

      return response.status(201).json(document);
    } catch (error) {
      return next(error);
    }
  });

  app.get("/api/documents/:slug", async (request, response, next) => {
    try {
      const document = await getDocumentBySlug(db, request.params.slug);

      if (!document) {
        return response.status(404).json({ error: "Document not found" });
      }

      return response.status(200).json(document);
    } catch (error) {
      return next(error);
    }
  });

  app.put("/api/documents/:slug", async (request, response, next) => {
    try {
      const errors = validateUpdatePayload(request.body);

      if (errors.length > 0) {
        return response.status(400).json({ errors });
      }

      const result = await updateDocumentWithOcc(db, request.params.slug, {
        title: request.body.title.trim(),
        content: request.body.content.trim(),
        version: request.body.version,
        tags: request.body.tags,
        authorName: request.body.authorName,
        authorEmail: request.body.authorEmail
      });

      if (result.status === "not_found") {
        return response.status(404).json({ error: "Document not found" });
      }

      if (result.status === "conflict") {
        return response.status(409).json(result.document);
      }

      return response.status(200).json(result.document);
    } catch (error) {
      return next(error);
    }
  });

  app.delete("/api/documents/:slug", async (request, response, next) => {
    try {
      const deleted = await deleteDocumentBySlug(db, request.params.slug);

      if (!deleted) {
        return response.status(404).json({ error: "Document not found" });
      }

      return response.status(204).send();
    } catch (error) {
      return next(error);
    }
  });

  app.get("/api/search", async (request, response, next) => {
    try {
      const q = String(request.query.q || "").trim();

      if (!q) {
        return response.status(400).json({ error: "q query parameter is required" });
      }

      const tags = String(request.query.tags || "")
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);

      const results = await searchDocuments(db, q, tags);
      return response.status(200).json(results);
    } catch (error) {
      return next(error);
    }
  });

  app.get("/api/analytics/most-edited", async (_request, response, next) => {
    try {
      const results = await getMostEditedDocuments(db);
      return response.status(200).json(results);
    } catch (error) {
      return next(error);
    }
  });

  app.get("/api/analytics/tag-cooccurrence", async (_request, response, next) => {
    try {
      const results = await getTagCooccurrence(db);
      return response.status(200).json(results);
    } catch (error) {
      return next(error);
    }
  });

  app.use((error, _request, response, _next) => {
    console.error(error);
    response.status(500).json({
      error: "Internal server error"
    });
  });

  return app;
}

module.exports = {
  createApp
};
