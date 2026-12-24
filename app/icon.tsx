import { readFile } from "node:fs/promises";
import path from "node:path";

export const size = { width: 1024, height: 1024 };
export const contentType = "image/png";

// Exact generated logo file, served as-is. No SVG redraw.
export default async function Icon() {
  const file = await readFile(path.join(process.cwd(), "public", "anyway-logo.png"));
  return new Response(new Uint8Array(file), { headers: { "Content-Type": "image/png" } });
}
