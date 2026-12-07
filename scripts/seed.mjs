import { writeFile } from "node:fs/promises";
const limit = Number(process.argv[2] ?? 120);
if (!Number.isSafeInteger(limit) || limit < 1 || limit > 10000)
  throw Error("Choose an entry count from 1 to 10000.");
const samples = [
  [
    "First light at the harbor",
    "The water was still before the ferries started moving. I took my coffee outside and watched the sky change.",
    "Seattle",
    47.6062,
    -122.3321,
  ],
  [
    "The long way home",
    "I left the train a stop early and walked through the market. The flower seller had buckets of lavender at her feet.",
    "Portland",
    45.5152,
    -122.6784,
  ],
  [
    "Saturday in the rain",
    "We spent the afternoon reading at the bakery. By the time we left, the rain had softened to a mist.",
    "Vancouver",
    49.2827,
    -123.1207,
  ],
  [
    "A recipe worth keeping",
    "Soup, toasted bread, and an unhurried dinner. I wrote down the small changes so I can make it the same way next time.",
    "Victoria",
    48.4284,
    -123.3656,
  ],
];
const tags = [
  { id: "sample-routine", name: "Everyday", color: "#648777", type: "tag" },
  { id: "sample-sleep", name: "Sleep", color: "#7474a6", type: "number" },
];
const entries = Array.from({ length: limit }, (_, i) => {
  const [title, plainText, name, lat, lng] = samples[i % samples.length];
  const stamp = new Date(
      Date.now() - Math.floor(i / 3) * 86400000,
    ).toISOString(),
    date = stamp.slice(0, 10);
  return {
    id: "sample-" + i,
    date,
    time: ["08:10", "13:20", "20:45"][i % 3],
    createdAt: Date.parse(stamp),
    updatedAt: Date.parse(stamp),
    title,
    plainText,
    contentJSON: {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: plainText }] },
      ],
    },
    tagIds: tags.map((t) => t.id),
    personIds: [],
    trackerValues: { "sample-sleep": 5 + (i % 5) },
    rating: 2 + (i % 4),
    location: { name, lat, lng },
  };
});
await writeFile(
  "journal-demo.json",
  JSON.stringify({
    schemaVersion: 1,
    entries,
    tags,
    people: [],
    templates: [],
    attachments: [],
  }),
);
console.log("Wrote " + limit + " sample entries to journal-demo.json.");
