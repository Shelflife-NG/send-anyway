import { readFile } from "node:fs/promises";
import path from "node:path";

export const size = { width: 1024, height: 1024 };
export const contentType = "image/png";

// PNG derived from the supplied SVG on the approved brand color.
export default async function Icon() {
  const file = await readFile(path.join(process.cwd(), "public", "anyway-app-icon.png"));
  return new Response(new Uint8Array(file), { headers: { "Content-Type": "image/png" } });
}
