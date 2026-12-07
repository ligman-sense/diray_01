import sharp from "sharp";
import { fileURLToPath } from "node:url";

const path = (file) => fileURLToPath(new URL(file, import.meta.url));
const source = path("./icon-source.png");
const outputs = [
  ["favicon-32.png", 32],
  ["apple-touch-icon.png", 180],
  ["icon-192.png", 192],
  ["icon-512.png", 512],
  ["icon-maskable.png", 512],
];

await Promise.all(outputs.map(([name, size]) =>
  sharp(source).resize(size, size).png().toFile(path("../public/" + name)),
));
