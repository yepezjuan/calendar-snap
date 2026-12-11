// Send an image to the running dev server's /api/parse and print the blocks.
// Usage: node scripts/parse-image.mjs test-fixtures/bell-schedule.png [http://localhost:3000]
import { readFileSync } from "node:fs";
import { extname } from "node:path";

const [file, base = "http://localhost:3000"] = process.argv.slice(2);
if (!file) {
  console.error("Usage: node scripts/parse-image.mjs <image> [baseUrl]");
  process.exit(1);
}
const types = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };
const mediaType = types[extname(file).toLowerCase()];
if (!mediaType) {
  console.error("Use a .png, .jpg or .webp image.");
  process.exit(1);
}

const res = await fetch(`${base}/api/parse`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ image: readFileSync(file).toString("base64"), mediaType }),
});
const json = await res.json();
if (!res.ok) {
  console.error(res.status, json.error);
  process.exit(1);
}
if (json.notes) console.log("Notes:", json.notes);
for (const s of json.schedules) {
  console.log(`\n${s.name}`);
  for (const b of s.blocks) {
    const flags = [b.inferred && "inferred", !b.confident && "unsure"].filter(Boolean).join(", ");
    console.log(`  ${b.start}-${b.end}  ${b.kind.padEnd(9)} ${b.title}${flags ? `  (${flags})` : ""}`);
  }
}
