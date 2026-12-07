import Dexie, { type DBCoreCursor, type DBCoreTable } from "dexie";
import { deriveKey } from "./crypto";

type Row = Record<string, unknown>;
const indexFields: Record<string, string[]> = {
  entries: [
    "id",
    "date",
    "time",
    "updatedAt",
    "deletedAt",
    "tagIds",
    "personIds",
  ],
  attachments: ["id", "entryId", "order", "type"],
  tags: ["id", "name", "type"],
  people: ["id", "name"],
  templates: ["id", "title"],
  sync: ["id"],
};
const text = new TextEncoder();
let dataKey: CryptoKey | undefined;
let vaultRequired = false;
export function clearVault() {
  dataKey = undefined;
}
export function setVaultRequired(value: boolean) {
  vaultRequired = value;
}
export const vaultOpen = () => !!dataKey;
export async function unlockVault(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
) {
  dataKey = await deriveKey(password, salt);
}
const isRow = (value: unknown): value is Row =>
  typeof value === "object" && value !== null;
const authenticated = (table: string, index: Row) =>
  text.encode(JSON.stringify([table, index]));

async function encode(table: string, value: unknown, key: CryptoKey) {
  if (!isRow(value)) return value;
  const index = Object.fromEntries(
    indexFields[table]
      .filter((field) => value[field] !== undefined)
      .map((field) => [field, value[field]]),
  );
  const privateFields = Object.fromEntries(
    Object.entries(value).filter(
      ([field]) => !indexFields[table].includes(field) && field !== "blob",
    ),
  );
  const serial = text.encode(JSON.stringify(privateFields));
  const blob =
    value.blob instanceof Blob
      ? new Uint8Array(await value.blob.arrayBuffer())
      : new Uint8Array();
  const body = new Uint8Array(4 + serial.length + blob.length);
  new DataView(body.buffer).setUint32(0, serial.length);
  body.set(serial, 4);
  body.set(blob, 4 + serial.length);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: authenticated(table, index) },
    key,
    body,
  );
  return { ...index, journalCipher: { iv, data } };
}
async function decode(table: string, value: unknown) {
  if (!isRow(value) || !isRow(value.journalCipher)) return value;
  const { iv, data } = value.journalCipher;
  const key = dataKey;
  if (!key || !(iv instanceof Uint8Array) || !(data instanceof ArrayBuffer))
    throw Error("Journal vault is locked");
  const index = Object.fromEntries(
    indexFields[table]
      .filter((field) => value[field] !== undefined)
      .map((field) => [field, value[field]]),
  );
  const binary = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: iv as Uint8Array<ArrayBuffer>,
      additionalData: authenticated(table, index),
    },
    key,
    data,
  );
  const length = new DataView(binary).getUint32(0);
  const payload = JSON.parse(
    new TextDecoder().decode(binary.slice(4, 4 + length)),
  ) as Row;
  return {
    ...index,
    ...payload,
    ...(table === "attachments"
      ? {
          blob: new Blob([binary.slice(4 + length)], {
            type: typeof index.type === "string" ? index.type : undefined,
          }),
        }
      : {}),
  };
}
function cursorFor(table: string, cursor: DBCoreCursor): DBCoreCursor {
  let decoded: unknown;
  return {
    get trans() {
      return cursor.trans;
    },
    get key() {
      return cursor.key;
    },
    get primaryKey() {
      return cursor.primaryKey;
    },
    get value() {
      return decoded;
    },
    get done() {
      return cursor.done;
    },
    continue: (key) => cursor.continue(key),
    advance: (count) => cursor.advance(count),
    continuePrimaryKey: (key, primary) =>
      cursor.continuePrimaryKey(key, primary),
    stop: (value) => cursor.stop(value),
    fail: (error) => cursor.fail(error),
    async next() {
      const next = await cursor.next();
      return cursorFor(table, next);
    },
    start(onNext) {
      return cursor.start(() => {
        const raw: unknown = cursor.value;
        if (!isRow(raw) || !raw.journalCipher) {
          decoded = raw;
          onNext();
          return;
        }
        void Dexie.waitFor(decode(table, raw))
          .then((value) => {
            decoded = value;
            onNext();
          })
          .catch((error) =>
            cursor.fail(
              error instanceof Error
                ? error
                : new Error("Could not decrypt the journal"),
            ),
          );
      });
    },
  };
}
export function installVault(db: Dexie) {
  db.use({
    stack: "dbcore",
    name: "journal-vault",
    level: 1,
    create: (core) => ({
      ...core,
      transaction(stores, mode, options) {
        const names =
          mode === "readwrite" && stores.some((name) => indexFields[name])
            ? [...new Set([...stores, "vault"])]
            : stores;
        return core.transaction(names, mode, options);
      },
      table(name): DBCoreTable {
        const table = core.table(name);
        if (!indexFields[name]) return table;
        return {
          ...table,
          async get(req) {
            const value: unknown = await table.get(req);
            return Dexie.waitFor(decode(name, value));
          },
          async getMany(req) {
            const values: unknown[] = await table.getMany(req);
            return Dexie.waitFor(
              Promise.all(values.map((value) => decode(name, value))),
            );
          },
          async query(req) {
            const response = await table.query(req);
            if (!req.values) return response;
            return {
              result: await Dexie.waitFor(
                Promise.all(
                  response.result.map((value) => decode(name, value)),
                ),
              ),
            };
          },
          async openCursor(req) {
            const cursor = await table.openCursor(req);
            return cursor && req.values ? cursorFor(name, cursor) : cursor;
          },
          async mutate(req) {
            if (
              !dataKey &&
              (vaultRequired ||
                (await core
                  .table("vault")
                  .get({ key: "vault", trans: req.trans })))
            )
              throw Error("Journal vault is locked");
            if (!dataKey || (req.type !== "add" && req.type !== "put"))
              return table.mutate(req);
            const key = dataKey;
            const values = await Dexie.waitFor(
              Promise.all(req.values.map((value) => encode(name, value, key))),
            );
            return table.mutate({ ...req, values });
          },
        };
      },
    }),
  });
}
