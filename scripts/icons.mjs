import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const svg = await readFile(
  new URL("../public/journal.svg", import.meta.url),
  "utf8",
);
for (const size of [192, 512])
  await sharp(Buffer.from(svg))
    .resize(size)
    .toFile(
      fileURLToPath(
        new URL("../public/icon-" + size + ".png", import.meta.url),
      ),
    );
await sharp(Buffer.from(svg.replace('rx="112"', 'rx="0"')))
  .resize(512)
  .toFile(
    fileURLToPath(new URL("../public/icon-maskable.png", import.meta.url)),
  );
