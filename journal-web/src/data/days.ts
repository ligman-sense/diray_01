import type { Attachment, Entry } from "./types";

export function displayDate(date: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? date.split("-").reverse().join("/")
    : date;
}

export const lastEntryDateKey = "vb-diary-last-entry-date";

export const dayPath = (date: string) => "/day/" + date;

export function combineDays(entries: Entry[], attachments: Attachment[], inInputOrder = false) {
  const days = new Map<string, Entry>();
  const aliases = new Map<string, string>();
  const ordered = inInputOrder ? entries : [...entries].sort(
    (a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );
  for (const entry of ordered) {
    const first = days.get(entry.date);
    if (!first) {
      days.set(entry.date, { ...entry, deletedAt: undefined });
      continue;
    }
    aliases.set(entry.id, first.id);
    const heading =
      entry.title && entry.title !== first.title ? entry.title : "";
    const distinct =
      entry.plainText.trim() &&
      !("\n\n" + first.plainText.trim() + "\n\n").includes("\n\n" + entry.plainText.trim() + "\n\n") &&
      entry.plainText !== first.plainText;
    days.set(entry.date, {
      ...first,
      title: first.title || entry.title,
      updatedAt: Math.max(first.updatedAt, entry.updatedAt),
      plainText: [
        first.plainText,
        first.title ? heading : "",
        distinct ? entry.plainText : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      contentJSON: {
        type: "doc",
        content: [
          ...(first.contentJSON.content ?? []),
          ...(first.title && heading
            ? [
                {
                  type: "heading",
                  attrs: { level: 2 },
                  content: [{ type: "text", text: heading }],
                },
              ]
            : []),
          ...(distinct ? (entry.contentJSON.content ?? []) : []),
        ],
      },
      tagIds: [...new Set([...first.tagIds, ...entry.tagIds])],
      personIds: [...new Set([...first.personIds, ...entry.personIds])],
      trackerValues: { ...entry.trackerValues, ...first.trackerValues },
      rating: first.rating ?? entry.rating,
      location: first.location ?? entry.location,
      weather: first.weather ?? entry.weather,
      favorite: first.favorite || entry.favorite,
    });
  }
  return {
    entries: [...days.values()],
    attachments: attachments.map((file) => {
      const entryId = aliases.get(file.entryId);
      return entryId ? { ...file, entryId } : file;
    }),
    aliases,
  };
}
