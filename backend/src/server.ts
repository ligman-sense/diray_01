import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import mongoose, { Schema } from "mongoose";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import pino from "pino";
import pinoHttp from "pino-http";
import { z } from "zod";
import { createHash, randomUUID } from "node:crypto";
import { deleteJournalArchive, journalSync } from "./journal-sync";

const logger = pino({ level: process.env.LOG_LEVEL ?? "info", redact: ["req.headers.authorization", "req.headers.cookie"] });
const app = express();
app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",").map(origin => origin.trim()) ?? false, exposedHeaders: ["ETag"] }));
app.use(express.json({ limit: "1mb" }));
app.use(pinoHttp({ logger }));
app.use("/api/v1/auth", rateLimit({ windowMs: 15 * 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }));

const userSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  refresh: [{ hash: String, expiresAt: Date }]
}, { timestamps: true });
const entrySchema = new Schema({
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  id: { type: String, required: true },
  date: String, time: String, title: String, body: String, encrypted: Boolean,
  mood: Number, tagIds: [String], personIds: [String], placeId: String,
  weather: Schema.Types.Mixed, location: Schema.Types.Mixed, isFavorite: Boolean,
  isDeleted: Boolean, createdAt: Date, updatedAt: Date, serverVersion: Number
}, { strict: false });
entrySchema.index({ userId: 1, id: 1 }, { unique: true });
entrySchema.index({ userId: 1, serverVersion: 1 });
const counterSchema = new Schema({ _id: String, value: { type: Number, default: 0 } });
const User = mongoose.model("User", userSchema);
const Entry = mongoose.model("Entry", entrySchema);
const Counter = mongoose.model("Counter", counterSchema);

type AuthedRequest = Request & { userId?: string };
function requireSecret(name: "JWT_SECRET" | "JWT_REFRESH_SECRET"): string {
  const value = process.env[name];
  if (!value || value.length < 32) throw new Error(name + " must be set to a random value of at least 32 characters");
  return value;
}
const accessSecret = () => requireSecret("JWT_SECRET");
const refreshSecret = () => requireSecret("JWT_REFRESH_SECRET");
const tokenHash = (value: string) => createHash("sha256").update(value).digest("hex");
const accessToken = (id: string) => jwt.sign({ sub: id, typ: "access" }, accessSecret(), { expiresIn: "15m" });
const refreshToken = (id: string) => jwt.sign({ sub: id, typ: "refresh", nonce: randomUUID() }, refreshSecret(), { expiresIn: "30d" });

function authenticate(req: AuthedRequest, res: Response, next: NextFunction) {
  const raw = req.header("authorization")?.replace(/^Bearer\s+/i, "");
  if (!raw) return res.status(401).json({ error: "Authentication required" });
  try {
    const payload = jwt.verify(raw, accessSecret()) as jwt.JwtPayload;
    if (payload.typ !== "access" || !payload.sub) throw new Error("Invalid token type");
    req.userId = payload.sub;
    next();
  } catch {
    res.status(401).json({ error: "Invalid or expired access token" });
  }
}

app.get("/api/v1/health", (_req, res) => res.json({ ok: true }));
app.use("/api/v1/sync/archive", journalSync(authenticate, async (id) => Boolean(await User.exists({ _id: id }))));
app.post("/api/v1/auth/register", async (req, res, next) => {
  try {
    const input = z.object({ email: z.string().trim().email().max(254), password: z.string().min(10).refine(value => Buffer.byteLength(value, "utf8") <= 72, "Password exceeds bcrypt byte limit"), accessOnly: z.boolean().optional() }).parse(req.body);
    const email = input.email.toLowerCase();
    if (await User.exists({ email })) return res.status(409).json({ error: "Email is already registered" });
    const user = await User.create({ email, passwordHash: await bcrypt.hash(input.password, 12), refresh: [] });
    if (input.accessOnly) return res.status(201).json({ userId: user.id, accessToken: accessToken(user.id) });
    const refresh = refreshToken(user.id);
    user.refresh.push({ hash: tokenHash(refresh), expiresAt: new Date(Date.now() + 30 * 86400_000) });
    await user.save();
    res.status(201).json({ accessToken: accessToken(user.id), refreshToken: refresh });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === 11000) return res.status(409).json({ error: "Email is already registered" });
    next(error);
  }
});
app.post("/api/v1/auth/login", async (req, res, next) => {
  try {
    const input = z.object({ email: z.string().trim().email(), password: z.string().min(1).max(128), accessOnly: z.boolean().optional() }).parse(req.body);
    const user = await User.findOne({ email: input.email.toLowerCase() });
    if (!user || !(await bcrypt.compare(input.password, user.get("passwordHash")))) return res.status(401).json({ error: "Invalid credentials" });
    if (input.accessOnly) return res.json({ userId: user.id, accessToken: accessToken(user.id) });
    const refresh = refreshToken(user.id);
    user.get("refresh").push({ hash: tokenHash(refresh), expiresAt: new Date(Date.now() + 30 * 86400_000) });
    await user.save();
    res.json({ accessToken: accessToken(user.id), refreshToken: refresh });
  } catch (error) { next(error); }
});
app.post("/api/v1/auth/refresh", async (req, res, next) => {
  try {
    const raw = z.object({ refreshToken: z.string() }).parse(req.body).refreshToken;
    const payload = jwt.verify(raw, refreshSecret()) as jwt.JwtPayload;
    if (payload.typ !== "refresh" || !payload.sub) return res.status(401).json({ error: "Invalid refresh token" });
    const user = await User.findById(payload.sub);
    const stored = user?.get("refresh") as Array<{ hash: string; expiresAt: Date }> | undefined;
    const hash = tokenHash(raw);
    if (!user || !stored?.some((item) => item.hash === hash && item.expiresAt > new Date())) return res.status(401).json({ error: "Refresh token expired or already rotated" });
    user.set("refresh", stored.filter((item) => item.hash !== hash));
    const replacement = refreshToken(user.id);
    user.get("refresh").push({ hash: tokenHash(replacement), expiresAt: new Date(Date.now() + 30 * 86400_000) });
    await user.save();
    res.json({ accessToken: accessToken(user.id), refreshToken: replacement });
  } catch (error) { next(error); }
});
app.post("/api/v1/auth/logout", authenticate, async (req: AuthedRequest, res, next) => {
  try {
    const raw = req.body?.refreshToken;
    if (typeof raw === "string") {
      const user = await User.findById(req.userId);
      const stored = (user?.get("refresh") ?? []) as Array<{ hash: string }>;
      user?.set("refresh", stored.filter((item) => item.hash !== tokenHash(raw)));
      await user?.save();
    }
    res.status(204).end();
  } catch (error) { next(error); }
});
app.delete("/api/v1/account", authenticate, async (req: AuthedRequest, res, next) => {
  try {
    await Entry.deleteMany({ userId: req.userId });
    await User.findByIdAndDelete(req.userId);
    await deleteJournalArchive(req.userId);
    res.status(204).end();
  } catch (error) { next(error); }
});

app.post("/api/v1/sync/push", authenticate, async (req: AuthedRequest, res, next) => {
  try {
    const input = z.object({ entries: z.array(z.record(z.unknown())).max(200) }).parse(req.body);
    const accepted: string[] = [];
    const conflicts: Array<{ id: string; serverVersion: number }> = [];
    for (const item of input.entries) {
      const id = z.string().uuid().parse(item.id);
      const current = await Entry.findOne({ userId: req.userId, id });
      const incomingTime = new Date(String(item.updatedAt ?? 0)).getTime();
      if (current && new Date(String(current.get("updatedAt") ?? 0)).getTime() > incomingTime) {
        conflicts.push({ id, serverVersion: Number(current.get("serverVersion") ?? 0) });
        continue;
      }
      const counter = await Counter.findByIdAndUpdate("serverVersion", { $inc: { value: 1 } }, { upsert: true, new: true });
      await Entry.findOneAndUpdate(
        { userId: req.userId, id },
        { $set: { ...item, userId: req.userId, id, serverVersion: counter?.get("value") ?? Date.now(), serverUpdatedAt: new Date() } },
        { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
      );
      accepted.push(id);
    }
    res.json({ accepted, conflicts });
  } catch (error) { next(error); }
});
app.get("/api/v1/sync/pull", authenticate, async (req: AuthedRequest, res, next) => {
  try {
    const since = Math.max(0, Number(req.query.since ?? 0));
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 200)));
    const docs = await Entry.find({ userId: req.userId, serverVersion: { $gt: since } })
      .sort({ serverVersion: 1 }).limit(limit + 1).lean();
    const hasMore = docs.length > limit;
    const changes = docs.slice(0, limit);
    const nextCursor = changes.length ? Number(changes[changes.length - 1].serverVersion ?? since) : since;
    res.json({ changes, nextCursor, hasMore });
  } catch (error) { next(error); }
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (error instanceof z.ZodError) return res.status(400).json({ error: "Invalid request", details: error.issues });
  if (typeof error === "object" && error && "status" in error) {
    if (error.status === 413) return res.status(413).json({ error: "Request too large" });
    if (error.status === 415) return res.status(415).json({ error: "Unsupported content encoding" });
  }
  logger.error({ err: error }, "request failed");
  res.status(500).json({ error: "Internal server error" });
});

export async function start() {
  const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017/my_diary";
  accessSecret();
  refreshSecret();
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10_000 });
  const port = Number(process.env.PORT ?? 3000);
  return app.listen(port, () => logger.info({ port }, "My Diary API listening"));
}

if (require.main === module) start().catch((error) => { logger.error(error); process.exit(1); });
export { app };
