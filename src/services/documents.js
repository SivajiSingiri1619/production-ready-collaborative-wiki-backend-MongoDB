const { ObjectId } = require("mongodb");
const { DOCUMENTS_COLLECTION } = require("./seed");
const {
  buildRevisionSummary,
  countWords,
  normalizeAuthor,
  normalizeDocumentForResponse,
  slugify
} = require("../utils/document");
const { config } = require("../config");

async function generateUniqueSlug(collection, title) {
  const baseSlug = slugify(title);
  let candidate = baseSlug;
  let suffix = 2;

  while (await collection.findOne({ slug: candidate }, { projection: { _id: 1 } })) {
    candidate = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return candidate;
}

function buildAuthorFromPayload(authorName, authorEmail) {
  return {
    id: authorEmail ? `user-${slugify(authorEmail)}` : null,
    name: authorName || null,
    email: authorEmail || null
  };
}

async function createDocument(db, payload) {
  const collection = db.collection(DOCUMENTS_COLLECTION);
  const now = new Date();
  const slug = await generateUniqueSlug(collection, payload.title);
  const author = buildAuthorFromPayload(payload.authorName, payload.authorEmail);

  const document = {
    slug,
    title: payload.title,
    content: payload.content,
    version: 1,
    tags: payload.tags,
    metadata: {
      author,
      createdAt: now,
      updatedAt: now,
      wordCount: countWords(payload.content)
    },
    revision_history: []
  };

  const result = await collection.insertOne(document);

  return normalizeDocumentForResponse({
    _id: result.insertedId,
    ...document
  });
}

async function getDocumentBySlug(db, slug) {
  const collection = db.collection(DOCUMENTS_COLLECTION);
  const document = await collection.findOne({ slug });
  return normalizeDocumentForResponse(document);
}

async function deleteDocumentBySlug(db, slug) {
  const collection = db.collection(DOCUMENTS_COLLECTION);
  const result = await collection.deleteOne({ slug });
  return result.deletedCount > 0;
}

async function updateDocumentWithOcc(db, slug, payload) {
  const collection = db.collection(DOCUMENTS_COLLECTION);
  const currentDocument = await collection.findOne({ slug });

  if (!currentDocument) {
    return {
      status: "not_found",
      document: null
    };
  }

  const currentAuthor = normalizeAuthor(currentDocument.metadata?.author);
  const nextTitle = payload.title;
  const nextContent = payload.content;
  const nextTags = Array.isArray(payload.tags) ? payload.tags : currentDocument.tags || [];
  const nextAuthor =
    payload.authorName || payload.authorEmail
      ? buildAuthorFromPayload(payload.authorName || currentAuthor.name, payload.authorEmail || currentAuthor.email)
      : currentAuthor;

  const nextVersion = currentDocument.version + 1;
  const now = new Date();
  const contentDiff = buildRevisionSummary(currentDocument, {
    title: nextTitle,
    content: nextContent,
    tags: nextTags
  });

  const updatedDocument = await collection.findOneAndUpdate(
    {
      slug,
      version: payload.version
    },
    {
      $set: {
        title: nextTitle,
        content: nextContent,
        tags: nextTags,
        "metadata.author": nextAuthor,
        "metadata.updatedAt": now,
        "metadata.wordCount": countWords(nextContent)
      },
      $inc: {
        version: 1
      },
      $push: {
        revision_history: {
          $each: [
            {
              version: nextVersion,
              updatedAt: now,
              authorId: nextAuthor.id,
              contentDiff
            }
          ],
          $slice: -config.revisionHistoryLimit
        }
      }
    },
    {
      returnDocument: "after"
    }
  );

  if (!updatedDocument) {
    const latestDocument = await collection.findOne({ slug });
    return {
      status: "conflict",
      document: normalizeDocumentForResponse(latestDocument)
    };
  }

  return {
    status: "updated",
    document: normalizeDocumentForResponse(updatedDocument)
  };
}

async function searchDocuments(db, query, tags) {
  const collection = db.collection(DOCUMENTS_COLLECTION);
  const mongoQuery = {
    $text: {
      $search: query
    }
  };

  if (tags.length > 0) {
    mongoQuery.tags = {
      $all: tags
    };
  }

  const results = await collection
    .find(mongoQuery, {
      projection: {
        score: { $meta: "textScore" },
        slug: 1,
        title: 1,
        content: 1,
        tags: 1,
        version: 1,
        metadata: 1
      }
    })
    .sort({ score: { $meta: "textScore" } })
    .limit(50)
    .toArray();

  return results.map((document) => ({
    ...normalizeDocumentForResponse(document),
    score: document.score
  }));
}

async function getMostEditedDocuments(db) {
  const collection = db.collection(DOCUMENTS_COLLECTION);

  const results = await collection
    .aggregate([
      {
        $project: {
          slug: 1,
          title: 1,
          version: 1,
          updatedAt: "$metadata.updatedAt",
          editCount: {
            $size: {
              $ifNull: ["$revision_history", []]
            }
          }
        }
      },
      {
        $sort: {
          editCount: -1,
          title: 1
        }
      },
      {
        $limit: 10
      }
    ])
    .toArray();

  return results.map((item) => ({
    ...item,
    _id: item._id instanceof ObjectId ? item._id.toString() : item._id
  }));
}

async function getTagCooccurrence(db) {
  const collection = db.collection(DOCUMENTS_COLLECTION);

  return collection
    .aggregate([
      {
        $project: {
          uniqueTags: {
            $sortArray: {
              input: {
                $setUnion: ["$tags", []]
              },
              sortBy: 1
            }
          }
        }
      },
      {
        $match: {
          "uniqueTags.1": {
            $exists: true
          }
        }
      },
      {
        $project: {
          pairs: {
            $reduce: {
              input: {
                $range: [0, { $size: "$uniqueTags" }]
              },
              initialValue: [],
              in: {
                $concatArrays: [
                  "$$value",
                  {
                    $map: {
                      input: {
                        $range: [
                          { $add: ["$$this", 1] },
                          { $size: "$uniqueTags" }
                        ]
                      },
                      as: "pairIndex",
                      in: [
                        { $arrayElemAt: ["$uniqueTags", "$$this"] },
                        { $arrayElemAt: ["$uniqueTags", "$$pairIndex"] }
                      ]
                    }
                  }
                ]
              }
            }
          }
        }
      },
      {
        $unwind: "$pairs"
      },
      {
        $group: {
          _id: "$pairs",
          count: {
            $sum: 1
          }
        }
      },
      {
        $project: {
          _id: 0,
          tags: "$_id",
          count: 1
        }
      },
      {
        $sort: {
          count: -1,
          tags: 1
        }
      },
      {
        $limit: 50
      }
    ])
    .toArray();
}

module.exports = {
  createDocument,
  deleteDocumentBySlug,
  getDocumentBySlug,
  getMostEditedDocuments,
  getTagCooccurrence,
  searchDocuments,
  updateDocumentWithOcc
};
