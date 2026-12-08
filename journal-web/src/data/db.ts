import Dexie, { type Table } from "dexie";
import { combineDays } from "./days";
import { installVault } from "./vault";
import {
  defaults,
  localDate,
  localTime,
  paragraph,
  type Attachment,
  type Entry,
  type Person,
  type Settings,
  type SyncState,
  type Tag,
  type Template,
} from "./types";
export type Credential = {
  id: string;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
  passkey?: string;
};
export type VaultRecord = Credential & { encrypted: boolean };
class JournalDB extends Dexie {
  entries!: Table<Entry, string>;
  attachments!: Table<Attachment, string>;
  tags!: Table<Tag, string>;
  people!: Table<Person, string>;
  templates!: Table<Template, string>;
  settings!: Table<{ id: string; value: Settings }, string>;
  sync!: Table<SyncState, string>;
  credentials!: Table<Credential, string>;
  vault!: Table<VaultRecord, string>;
  constructor() {
    super("journal-private");
    this.version(1).stores({
      entries: "id,date,updatedAt,deletedAt,[date+time],*tagIds,*personIds",
      attachments: "id,entryId,[entryId+order],type",
      tags: "id,name,type",
      people: "id,name",
      templates: "id,title",
      settings: "id",
      sync: "id",
    });
    this.version(2).stores({ credentials: "id", vault: "id" });
  }
}
export const db = new JournalDB();
installVault(db);
export const getSettings = async () => ({
  ...defaults,
  ...(await db.settings.get("main"))?.value,
});
export const updateSettings = (patch: Partial<Settings>) =>
  db.transaction("rw", db.settings, async () => {
    await db.settings.put({
      id: "main",
      value: { ...(await getSettings()), ...patch },
    });
  });
const pending = new Map<string, Promise<unknown>>();
export function saveEntry(entry: Entry, patch: Partial<Entry>) {
  const write = (pending.get(entry.id) ?? Promise.resolve())
    .catch(() => {})
    .then(() =>
      db.transaction("rw", db.entries, async () => {
        const current = await db.entries.get(entry.id);
        const day = await db.entries
          .where("date")
          .equals(patch.date ?? entry.date)
          .first();
        if (day && day.id !== entry.id)
          throw new Error("This date already has an entry.");
        await db.entries.put({
          ...entry,
          ...current,
          ...patch,
          updatedAt: Math.max(Date.now(), (current?.updatedAt ?? 0) + 1),
        });
      }),
    );
  pending.set(entry.id, write);
  void write
    .finally(() => {
      if (pending.get(entry.id) === write) pending.delete(entry.id);
    })
    .catch(() => {});
  return write;
}
export const flushEntries = () => Promise.all(pending.values());
export function newEntry(
  date = localDate(),
  source?: Template,
  tagIds: string[] = [],
): Entry {
  const now = Date.now();
  const text = (node: Entry["contentJSON"]): string =>
    node.text ??
    node.content?.map(text).join(node.type === "doc" ? "\n" : "") ??
    "";
  return {
    id: crypto.randomUUID(),
    date,
    time: localTime(),
    createdAt: now,
    updatedAt: now,
    title: source?.title ?? "",
    contentJSON: source?.contentJSON ?? paragraph(""),
    plainText: source ? text(source.contentJSON) : "",
    tagIds: [...new Set([...tagIds, ...(source?.tagIds ?? [])])],
    personIds: [],
    trackerValues: {},
    templateId: source?.id,
  };
}
export async function attachFiles(entry: Entry, files: File[]) {
  await db.transaction("rw", db.entries, db.attachments, async () => {
    const current = await db.entries.get(entry.id);
    if (!current) throw new Error("Write something before adding attachments.");
    const existing = await db.attachments
      .where("entryId")
      .equals(entry.id)
      .toArray();
    const start = Math.max(-1, ...existing.map((file) => file.order)) + 1;
    await db.entries.put({ ...current, updatedAt: Date.now() });
    await db.attachments.bulkAdd(
      files.map((file, i) => ({
        id: crypto.randomUUID(),
        entryId: entry.id,
        type: file.type || "application/octet-stream",
        blob: file,
        name: file.name,
        size: file.size,
        order: start + i,
        createdAt: Date.now(),
      })),
    );
  });
}

export function reconcileDays(
  incoming: Entry[] = [],
  files: Attachment[] = [],
) {
  return db.transaction("rw", db.entries, db.attachments, db.sync, async () => {
    const local = await db.entries.toArray();
    const old = await db.sync.get("day-aliases");
    const knownAliases = new Map(
      (old?.conflicts ?? []).map(
        (alias) => alias.split(":") as [string, string],
      ),
    );
    const all = new Map(local.map((entry) => [entry.id, entry]));
    for (const entry of incoming) {
      const current =
        all.get(entry.id) ?? all.get(knownAliases.get(entry.id) ?? "");
      if (!current || entry.updatedAt > current.updatedAt)
        all.set(entry.id, entry);
    }
    const merged = combineDays([...all.values()], []);
    const additions = new Map(files.map((file) => [file.id, file]));
    for (const from of merged.aliases.keys()) {
      const attached = await db.attachments
        .where("entryId")
        .equals(from)
        .toArray();
      for (const file of attached) additions.set(file.id, file);
    }
    const existing = new Map(local.map((entry) => [entry.id, entry]));
    await db.entries.bulkPut(
      merged.entries.filter((entry) => {
        const previous = existing.get(entry.id);
        return !previous || JSON.stringify(entry) !== JSON.stringify(previous);
      }),
    );
    const ids = new Set(merged.entries.map((entry) => entry.id));
    await db.attachments.bulkPut(
      [...additions.values()].flatMap((file) => {
        const entryId =
          merged.aliases.get(file.entryId) ??
          knownAliases.get(file.entryId) ??
          file.entryId;
        return ids.has(entryId) ? [{ ...file, entryId }] : [];
      }),
    );
    await db.entries.bulkDelete([...merged.aliases.keys()]);
    if (merged.aliases.size)
      await db.sync.put({
        id: "day-aliases",
        cursor: 0,
        conflicts: [
          ...(old?.conflicts ?? []),
          ...[...merged.aliases].map(([from, to]) => from + ":" + to),
        ],
      });
    return merged;
  });
}
