import { expect, it } from "vitest";
import { exportArchive, readArchive, richHTML, type Archive } from "./archive";
import { importFiles, rowsCSV } from "./importers";
import { mergeEntries } from "./sync";
import { openFile, sealFile } from "../data/crypto";
import { paragraph, type Entry } from "../data/types";
import { createIndex, searchEntries, statistics } from "../features/queries";
const entry = (id = "test", date = "2026-04-03", updatedAt = 2): Entry => ({
  id,
  date,
  time: "10:30",
  title: "Harbor",
  plainText: "Quiet lavender market",
  contentJSON: paragraph("Quiet lavender market"),
  tagIds: [],
  personIds: [],
  trackerValues: {},
  createdAt: 1,
  updatedAt,
});
const archive: Archive = {
  schemaVersion: 1,
  entries: [entry()],
  people: [],
  tags: [],
  templates: [],
  attachments: [
    {
      id: "photo",
      entryId: "test",
      order: 0,
      type: "text/plain",
      size: 6,
      blob: new Blob(["memory"]),
      name: "memo.txt",
      createdAt: 1,
    },
  ],
};
it.each(["json", "zip"] as const)(
  "round trips %s records and binary attachments",
  async (format) => {
    const restored = await readArchive(
      await exportArchive(format, archive),
      format === "zip",
    );
    expect(restored.entries).toEqual(archive.entries);
    expect(await restored.attachments[0].blob.text()).toBe("memory");
  },
);
it("escapes document content and rejects active link schemes", () => {
  expect(
    richHTML({
      type: "text",
      text: "<script>x</script>",
      marks: [
        { type: "bold" },
        { type: "link", attrs: { href: "javascript:run()" } },
      ],
    }),
  ).toBe("<strong>&lt;script&gt;x&lt;/script&gt;</strong>");
});
it("handles quoted and multiline Daylio fields and generates stable import IDs", async () => {
  const raw =
    'full_date,mood,note,activities\r\n2026-04-03,good,"First, line\nSecond line",walking';
  expect(rowsCSV(raw)[1][2]).toBe("First, line\nSecond line");
  const file = new File([raw], "daylio.csv");
  const first = await importFiles("daylio", [file, file]);
  const second = await importFiles("daylio", [file]);
  expect(first.archive.entries).toHaveLength(1);
  expect(first.archive.entries[0].id).toBe(second.archive.entries[0].id);
  expect(first.archive.tags.map((t) => t.name)).toContain("walking");
});
it("searches prefixes with metadata and filters by date and attachment", () => {
  const entries = [entry(), entry("other", "2026-04-02")];
  const index = createIndex(entries, [], []);
  expect(
    searchEntries(
      index,
      entries,
      "laven",
      { from: "2026-04-03", media: true },
      new Set(["test"]),
    ).map((e) => e.id),
  ).toEqual(["test"]);
  expect(statistics(entries, "2026-04-03").current).toBe(2);
});
it("chooses the newer update, records competing changes and honors tombstones", () => {
  const local = entry(),
    remote = { ...entry("test", "2026-04-03", 3), title: "New" };
  const result = mergeEntries([local], [remote], 1);
  expect(result.entries).toEqual([remote]);
  expect(result.conflicts).toHaveLength(1);
  expect(mergeEntries([local], [remote], 1, ["test"]).entries).toEqual([]);
});
it("authenticates archive bytes and rejects a different password", async () => {
  const sealed = await sealFile(
    new Blob(["private entry"]),
    "correct-password",
  );
  expect(await (await openFile(sealed, "correct-password")).text()).toBe(
    "private entry",
  );
  await expect(openFile(sealed, "wrong-password")).rejects.toThrow();
});
