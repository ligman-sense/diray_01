import { isPortable, readPortable } from "./portable";
import JSZip from "jszip";
import { marked } from "marked";
import {
  localDate,
  localTime,
  paragraph,
  type Entry,
  type Tag,
  type Person,
} from "../data/types";
import { readArchive, type Archive } from "./archive";
export type Source =
  | "auto"
  | "journal"
  | "portable"
  | "dayone"
  | "journey"
  | "daylio"
  | "evernote"
  | "diaro"
  | "diarly"
  | "daybook"
  | "apple"
  | "text";
export const sources: Record<Source, string> = {
  auto: "Detect source",
  portable: "VB Diary JSON",
  journal: "Journal JSON or ZIP",
  dayone: "Day One",
  journey: "Journey",
  daylio: "Daylio CSV",
  evernote: "Evernote ENEX",
  diaro: "Diaro",
  diarly: "Diarly",
  daybook: "Daybook",
  apple: "Apple Journal HTML",
  text: "Text or Markdown",
};
type Draft = {
  title?: string;
  text: string;
  date?: string;
  tags?: string[];
  people?: string[];
  rating?: number;
  location?: string;
  files?: File[];
};
type Reader = (file: File) => Promise<Draft[]>;
const row = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
const string = (value: unknown) => (typeof value === "string" ? value : "");
const names = (value: unknown) =>
  Array.isArray(value)
    ? value
        .map((item) => string(item) || string(row(item).name))
        .filter(Boolean)
    : typeof value === "string"
      ? value
          .split(/[;,]/)
          .map((v) => v.trim())
          .filter(Boolean)
      : [];
export function rowsCSV(text: string) {
  const rows: string[][] = [];
  let fields: string[] = [],
    value = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (!quoted && char === ",") {
      fields.push(value);
      value = "";
    } else if (!quoted && (char === "\n" || char === "\r")) {
      if (char === "\r" && text[i + 1] === "\n") i++;
      fields.push(value);
      if (fields.some(Boolean)) rows.push(fields);
      value = "";
      fields = [];
    } else value += char;
  }
  fields.push(value);
  if (fields.some(Boolean)) rows.push(fields);
  return rows;
}
const dateValue = (value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value))
    return new Date(value < 1e12 ? value * 1000 : value).toISOString();
  const input = string(value);
  if (/^\d{8}T\d{6}Z$/.test(input))
    return input.replace(
      /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,
      "$1-$2-$3T$4:$5:$6Z",
    );
  return input;
};
function normalize(value: unknown): Draft {
  const v = row(value),
    loc = row(v.location);
  return {
    title: string(v.title ?? v.subject ?? v.name),
    text: string(
      v.text ??
        v.body ??
        v.content ??
        v.markdown ??
        v.note ??
        v.description ??
        v.entry,
    ),
    date: dateValue(
      v.creationDate ??
        v.date ??
        v.createdAt ??
        v.datetime ??
        v.timestamp ??
        v.created_at,
    ),
    tags: names(v.tags ?? v.labels),
    people: names(v.people),
    rating: typeof v.rating === "number" ? v.rating : undefined,
    location: string(loc.placeName ?? loc.name ?? v.location ?? v.place),
  };
}
function textOnly(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc
    .querySelectorAll("script,style,iframe,object")
    .forEach((node) => node.remove());
  doc
    .querySelectorAll("p,div,br,li,h1,h2,h3")
    .forEach((node) => node.append(doc.createTextNode("\n")));
  return (doc.body.textContent ?? "").trim();
}
const structured =
  (mode: Source): Reader =>
  async (file) => {
    const zipped = file.name.toLowerCase().endsWith(".zip");
    const zip = zipped
      ? await JSZip.loadAsync(await file.arrayBuffer())
      : undefined;
    const files = zip
      ? Object.values(zip.files).filter(
          (item) => !item.dir && item.name.toLowerCase().endsWith(".json"),
        )
      : [];
    const input = zip
      ? await Promise.all(files.map((item) => item.async("string")))
      : [await file.text()];
    const result: Draft[] = [];
    for (const raw of input) {
      const parsed: unknown = JSON.parse(raw),
        obj = row(parsed);
      const candidates = Array.isArray(parsed)
        ? parsed
        : (obj.entries ??
          obj.journalEntries ??
          obj.records ??
          obj.data ??
          obj.notes ??
          obj.items ?? [obj]);
      if (!Array.isArray(candidates)) continue;
      for (const source of candidates) {
        const draft = normalize(source),
          record = row(source);
        if (!draft.text && !draft.title) continue;
        if (mode === "dayone" && !draft.title)
          draft.title = draft.text
            .split("\n")[0]
            .replace(/^#+\s*/, "")
            .slice(0, 125);
        if (zip) {
          const media = [
            record.photos,
            record.videos,
            record.audios,
            record.attachments,
          ].flatMap((v) => (Array.isArray(v) ? v : []));
          draft.files = [];
          for (const item of media) {
            const m = row(item),
              id = string(m.md5 ?? m.identifier),
              name = string(m.filename ?? m.fileName ?? m.name ?? item);
            const target = Object.values(zip.files).find(
              (f) =>
                !f.dir &&
                ((name && f.name.split("/").at(-1) === name) ||
                  (id &&
                    f.name
                      .split("/")
                      .at(-1)
                      ?.startsWith(id + "."))),
            );
            if (target) {
              const base = target.name.split("/").at(-1) ?? "attachment";
              const type = base.endsWith(".png")
                ? "image/png"
                : /\.jpe?g$/i.test(base)
                  ? "image/jpeg"
                  : "application/octet-stream";
              draft.files.push(
                new File([await target.async("arraybuffer")], base, { type }),
              );
            }
          }
        }
        result.push(draft);
      }
    }
    return result;
  };
const parsers: Partial<Record<Source, Reader>> = {
  dayone: structured("dayone"),
  journey: structured("journey"),
  diaro: async (file) => {
    if (!file.name.toLowerCase().endsWith(".xml"))
      return structured("diaro")(file);
    const root = new DOMParser().parseFromString(
      await file.text(),
      "application/xml",
    );
    return Array.from(root.querySelectorAll("entry")).map((e) => ({
      title: e.querySelector("title")?.textContent ?? "",
      text: e.querySelector("text,content")?.textContent ?? "",
      date: e.querySelector("date")?.textContent ?? "",
    }));
  },
  diarly: structured("diarly"),
  daybook: structured("daybook"),
  daylio: async (file) => {
    const [header, ...rows] = rowsCSV(
      (await file.text()).replace(/^\uFEFF/, ""),
    );
    if (!header) return [];
    return rows.map((values) => {
      const v = Object.fromEntries(
        header.map((h, i) => [h.trim().toLowerCase(), values[i] ?? ""]),
      );
      return {
        date: v.full_date || v.date,
        title: v.note_title,
        text: v.note ?? "",
        tags: [
          ...names(v.activities?.replace(/\s*\|\s*/g, ",")),
          ...names(v.mood),
        ],
      };
    });
  },
  evernote: async (file) => {
    const xml = new DOMParser().parseFromString(
      await file.text(),
      "application/xml",
    );
    if (xml.querySelector("parsererror")) throw Error("Invalid ENEX file");
    return Array.from(xml.querySelectorAll("note")).map((note) => ({
      title: note.querySelector("title")?.textContent ?? "",
      text: textOnly(note.querySelector("content")?.textContent ?? ""),
      tags: Array.from(
        note.querySelectorAll("tag"),
        (tag) => tag.textContent ?? "",
      ).filter(Boolean),
      date: dateValue(note.querySelector("created")?.textContent),
      files: Array.from(note.querySelectorAll("resource")).flatMap(
        (resource) => {
          const binary = resource
            .querySelector("data")
            ?.textContent?.replace(/\s/g, "");
          if (!binary) return [];
          return [
            new File(
              [Uint8Array.from(atob(binary), (x) => x.charCodeAt(0))],
              resource.querySelector("file-name")?.textContent ??
                "Evernote attachment",
              { type: resource.querySelector("mime")?.textContent ?? "" },
            ),
          ];
        },
      ),
    }));
  },
  apple: async (file) => {
    const doc = new DOMParser().parseFromString(await file.text(), "text/html");
    const articles = Array.from(doc.querySelectorAll("article"));
    return (articles.length ? articles : [doc.body]).map((article) => ({
      title: article.querySelector("h1,h2")?.textContent ?? "",
      text: textOnly(article.innerHTML),
      date:
        article.querySelector("time")?.getAttribute("datetime") ??
        file.name.match(/\d{4}-\d\d-\d\d/)?.[0],
    }));
  },
  text: async (file) => [
    {
      title: file.name.replace(/\.[^.]+$/, ""),
      text: file.name.toLowerCase().endsWith(".md")
        ? textOnly(marked.parse(await file.text(), { async: false }))
        : await file.text(),
      date: file.name.match(/\d{4}-\d\d-\d\d/)?.[0],
    },
  ],
};
const encoder = new TextEncoder();
async function identifier(text: string) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))),
    (n) => n.toString(16).padStart(2, "0"),
  ).join("");
}
export async function importFiles(source: Source, files: File[]) {
  const result: Archive = {
    schemaVersion: 1,
    entries: [],
    tags: [],
    people: [],
    templates: [],
    attachments: [],
  };
  const warnings: string[] = [];
  const portable = { entries: [] as Entry[], tags: [] as Tag[], invalid: 0 };
  for (const file of files) {
    try {
      const ext = file.name.split(".").at(-1)?.toLowerCase();
      if (source === "portable" || (source === "auto" && ext === "json")) {
        const json: unknown = JSON.parse((await file.text()).replace(/^\uFEFF/, ""));
        if (source === "portable" || isPortable(json)) {
          const parsed = await readPortable(json);
          portable.entries.push(...parsed.entries);
          portable.tags.push(...parsed.tags);
          portable.invalid += parsed.invalid.length;
          warnings.push(...parsed.invalid.map((message) => file.name + ": " + message));
          continue;
        }
      }
      let mode = source;
      if (mode === "auto")
        mode =
          ext === "csv"
            ? "daylio"
            : ext === "enex"
              ? "evernote"
              : ext === "html"
                ? "apple"
                : ext === "xml"
                  ? "diaro"
                  : ext === "json" || ext === "zip"
                    ? "journal"
                    : "text";
      if (mode === "journal") {
        try {
          const archive = await readArchive(file, ext === "zip");
          result.entries.push(...archive.entries);
          result.tags.push(...archive.tags);
          result.people.push(...archive.people);
          result.templates.push(...archive.templates);
          result.attachments.push(...archive.attachments);
          result.deletedIds = [
            ...new Set([
              ...(result.deletedIds ?? []),
              ...(archive.deletedIds ?? []),
            ]),
          ];
          continue;
        } catch (error) {
          if (source !== "auto") throw error;
          mode = ext === "zip" ? "dayone" : "journey";
        }
      }
      const drafts = (await parsers[mode]?.(file)) ?? [];
      if (!drafts.length) {
        warnings.push(file.name + ": no entries found.");
        continue;
      }
      for (const draft of drafts) {
        const parsed = draft.date
          ? new Date(draft.date)
          : new Date(file.lastModified);
        const valid = Number.isNaN(+parsed)
          ? new Date(file.lastModified)
          : parsed;
        const date =
          draft.date?.match(/^\d{4}-\d\d-\d\d/)?.[0] ?? localDate(valid);
        const tagIds = await Promise.all(
          (draft.tags ?? []).map(async (name) => {
            const id = await identifier("tag:" + name.toLowerCase());
            result.tags.push({
              id,
              name,
              color: "#648777",
              type: "tag",
            } as Tag);
            return id;
          }),
        );
        const personIds = await Promise.all(
          (draft.people ?? []).map(async (name) => {
            const id = await identifier("person:" + name.toLowerCase());
            result.people.push({ id, name } as Person);
            return id;
          }),
        );
        const id = await identifier(
          date + "\0" + (draft.title ?? "") + "\0" + draft.text,
        );
        const entry: Entry = {
          id,
          date,
          time: localTime(valid),
          createdAt: +valid,
          updatedAt: +valid,
          title: draft.title ?? "",
          plainText: draft.text,
          contentJSON: paragraph(draft.text),
          tagIds,
          personIds,
          rating: draft.rating,
          location: draft.location ? { name: draft.location } : undefined,
          trackerValues: {},
        };
        result.entries.push(entry);
        for (const [order, media] of (draft.files ?? []).entries())
          result.attachments.push({
            id: await identifier(id + "\0" + order + "\0" + media.name),
            entryId: id,
            type: media.type,
            blob: media,
            name: media.name,
            size: media.size,
            order,
            createdAt: +valid,
          });
      }
    } catch {
      warnings.push(file.name + ": could not read this format.");
    }
  }
  const unique = <T extends { id: string }>(values: T[]) => [
    ...new Map(values.map((value) => [value.id, value])).values(),
  ];
  return {
    archive: {
      ...result,
      entries: unique(result.entries),
      tags: unique(result.tags),
      people: unique(result.people),
      templates: unique(result.templates),
      attachments: unique(result.attachments),
    },
    warnings,
    portable: { ...portable, tags: unique(portable.tags) },
  };
}
