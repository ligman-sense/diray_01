import MiniSearch from "minisearch";
import {
  localDate,
  moveDay,
  wordCount,
  type Entry,
  type Person,
  type Tag,
} from "../data/types";
export type Filters = {
  from?: string;
  to?: string;
  tag?: string;
  person?: string;
  rating?: number;
  media?: boolean;
  onlyFavorites?: boolean;
};
export function createIndex(entries: Entry[], tags: Tag[], people: Person[]) {
  const names = new Map(
    [...tags, ...people].map((item) => [item.id, item.name]),
  );
  const index = new MiniSearch({
    fields: ["title", "plainText", "labels", "place"],
  });
  index.addAll(
    entries.map((e) => ({
      id: e.id,
      title: e.title,
      plainText: e.plainText,
      place: e.location?.name ?? "",
      labels: [...e.tagIds, ...e.personIds]
        .map((id) => names.get(id) ?? "")
        .join(" "),
    })),
  );
  return index;
}
export function searchEntries(
  index: ReturnType<typeof createIndex>,
  entries: Entry[],
  text: string,
  filters: Filters,
  attachments: Set<unknown>,
) {
  const hits = text.trim()
    ? new Set(
        index
          .search(text, { prefix: true, fuzzy: 0.15, combineWith: "AND" })
          .map((hit) => hit.id),
      )
    : undefined;
  return entries.filter(
    (e) =>
      (!hits || hits.has(e.id)) &&
      (!filters.from || e.date >= filters.from) &&
      (!filters.to || e.date <= filters.to) &&
      (!filters.tag || e.tagIds.includes(filters.tag)) &&
      (!filters.person || e.personIds.includes(filters.person)) &&
      (!filters.rating || e.rating === filters.rating) &&
      (!filters.media || attachments.has(e.id)) &&
      (!filters.onlyFavorites || e.favorite),
  );
}
export function statistics(entries: Entry[], today = localDate()) {
  const dates = new Set(entries.map((e) => e.date));
  const months = new Map<string, number>();
  const ratings = entries.flatMap((e) => (e.rating ? [e.rating] : []));
  for (const { date } of entries) {
    const month = date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + 1);
  }
  let previous = "",
    run = 0,
    longest = 0,
    current = 0;
  for (const date of [...dates].sort()) {
    run = previous && moveDay(previous, 1) === date ? run + 1 : 1;
    longest = Math.max(longest, run);
    previous = date;
  }
  let cursor = dates.has(today) ? today : moveDay(today, -1);
  while (dates.has(cursor)) {
    current++;
    cursor = moveDay(cursor, -1);
  }
  return {
    dates,
    months,
    current,
    longest,
    words: entries.reduce((sum, e) => sum + wordCount(e.plainText), 0),
    mood: ratings.length
      ? ratings.reduce((a, b) => a + b, 0) / ratings.length
      : 0,
  };
}
