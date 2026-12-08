import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { db } from "../data/db";
import {
  localDate,
  moveDay,
  paragraph,
  type Entry,
  type Tag,
} from "../data/types";
import { Button } from "../design/ui";
import { Heading } from "./Views";
export const stories = [
  [
    "First light at the harbor",
    "The water was still before the ferries started moving. I took my coffee outside and watched the sky change.",
    "Seattle",
    47.6062,
    -122.3321,
    "United States",
  ],
  [
    "The long way home",
    "I left the train a stop early and walked through the market. The flower seller had buckets of lavender at her feet.",
    "Portland",
    45.5152,
    -122.6784,
    "United States",
  ],
  [
    "Saturday in the rain",
    "We spent the afternoon reading at the bakery. By the time we left, the rain had softened to a mist.",
    "Vancouver",
    49.2827,
    -123.1207,
    "Canada",
  ],
  [
    "A recipe worth keeping",
    "Soup, toasted bread, and an unhurried dinner. I wrote down the small changes so I can make it the same way next time.",
    "Victoria",
    48.4284,
    -123.3656,
    "Canada",
  ],
] as const;
async function samplePhoto(index: number) {
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 450;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const gradient = ctx.createLinearGradient(0, 0, 0, 450);
  gradient.addColorStop(
    0,
    ["#c7d6ce", "#d9bca6", "#aabcc9", "#dfc9a0"][index % 4],
  );
  gradient.addColorStop(1, "#f6e7cc");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 720, 450);
  ctx.fillStyle = "#f7e2ae";
  ctx.beginPath();
  ctx.arc(520 - index * 70, 103, 40, 0, Math.PI * 2);
  ctx.fill();
  for (const [depth, color] of [
    "#a0a998",
    "#708a80",
    "#42635d",
    "#2d4844",
  ].entries()) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, 450);
    for (let x = 0; x <= 720; x += 12)
      ctx.lineTo(
        x,
        206 +
          depth * 51 +
          Math.sin(x / 95 + depth + index) * 36 +
          Math.cos(x / 42 + depth) * 12,
      );
    ctx.lineTo(720, 450);
    ctx.closePath();
    ctx.fill();
  }
  return new Promise<Blob | undefined>((resolve) =>
    canvas.toBlob((blob) => resolve(blob ?? undefined), "image/png"),
  );
}
export default function Demo() {
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  async function seed() {
    setBusy(true);
    setError(false);
    try {
      const tags: Tag[] = [
        { id: "demo-life", name: "Everyday", color: "#648777", type: "tag" },
        { id: "demo-outside", name: "Outside", color: "#ac735b", type: "tag" },
        { id: "demo-sleep", name: "Sleep", color: "#7474a6", type: "number" },
      ];
      const today = localDate(),
        now = Date.now();
      const dates = [
        0, -1, -2, -3, -6, -12, -16, -29, -38, -52, -64, -88, -103, -140, -180,
        -224, -260, -300, -340, -372,
      ];
      const entries: Entry[] = dates.map((offset, i) => {
        const [title, plainText, name, lat, lng, country] =
          stories[i % stories.length];
        const date =
          i === dates.length - 1
            ? +today.slice(0, 4) - 1 + today.slice(4)
            : moveDay(today, offset);
        return {
          id: "demo-" + i,
          date,
          time: "09:15",
          createdAt: now + offset * 86400000,
          updatedAt: now,
          title,
          plainText,
          contentJSON: paragraph(plainText),
          tagIds: [tags[i % 2].id, tags[2].id],
          personIds: [],
          trackerValues: { "demo-sleep": 6 + (i % 4) },
          rating: 3 + (i % 3),
          location: { name, lat, lng, country },
          favorite: i % 5 === 0,
        };
      });
      const media = await Promise.all(
        entries.slice(0, 4).map(async (entry, index) => ({
          entry,
          blob: await samplePhoto(index),
        })),
      );
      await db.transaction(
        "rw",
        db.entries,
        db.tags,
        db.attachments,
        async () => {
          for (const tag of tags)
            if (!(await db.tags.get(tag.id))) await db.tags.add(tag);
          for (const entry of entries)
            if (
              !(await db.entries.get(entry.id)) &&
              !(await db.entries.where("date").equals(entry.date).count())
            )
              await db.entries.add(entry);
          for (const { entry, blob } of media) {
            const id = entry.id + "-art";
            if (
              blob &&
              (await db.entries.get(entry.id)) &&
              !(await db.attachments.get(id))
            )
              await db.attachments.add({
                id,
                entryId: entry.id,
                blob,
                type: "image/png",
                name: "Landscape study.png",
                size: blob.size,
                createdAt: entry.createdAt,
                order: 0,
              });
          }
        },
      );
      void nav("/");
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="page stack">
      <Heading
        title="Demo journal"
        description="Add sample entries, locations, and tracker values. Existing entries stay in place."
      />
      <div className="row">
        <Button variant="primary" loading={busy} onClick={() => void seed()}>
          Add demo entries
        </Button>
        <Button onClick={() => void nav("/settings")}>Cancel</Button>
      </div>
      {error && <p role="alert">Couldn’t add demo entries. Try again.</p>}
    </section>
  );
}
