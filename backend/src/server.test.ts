import mongoose from "mongoose";
import request from "supertest";
import { MongoMemoryServer } from "mongodb-memory-server";
import { app } from "./server";

let mongo: MongoMemoryServer;
let tokenA: string;
let tokenB: string;

beforeAll(async () => {
  process.env.JWT_SECRET = "test-access-secret-with-at-least-32-characters";
  process.env.JWT_REFRESH_SECRET = "test-refresh-secret-with-at-least-32-characters";
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  const first = await request(app).post("/api/v1/auth/register").send({ email: "one@example.test", password: "a-strong-password-1" });
  const second = await request(app).post("/api/v1/auth/register").send({ email: "two@example.test", password: "a-strong-password-2" });
  tokenA = first.body.accessToken;
  tokenB = second.body.accessToken;
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("API authorization and sync", () => {
  it("reports health without authentication", async () => {
    await request(app).get("/api/v1/health").expect(200, { ok: true });
  });

  it("requires an access token for sync", async () => {
    await request(app).get("/api/v1/sync/pull").expect(401);
  });

  it("keeps pushed entries private to their owner", async () => {
    const id = "f0164e08-a428-4902-a927-53fa5827c3f2";
    await request(app).post("/api/v1/sync/push")
      .set("Authorization", "Bearer " + tokenA)
      .send({ entries: [{ id, date: "2026-01-01", title: "Private", body: "A note", updatedAt: new Date().toISOString() }] })
      .expect(200);
    const own = await request(app).get("/api/v1/sync/pull?since=0").set("Authorization", "Bearer " + tokenA).expect(200);
    const other = await request(app).get("/api/v1/sync/pull?since=0").set("Authorization", "Bearer " + tokenB).expect(200);
    expect(own.body.changes.map((entry: { id: string }) => entry.id)).toContain(id);
    expect(other.body.changes).toHaveLength(0);
  });

  it("round trips an encrypted archive with owner isolation and conditional writes", async () => {
    const path = "/api/v1/sync/archive";
    const a = "Bearer " + tokenA;
    const b = "Bearer " + tokenB;
    const archive = Buffer.concat([Buffer.from("JOURNAL1"), Buffer.alloc(44, 1)]);
    const nextArchive = Buffer.concat([Buffer.from("JOURNAL1"), Buffer.alloc(44, 2)]);
    await request(app).get(path).expect(401);
    await request(app).get(path).set("Authorization", a).expect(404);
    await request(app).put(path).set("Authorization", a).type("application/octet-stream").set("If-None-Match", "*").send(Buffer.from("plaintext")).expect(400);
    await request(app).put(path).set("Authorization", a).type("application/octet-stream").send(archive).expect(428);
    const first = await request(app).put(path).set("Authorization", a).type("application/octet-stream").set("If-None-Match", "*").send(archive).expect(201);
    await request(app).get(path).set("Authorization", b).expect(404);
    await request(app).put(path).set("Authorization", a).type("application/octet-stream").set("If-None-Match", "*").send(nextArchive).expect(412);
    const initial = await request(app).get(path).set("Authorization", a).expect(200);
    expect(initial.headers.etag).toBe(first.headers.etag);
    expect(initial.body).toEqual(archive);
    const updated = await request(app).put(path).set("Authorization", a).type("application/octet-stream").set("If-Match", first.headers.etag).send(nextArchive).expect(204);
    expect(updated.headers.etag).not.toBe(first.headers.etag);
    await request(app).put(path).set("Authorization", a).type("application/octet-stream").set("If-Match", first.headers.etag).send(archive).expect(412);
    const current = await request(app).get(path).set("Authorization", a).expect(200);
    expect(current.body).toEqual(nextArchive);
  });

  it("can sign in for short-lived access without issuing a refresh token", async () => {
    const login = await request(app).post("/api/v1/auth/login")
      .send({ email: "one@example.test", password: "a-strong-password-1", accessOnly: true }).expect(200);
    expect(login.body.accessToken).toEqual(expect.any(String));
    expect(login.body.userId).toEqual(expect.any(String));
    expect(login.body.refreshToken).toBeUndefined();
  });

  it("rotates refresh tokens and rejects reuse", async () => {
    const login = await request(app).post("/api/v1/auth/login").send({ email: "one@example.test", password: "a-strong-password-1" }).expect(200);
    const first = login.body.refreshToken;
    await request(app).post("/api/v1/auth/refresh").send({ refreshToken: first }).expect(200);
    await request(app).post("/api/v1/auth/refresh").send({ refreshToken: first }).expect(401);
  });
});
