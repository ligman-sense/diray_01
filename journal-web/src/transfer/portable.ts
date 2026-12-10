import { paragraph, type Entry, type Tag } from "../data/types";
import { combineDays } from "../data/days";
import type { Archive } from "./archive";

const marker = "vb-diary-migration";
type PortableEntry = {
  date: string;
  text: string;
  title?: string;
  tags?: string[];
  rating?: number;
  location?: string;
  createdAt?: string;
};
const object = (value: unknown) =>
  value && typeof value === "object" ? value as Record<string, unknown> : {};
export const isPortable = (value: unknown) => object(value).format === marker;

export function portableRecord(entry: Entry, tags: Tag[]): PortableEntry {
  const names = entry.tagIds.flatMap((id) => {
    const tag = tags.find((item) => item.id === id);
    return tag ? [tag.name] : [];
  });
  return {
    date: entry.date,
    text: entry.plainText,
    title: entry.title || undefined,
    tags: names.length ? names : undefined,
    rating: entry.rating,
    location: entry.location?.name || undefined,
    createdAt: Number.isFinite(entry.createdAt)
      ? new Date(entry.createdAt).toISOString()
      : undefined,
  };
}

export function exportPortable(archive: Archive) {
  return new Blob([JSON.stringify({
    format: marker,
    version: 1,
    entries: archive.entries.map((entry) => portableRecord(entry, archive.tags)),
  }, null, 2)], { type: "application/json" });
}

export async function readPortable(value: unknown) {
  const file = object(value);
  if (!isPortable(value) || file.version !== 1 || !Array.isArray(file.entries))
    throw Error("Invalid VB Diary JSON format or version");
  const entries: Entry[] = [];
  const tags = new Map<string, Tag>();
  const invalid: string[] = [];
  for (const [index, value] of file.entries.entries()) {
    const { date, text, title, tags: names, rating, location, createdAt } = object(value);
    const day = typeof date === "string" ? Date.parse(date) : NaN;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) {
      invalid.push(`Entry ${index + 1}: enter a valid date in YYYY-MM-DD format.`);
      continue;
    }
    const stamp = typeof createdAt === "string" ? Date.parse(createdAt) : day;
    if (typeof text !== "string" || (title !== undefined && typeof title !== "string") ||
      (location !== undefined && typeof location !== "string") ||
      (names !== undefined && (!Array.isArray(names) || names.some((name) => typeof name !== "string"))) ||
      (rating !== undefined && (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5)) ||
      (createdAt !== undefined && (typeof createdAt !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(createdAt) || !Number.isFinite(stamp)))) {
      invalid.push(`Entry ${index + 1}: check the text and optional fields.`);
      continue;
    }
    const tagIds = (names ?? []).map((name: string) => {
      const id = "portable-tag-" + encodeURIComponent(name.toLowerCase());
      tags.set(id, { id, name, type: "tag", color: "#648777" });
      return id;
    });
    const bytes = new TextEncoder().encode(JSON.stringify([
      date, text, title || "", [...new Set(tagIds)].sort(), rating ?? null,
      location || "", createdAt ? stamp : null,
    ]));
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    entries.push({
      id: "portable-" + Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join(""),
      date, time: "00:00", createdAt: stamp, updatedAt: stamp,
      title: title || "", plainText: text, contentJSON: paragraph(text),
      tagIds: [...new Set(tagIds)], personIds: [], trackerValues: {}, rating,
      location: location ? { name: location } : undefined,
    });
  }
  return { entries, tags: [...tags.values()], invalid };
}

export function planPortable(entries: Entry[], local: Entry[], imported: string[]) {
  const days = new Map(local.map((entry) => [entry.date, entry]));
  const seen = new Set([...imported, ...local.map((entry) => entry.id)]);
  const accepted: string[] = [];
  const changed = new Map<string, Entry>();
  const merges = new Set<string>();
  for (const entry of entries) {
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    accepted.push(entry.id);
    const current = days.get(entry.date);
    if (current) merges.add(entry.date);
    const next = current ? combineDays([current, entry], [], true).entries[0] : entry;
    days.set(entry.date, next);
    changed.set(entry.date, next);
  }
  return { entries: [...changed.values()], accepted, merges: [...merges].sort(),
    duplicates: entries.length - accepted.length };
}
