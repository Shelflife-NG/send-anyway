import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import path from "node:path";

export const alt = "Anyway. Send money on Stellar, even if they are not ready.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const logo = await readFile(path.join(process.cwd(), "public", "anyway-logo.png"));
  const logoSrc = `data:image/png;base64,${logo.toString("base64")}`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#fdda24", color: "#171400", padding: 72, fontFamily: "Arial, sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 22, fontSize: 48, fontWeight: 900, letterSpacing: -2 }}>
          {/* Exact generated logo image, embedded as-is. No SVG redraw. */}
          <img src={logoSrc} width={96} height={96} style={{ borderRadius: 24 }} />
          Anyway
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
          <div style={{ fontSize: 88, lineHeight: 0.98, fontWeight: 900, letterSpacing: -3 }}>Send money, even if they are not ready.</div>
          <div style={{ fontSize: 34, lineHeight: 1.3, maxWidth: 900 }}>USDC and XLM on Stellar, with a claim link when the receiver needs setup first.</div>
        </div>
        <div style={{ fontSize: 28, fontWeight: 700 }}>sendanyway.treshtech.dev</div>
      </div>
    ),
    size
  );
}
