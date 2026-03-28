const { diffWords } = require("diff");

function slugify(input) {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-") || "document";
}

function countWords(content) {
  return String(content || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

function normalizeAuthor(author) {
  if (typeof author === "string") {
    return {
      id: null,
      name: author,
      email: null
    };
  }

  return {
    id: author?.id || null,
    name: author?.name || null,
    email: author?.email || null
  };
}

function normalizeDocumentForResponse(document) {
  if (!document) {
    return null;
  }

  return {
    ...document,
    _id: document._id?.toString?.() || document._id,
    metadata: {
      ...(document.metadata || {}),
      author: normalizeAuthor(document.metadata?.author)
    }
  };
}

function buildRevisionSummary(previousDocument, nextDocument) {
  const titleChanged = previousDocument.title !== nextDocument.title;
  const tagCountChanged = JSON.stringify(previousDocument.tags || []) !== JSON.stringify(nextDocument.tags || []);
  const wordDelta = countWords(nextDocument.content) - countWords(previousDocument.content);
  const diffParts = diffWords(previousDocument.content || "", nextDocument.content || "");
  const changedTokens = diffParts
    .filter((part) => part.added || part.removed)
    .reduce((total, part) => total + countWords(part.value), 0);

  const parts = [];

  if (titleChanged) {
    parts.push("updated title");
  }

  if (changedTokens > 0) {
    parts.push(`edited content (${changedTokens} changed tokens)`);
  }

  if (tagCountChanged) {
    parts.push("adjusted tags");
  }

  if (wordDelta !== 0) {
    parts.push(`word count delta ${wordDelta > 0 ? "+" : ""}${wordDelta}`);
  }

  return parts.length > 0 ? parts.join(", ") : "saved without visible content change";
}

module.exports = {
  buildRevisionSummary,
  countWords,
  normalizeAuthor,
  normalizeDocumentForResponse,
  slugify
};
