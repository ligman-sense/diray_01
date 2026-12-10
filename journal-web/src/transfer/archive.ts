import { exportPortable } from "./portable";
import { displayDate } from "../data/days";
import JSZip from "jszip";
import type {
  Attachment,
  Entry,
  Person,
  Tag,
  Template,
  Settings,
} from "../data/types";
export type Archive = {
  schemaVersion: 1;
  entries: Entry[];
  tags: Tag[];
  people: Person[];
  templates: Template[];
  attachments: Attachment[];
  settings?: Partial<Settings>;
  deletedIds?: string[];
};
export type Format = "portable" | "txt" | "html" | "json" | "zip" | "pdf" | "docx";
export type ExportOptions = { cover?: boolean; pageNumbers?: boolean };
export const escapeHTML = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ] ?? "",
  );
export const ordered = (entries: Entry[]) =>
  [...entries].sort(
    (a, b) =>
      (a.date + a.time).localeCompare(b.date + b.time) ||
      a.id.localeCompare(b.id),
  );
const safeColor = (value: unknown) =>
  typeof value === "string" && /^#[a-f\d]{6}$/i.test(value) ? value : undefined;
const safeId = (value: string) => /^[\w-]{1,120}$/.test(value);
const image = (a: Attachment) =>
  /^image\/(png|jpeg|webp|gif|avif|bmp)$/i.test(a.type);
const encode = async (blob: Blob) => {
  const data = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < data.length; i += 0x8000)
    binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  return btoa(binary);
};
export function richHTML(node: Entry["contentJSON"]): string {
  let result =
    node.text !== undefined
      ? escapeHTML(node.text)
      : (node.content?.map(richHTML).join("") ?? "");
  for (const mark of node.marks ?? []) {
    const tag = (
      {
        bold: "strong",
        italic: "em",
        underline: "u",
        strike: "s",
        code: "code",
      } as Record<string, string>
    )[mark.type ?? ""];
    const color = safeColor(mark.attrs?.color);
    if (tag) result = "<" + tag + ">" + result + "</" + tag + ">";
    else if (mark.type === "highlight")
      result =
        "<mark" +
        (color ? ' style="background:' + color + '"' : "") +
        ">" +
        result +
        "</mark>";
    else if (mark.type === "textStyle" && color)
      result = '<span style="color:' + color + '">' + result + "</span>";
    else if (mark.type === "link") {
      const href = typeof mark.attrs?.href === "string" ? mark.attrs.href : "";
      if (/^https?:\/\//i.test(href) || /^\/entry\/[\w-]+$/.test(href))
        result =
          '<a href="' +
          escapeHTML(
            href.startsWith("/entry/") ? "#entry-" + href.slice(7) : href,
          ) +
          '" rel="noreferrer">' +
          result +
          "</a>";
    }
  }
  if (node.type === "hardBreak") return "<br>";
  if (node.type === "horizontalRule") return "<hr>";
  if (node.type === "taskItem")
    result = (node.attrs?.checked ? "☑ " : "☐ ") + result;
  const heading =
    typeof node.attrs?.level === "number"
      ? Math.max(2, Math.min(6, node.attrs.level))
      : 3;
  const tag = (
    {
      paragraph: "p",
      heading: "h" + heading,
      bulletList: "ul",
      orderedList: "ol",
      taskList: "ul",
      taskItem: "li",
      listItem: "li",
      blockquote: "blockquote",
      codeBlock: "pre",
    } as Record<string, string>
  )[node.type ?? ""];
  return tag ? "<" + tag + ">" + result + "</" + tag + ">" : result;
}
function metadata(entry: Entry, tags: Tag[]) {
  return [
    entry.tagIds
      .map((id) => tags.find((t) => t.id === id)?.name)
      .filter(Boolean)
      .join(", "),
    entry.location?.name,
    entry.rating ? "Mood " + entry.rating + "/5" : "",
    entry.weather
      ? entry.weather.description +
        " · " +
        entry.weather.low +
        "–" +
        entry.weather.high +
        " °C"
      : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
type AttachmentMeta = Omit<Attachment, "blob"> & { data?: string };
export async function exportArchive(
  format: Format,
  archive: Archive,
  options: ExportOptions = {},
  progress: (value: number) => void = () => {},
): Promise<Blob> {
  if (format === "portable") return exportPortable(archive);
  const entries = ordered(archive.entries);
  const byEntry = new Map<string, Attachment[]>();
  for (const file of archive.attachments)
    byEntry.set(file.entryId, [...(byEntry.get(file.entryId) ?? []), file]);
  if (format === "txt")
    return new Blob(
      [
        entries
          .map((e) =>
            [
              displayDate(e.date),
              e.title,
              metadata(e, archive.tags),
              e.plainText,
              byEntry
                .get(e.id)
                ?.map((a) => a.name)
                .join(", "),
            ]
              .filter(Boolean)
              .join("\n"),
          )
          .join("\n\n────────\n\n"),
      ],
      { type: "text/plain;charset=utf-8" },
    );
  if (format === "json" || format === "zip") {
    const zip = format === "zip" ? new JSZip() : undefined;
    const attachments: AttachmentMeta[] = [];
    for (const [i, { blob, ...file }] of archive.attachments.entries()) {
      if (!safeId(file.id)) throw Error("Invalid attachment ID");
      if (zip) zip.file("media/" + file.id, blob.arrayBuffer());
      else attachments.push({ ...file, data: await encode(blob) });
      if (zip) attachments.push(file);
      progress(
        Math.round(((i + 1) / Math.max(1, archive.attachments.length)) * 55),
      );
    }
    const raw = JSON.stringify({ ...archive, entries, attachments });
    if (!zip) return new Blob([raw], { type: "application/json" });
    zip.file("journal.json", raw);
    return zip.generateAsync(
      { type: "blob", compression: "DEFLATE" },
      (event) => progress(Math.round(55 + event.percent * 0.45)),
    );
  }
  if (format === "html") {
    const output: string[] = [];
    for (const [i, e] of entries.entries()) {
      const tags = archive.tags
        .filter((t) => e.tagIds.includes(t.id))
        .map(
          (t) =>
            '<span style="border-left:4px solid ' +
            (safeColor(t.color) ?? "#24483f") +
            '">' +
            escapeHTML(t.name) +
            "</span>",
        )
        .join("");
      const media = await Promise.all(
        (byEntry.get(e.id) ?? []).map(async (f) =>
          image(f)
            ? '<img alt="' +
              escapeHTML(f.name) +
              '" src="data:' +
              f.type +
              ";base64," +
              (await encode(f.blob)) +
              '">'
            : '<a download="' +
              escapeHTML(f.name) +
              '" href="data:application/octet-stream;base64,' +
              (await encode(f.blob)) +
              '">' +
              escapeHTML(f.name) +
              "</a>",
        ),
      );
      output.push(
        '<article id="entry-' +
          escapeHTML(e.id) +
          '"><time>' +
          escapeHTML(displayDate(e.date)) +
          "</time><h2>" +
          escapeHTML(e.title || "Untitled entry") +
          "</h2><aside>" +
          escapeHTML(metadata({ ...e, tagIds: [] }, [])) +
          "</aside>" +
          tags +
          richHTML(e.contentJSON) +
          '<div class="media">' +
          media.join("") +
          "</div></article>",
      );
      progress(Math.round(((i + 1) / entries.length) * 100));
    }
    return new Blob(
      [
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>VB Diary</title><style>body{max-width:74ch;margin:2rem auto;padding:1rem;font:18px/1.65 Georgia,serif;background:#fcfaf5;color:#252925}article{margin-top:3rem;border-top:1px solid #ddd;padding-top:1rem;overflow-wrap:anywhere}span{margin-right:.6rem;padding-left:.4rem}img{max-width:100%;max-height:24rem}.media{display:grid;gap:1rem}a{color:#24483f}@media print{nav{display:none}body{background:white}img{break-inside:avoid}}</style><h1>VB Diary</h1><nav aria-label="Entries"><ol>' +
          entries
            .map(
              (e) =>
                '<li><a href="#entry-' +
                escapeHTML(e.id) +
                '">' +
                escapeHTML(
                  displayDate(e.date) + " · " + (e.title || "Untitled entry"),
                ) +
                "</a></li>",
            )
            .join("") +
          "</ol></nav>" +
          output.join("") +
          "</html>",
      ],
      { type: "text/html;charset=utf-8" },
    );
  }
  if (format === "docx") {
    const {
      Document,
      Packer,
      Paragraph,
      TextRun,
      HeadingLevel,
      ImageRun,
      Bookmark,
      InternalHyperlink,
      ExternalHyperlink,
    } = await import("docx");
    const body: InstanceType<typeof Paragraph>[] = [];
    if (options.cover)
      body.push(
        new Paragraph({ text: "VB Diary", heading: HeadingLevel.TITLE }),
      );
    body.push(
      new Paragraph({ text: "Entries", heading: HeadingLevel.HEADING_1 }),
    );
    for (const entry of entries)
      body.push(
        new Paragraph({
          children: [
            new InternalHyperlink({
              anchor: "entry_" + entry.id.replace(/\W/g, ""),
              children: [
                new TextRun({
                  text:
                    displayDate(entry.date) +
                    " · " +
                    (entry.title || "Untitled entry"),
                  style: "Hyperlink",
                }),
              ],
            }),
          ],
        }),
      );
    for (const [i, entry] of entries.entries()) {
      body.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          children: [
            new Bookmark({
              id: "entry_" + entry.id.replace(/\W/g, ""),
              children: [
                new TextRun(
                  displayDate(entry.date) +
                    " · " +
                    (entry.title || "Untitled entry"),
                ),
              ],
            }),
          ],
        }),
      );
      body.push(
        new Paragraph({
          children: [
            new TextRun(metadata({ ...entry, tagIds: [] }, [])),
            ...archive.tags
              .filter((t) => entry.tagIds.includes(t.id))
              .map(
                (t) =>
                  new TextRun({
                    text: "  " + t.name,
                    color: safeColor(t.color)?.slice(1),
                    bold: true,
                  }),
              ),
          ],
        }),
      );
      type Run =
        | InstanceType<typeof TextRun>
        | InstanceType<typeof ExternalHyperlink>
        | InstanceType<typeof InternalHyperlink>;
      function runs(node: Entry["contentJSON"]): Run[] {
        if (node.type === "hardBreak") return [new TextRun({ break: 1 })];
        if (node.text === undefined) return node.content?.flatMap(runs) ?? [];
        const marks = node.marks ?? [];
        const has = (mark: string) => marks.some((v) => v.type === mark);
        const run = new TextRun({
          text: node.text,
          bold: has("bold"),
          italics: has("italic"),
          strike: has("strike"),
          underline: has("underline") ? {} : undefined,
          color: safeColor(
            marks.find((v) => v.type === "textStyle")?.attrs?.color,
          )?.slice(1),
          shading: has("highlight")
            ? {
                fill:
                  safeColor(
                    marks.find((v) => v.type === "highlight")?.attrs?.color,
                  )?.slice(1) ?? "FFEB9C",
              }
            : undefined,
        });
        const href = marks.find((v) => v.type === "link")?.attrs?.href;
        if (typeof href === "string" && /^https?:\/\//i.test(href))
          return [new ExternalHyperlink({ link: href, children: [run] })];
        if (typeof href === "string" && /^\/entry\/[\w-]+$/.test(href))
          return [
            new InternalHyperlink({
              anchor: "entry_" + href.slice(7).replace(/\W/g, ""),
              children: [run],
            }),
          ];
        return [run];
      }
      function blocks(node: Entry["contentJSON"], depth = 0): void {
        if (
          node.type === "bulletList" ||
          node.type === "taskList" ||
          node.type === "orderedList"
        ) {
          node.content?.forEach((item, index) => {
            body.push(
              new Paragraph({
                indent: { left: (depth + 1) * 340 },
                children: [
                  new TextRun(
                    node.type === "orderedList"
                      ? index + 1 + ". "
                      : node.type === "taskList"
                        ? item.attrs?.checked
                          ? "☑ "
                          : "☐ "
                        : "• ",
                  ),
                  ...(item.content
                    ?.filter((n) => n.type === "paragraph")
                    .flatMap(runs) ?? []),
                ],
              }),
            );
            item.content
              ?.filter((n) => n.type !== "paragraph")
              .forEach((n) => blocks(n, depth + 1));
          });
          return;
        }
        if (node.type === "doc" || node.type === "blockquote") {
          node.content?.forEach((n) => blocks(n, depth));
          return;
        }
        body.push(
          new Paragraph({
            children: runs(node),
            heading:
              node.type === "heading" ? HeadingLevel.HEADING_2 : undefined,
          }),
        );
      }
      blocks(entry.contentJSON);
      for (const file of byEntry.get(entry.id) ?? []) {
        if (image(file)) {
          const thumbnail = await raster(file.blob);
          if (thumbnail) {
            body.push(
              new Paragraph({
                children: [
                  new ImageRun({
                    type: "jpg",
                    data: new Uint8Array(await thumbnail.blob.arrayBuffer()),
                    transformation: {
                      width: thumbnail.width,
                      height: thumbnail.height,
                    },
                  }),
                ],
              }),
            );
            continue;
          }
        }
        body.push(new Paragraph({ text: file.name }));
      }
      progress(Math.round(((i + 1) / entries.length) * 100));
    }
    return Packer.toBlob(new Document({ sections: [{ children: body }] }));
  }
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF();
  let y = 24;
  const write = (value: string, size: number, bold = false) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    for (const line of pdf.splitTextToSize(value, 166) as string[]) {
      if (y > 272) {
        pdf.addPage();
        y = 24;
      }
      pdf.text(line, 22, y);
      y += size * 0.46;
    }
  };
  if (options.cover) {
    y = 100;
    write("VB Diary", 36, true);
    write(entries.length + " entries", 14);
    if (entries.length) pdf.addPage();
    y = 24;
  }
  for (const [i, entry] of entries.entries()) {
    if (y > 220) {
      pdf.addPage();
      y = 24;
    }
    write(displayDate(entry.date), 11);
    write(entry.title || "Untitled entry", 20, true);
    const details = metadata(entry, archive.tags);
    if (details) write(details, 10);
    y += 3;
    write(entry.plainText, 11);
    for (const file of byEntry.get(entry.id) ?? []) {
      const thumbnail = image(file) ? await raster(file.blob) : undefined;
      if (thumbnail) {
        const width = Math.min(90, thumbnail.width / 3);
        const height = (width * thumbnail.height) / thumbnail.width;
        if (y + height > 272) {
          pdf.addPage();
          y = 24;
        }
        pdf.addImage(
          new Uint8Array(await thumbnail.blob.arrayBuffer()),
          "JPEG",
          22,
          y,
          width,
          height,
        );
        y += height + 5;
      } else write(file.name, 10);
    }
    y += 9;
    progress(Math.round(((i + 1) / entries.length) * 100));
  }
  if (options.pageNumbers)
    for (let page = 1; page <= pdf.getNumberOfPages(); page++) {
      pdf.setPage(page);
      pdf.setFontSize(9);
      pdf.text(String(page), 188, 284, { align: "right" });
    }
  return pdf.output("blob");
}
async function raster(blob: Blob) {
  if (
    typeof OffscreenCanvas === "undefined" ||
    typeof createImageBitmap === "undefined"
  )
    return undefined;
  try {
    const bitmap = await createImageBitmap(blob);
    const ratio = Math.min(1, 380 / bitmap.width, 240 / bitmap.height);
    const width = Math.max(1, Math.round(bitmap.width * ratio)),
      height = Math.max(1, Math.round(bitmap.height * ratio));
    const canvas = new OffscreenCanvas(width, height),
      ctx = canvas.getContext("2d");
    if (!ctx) {
      bitmap.close();
      return undefined;
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    return {
      width,
      height,
      blob: await canvas.convertToBlob({ type: "image/jpeg", quality: 0.83 }),
    };
  } catch {
    return undefined;
  }
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
const ids = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.every((i) => typeof i === "string" && safeId(i));
function entryRow(value: unknown): value is Entry {
  return (
    object(value) &&
    typeof value.id === "string" &&
    safeId(value.id) &&
    typeof value.date === "string" &&
    /^\d{4}-\d\d-\d\d$/.test(value.date) &&
    typeof value.time === "string" &&
    /^\d\d:\d\d$/.test(value.time) &&
    Number.isFinite(value.createdAt) &&
    Number.isFinite(value.updatedAt) &&
    typeof value.title === "string" &&
    typeof value.plainText === "string" &&
    object(value.contentJSON) &&
    value.contentJSON.type === "doc" &&
    ids(value.tagIds) &&
    ids(value.personIds) &&
    object(value.trackerValues)
  );
}
export async function readArchive(
  file: Blob,
  zipFormat: boolean,
): Promise<Archive> {
  const zip = zipFormat
    ? await JSZip.loadAsync(await file.arrayBuffer())
    : undefined;
  const json = zip
    ? await zip.file("journal.json")?.async("string")
    : await file.text();
  if (!json) throw Error("Archive does not contain journal.json");
  const obj: unknown = JSON.parse(json);
  if (
    !object(obj) ||
    obj.schemaVersion !== 1 ||
    !Array.isArray(obj.entries) ||
    !obj.entries.every(entryRow) ||
    !Array.isArray(obj.attachments)
  )
    throw Error("Invalid Journal archive");
  const entries = new Set(obj.entries.map((e) => e.id));
  const attachments: Attachment[] = await Promise.all(
    obj.attachments.map(async (f: unknown) => {
      if (
        !object(f) ||
        typeof f.id !== "string" ||
        !safeId(f.id) ||
        typeof f.entryId !== "string" ||
        !entries.has(f.entryId) ||
        typeof f.name !== "string" ||
        typeof f.type !== "string" ||
        typeof f.order !== "number"
      )
        throw Error("Invalid attachment record");
      const binary = zip
        ? await zip.file("media/" + f.id)?.async("arraybuffer")
        : typeof f.data === "string"
          ? Uint8Array.from(atob(f.data), (x) => x.charCodeAt(0)).buffer
          : undefined;
      if (!binary) throw Error("Missing attachment data");
      return {
        id: f.id,
        entryId: f.entryId,
        name: f.name,
        type: f.type,
        order: f.order,
        size: binary.byteLength,
        createdAt: typeof f.createdAt === "number" ? f.createdAt : 0,
        blob: new Blob([binary], { type: f.type }),
      };
    }),
  );
  const validRows = (value: unknown) =>
    Array.isArray(value)
      ? value.filter(
          (item) =>
            object(item) && typeof item.id === "string" && safeId(item.id),
        )
      : [];
  return {
    schemaVersion: 1,
    entries: obj.entries,
    attachments,
    tags: validRows(obj.tags).filter(
      (t) =>
        typeof t.name === "string" &&
        safeColor(t.color) &&
        ["tag", "number", "stars"].includes(String(t.type)),
    ) as Tag[],
    people: validRows(obj.people).filter(
      (t) => typeof t.name === "string",
    ) as Person[],
    templates: validRows(obj.templates).filter(
      (t) =>
        typeof t.title === "string" && object(t.contentJSON) && ids(t.tagIds),
    ) as Template[],
    settings: object(obj.settings)
      ? (obj.settings as Partial<Settings>)
      : undefined,
    deletedIds: ids(obj.deletedIds) ? obj.deletedIds : undefined,
  };
}
