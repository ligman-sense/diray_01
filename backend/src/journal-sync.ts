import express, { type RequestHandler } from "express";
import mongoose, { Schema } from "mongoose";
import { randomUUID } from "node:crypto";

const maxBytes = 12 * 1024 * 1024;
const archiveHeader = Buffer.from("JOURNAL1");

const Archive = mongoose.model(
  "JournalSyncArchive",
  new Schema({
    _id: { type: String, required: true },
    version: { type: String, required: true },
    data: { type: Buffer, required: true },
  }),
);

export async function deleteJournalArchive(owner: string | undefined) {
  if (owner) await Archive.deleteOne({ _id: owner });
}

export function journalSync(authenticate: RequestHandler, accountExists: (id: string) => Promise<boolean>) {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.use(authenticate);
  router.use(async (req, res, next) => {
    try {
      const id = (req as typeof req & { userId?: string }).userId;
      if (!id || !await accountExists(id)) {
        res.status(401).json({ error: "Sync account unavailable" });
        return;
      }
      res.locals.owner = id;
      next();
    } catch (error) { next(error); }
  });
  router.get("/", async (_req, res, next) => {
    try {
      const archive = await Archive.findById(res.locals.owner).exec();
      if (!archive?.data || !archive.version) {
        res.status(404).json({ error: "No journal archive" });
        return;
      }
      res.set("ETag", archive.version);
      res.type("application/octet-stream").send(Buffer.from(archive.data));
    } catch (error) { next(error); }
  });
  router.put("/", express.raw({ type: "application/octet-stream", limit: maxBytes, inflate: false }), async (req, res, next) => {
    try {
      if (!req.is("application/octet-stream")) {
        res.status(415).json({ error: "Expected a binary archive" });
        return;
      }
      const data: unknown = req.body;
      if (!Buffer.isBuffer(data) || data.length < 52 || !data.subarray(0, 8).equals(archiveHeader)) {
        res.status(400).json({ error: "Expected an encrypted Journal archive" });
        return;
      }
      const match = req.get("If-Match");
      const none = req.get("If-None-Match");
      if ((!match && none !== "*") || (match && (none || !/^"[0-9a-f-]{36}"$/.test(match)))) {
        res.status(428).json({ error: "An archive revision is required" });
        return;
      }
      const owner: string = res.locals.owner;
      const version = '"' + randomUUID() + '"';
      if (match) {
        const result = await Archive.updateOne({ _id: owner, version: match }, { $set: { data, version } });
        if (!result.matchedCount) {
          res.status(412).json({ error: "The archive changed" });
          return;
        }
      } else {
        try {
          await Archive.create({ _id: owner, data, version });
        } catch (error) {
          if (typeof error === "object" && error && "code" in error && error.code === 11000) {
            res.status(412).json({ error: "The archive already exists" });
            return;
          }
          throw error;
        }
      }
      res.set("ETag", version).status(match ? 204 : 201).end();
    } catch (error) {
      next(error);
    }
  });
  return router;
}
