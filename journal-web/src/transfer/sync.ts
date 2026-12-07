import { db, flushEntries } from "../data/db";
import type { Entry } from "../data/types";
import { exportArchive, readArchive, type Archive } from "./archive";
import { openFile, sealFile } from "../data/crypto";
export interface SyncProvider {
  id: string;
  read(): Promise<{ blob: Blob; version?: string } | undefined>;
  write(blob: Blob, version?: string): Promise<void>;
}
const filename = "journal-sync.zip";
type Directory = FileSystemDirectoryHandle;
export function localProvider(folder: Directory): SyncProvider {
  return {
    id: "folder:" + folder.name,
    async read() {
      try {
        const blob = await (await folder.getFileHandle(filename)).getFile();
        return { blob, version: blob.lastModified + ":" + blob.size };
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError")
          return;
        throw error;
      }
    },
    async write(blob, version) {
      const prior = await this.read();
      if (prior?.version !== version) throw Error("Sync file changed");
      const writer = await (
        await folder.getFileHandle(filename, { create: true })
      ).createWritable();
      try {
        await writer.write(blob);
        await writer.close();
      } catch (error) {
        await writer.abort().catch(() => {});
        throw error;
      }
    },
  };
}
export function webdavProvider(
  url: string,
  user: string,
  password: string,
): SyncProvider {
  const remote = new URL(filename, url.endsWith("/") ? url : url + "/");
  if (
    (remote.protocol !== "https:" &&
      !(
        remote.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(remote.hostname)
      )) ||
    remote.username ||
    remote.password
  )
    throw Error("Use an HTTPS WebDAV URL");
  const authorization =
    "Basic " +
    btoa(
      String.fromCharCode(...new TextEncoder().encode(user + ":" + password)),
    );
  return {
    id: "webdav:" + remote.href,
    async read() {
      const response = await fetch(remote, {
        headers: { Authorization: authorization },
        cache: "no-store",
        redirect: "error",
      });
      if (response.status === 404) return;
      if (!response.ok) throw Error("Could not read WebDAV");
      return {
        blob: await response.blob(),
        version: response.headers.get("ETag") ?? undefined,
      };
    },
    async write(blob, version) {
      const response = await fetch(remote, {
        method: "PUT",
        body: blob,
        redirect: "error",
        headers: {
          Authorization: authorization,
          "Content-Type": "application/octet-stream",
          ...(version ? { "If-Match": version } : { "If-None-Match": "*" }),
        },
      });
      if (!response.ok) throw Error("Could not write WebDAV");
    },
  };
}
export function mergeEntries(
  local: Entry[],
  remote: Entry[],
  cursor: number,
  tombstones: string[] = [],
) {
  const merged = new Map(local.map((entry) => [entry.id, entry]));
  const removed = new Set(tombstones);
  const conflicts: string[] = [];
  for (const entry of remote) {
    const current = merged.get(entry.id);
    if (
      current &&
      current.updatedAt > cursor &&
      entry.updatedAt > cursor &&
      JSON.stringify(current) !== JSON.stringify(entry)
    )
      conflicts.push(
        (entry.title || entry.date) +
          " · " +
          new Date(Math.max(entry.updatedAt, current.updatedAt)).toISOString(),
      );
    if (
      !current ||
      entry.updatedAt > current.updatedAt ||
      (entry.updatedAt === current.updatedAt &&
        JSON.stringify(entry) > JSON.stringify(current))
    )
      merged.set(entry.id, entry);
  }
  return {
    entries: Array.from(merged.values()).filter((e) => !removed.has(e.id)),
    conflicts,
  };
}
function combine<T extends { id: string }>(local: T[], remote: T[]) {
  return [...new Map([...remote, ...local].map((v) => [v.id, v])).values()];
}
export async function sync(provider: SyncProvider, password: string) {
  if (password.length < 8) throw Error("A sync password is required");
  await flushEntries();
  const previous = await db.sync.get(provider.id);
  const local: Archive = await db.transaction(
    "r",
    [db.entries, db.tags, db.people, db.templates, db.attachments, db.sync],
    async () => ({
      schemaVersion: 1,
      entries: await db.entries.toArray(),
      attachments: await db.attachments.toArray(),
      tags: await db.tags.toArray(),
      people: await db.people.toArray(),
      templates: await db.templates.toArray(),
      deletedIds: (await db.sync.get("tombstones"))?.deletedIds ?? [],
    }),
  );
  const source = await provider.read();
  const remote = source
    ? await readArchive(await openFile(source.blob, password), true)
    : {
        schemaVersion: 1,
        entries: [],
        attachments: [],
        tags: [],
        people: [],
        templates: [],
        deletedIds: [],
      };
  const deletedIds = [
    ...new Set([...(local.deletedIds ?? []), ...(remote.deletedIds ?? [])]),
  ];
  const merged = mergeEntries(
    local.entries,
    remote.entries,
    previous?.cursor ?? 0,
    deletedIds,
  );
  const live = new Set(merged.entries.map((e) => e.id));
  const archive: Archive = {
    schemaVersion: 1,
    entries: merged.entries,
    tags: combine(local.tags, remote.tags),
    people: combine(local.people, remote.people),
    templates: combine(local.templates, remote.templates),
    attachments: combine(local.attachments, remote.attachments).filter((a) =>
      live.has(a.entryId),
    ),
    deletedIds,
  };
  const outbound = await sealFile(
    await exportArchive("zip", archive),
    password,
  );
  await provider.write(outbound, source?.version);
  const now = Date.now();
  await db.transaction(
    "rw",
    [db.entries, db.tags, db.people, db.templates, db.attachments, db.sync],
    async () => {
      const current = await db.entries.bulkGet(
        archive.entries.map((e) => e.id),
      );
      await db.entries.bulkPut(
        archive.entries.filter(
          (e, i) => (current[i]?.updatedAt ?? 0) <= e.updatedAt,
        ),
      );
      await db.tags.bulkPut(archive.tags);
      await db.people.bulkPut(archive.people);
      await db.templates.bulkPut(archive.templates);
      await db.attachments.bulkPut(archive.attachments);
      if (deletedIds.length) {
        await db.entries.bulkDelete(deletedIds);
        await db.attachments.where("entryId").anyOf(deletedIds).delete();
      }
      await db.sync.put({
        id: "tombstones",
        cursor: 0,
        conflicts: [],
        deletedIds,
      });
      await db.sync.put({
        id: provider.id,
        lastSync: now,
        cursor: Math.max(0, ...archive.entries.map((e) => e.updatedAt)),
        conflicts: [...(previous?.conflicts ?? []), ...merged.conflicts].slice(
          -200,
        ),
      });
    },
  );
  return merged.conflicts.length;
}
export const unavailableProviders = ["OneDrive", "iCloud"];
