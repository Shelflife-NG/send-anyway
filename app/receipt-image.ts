import { receiptImageModel } from "../lib/receipt-image.mjs";

// Render a high-resolution, branded PNG from the public receipt, not a screenshot
// of the page. The export deliberately includes verification status and timestamp.
export async function downloadReceiptImage(receipt: any, url: string) {
  const model = receiptImageModel(receipt, url);
  await document.fonts?.ready;
  const canvas = document.createElement("canvas");
  const width = 720, margin = 54, scale = 2;
  canvas.width = width * scale;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image export is unavailable.");
  const ctx: CanvasRenderingContext2D = context;
  const logo = new Image();
  logo.src = "/anyway-mark-black.svg";
  await logo.decode().catch(() => {});
  const font = "Arial, sans-serif";
  const wrap = (content: string, max: number) => {
    const lines: string[] = [];
    let line = "";
    for (const char of String(content)) {
      if (line && ctx.measureText(line + char).width > max) { lines.push(line.trimEnd()); line = ""; }
      line += char;
    }
    if (line) lines.push(line.trimEnd());
    return lines;
  };
  const usable = width - margin * 2;
  const amountFont = 48;
  ctx.font = `700 ${amountFont}px ${font}`;
  const amountLines = wrap(model.amount, usable);
  ctx.font = `500 19px ${font}`;
  const rowLines = model.rows.map(([label,value]) => ({ label, lines: wrap(value, usable) }));
  ctx.font = `400 16px ${font}`;
  const noteLines = wrap(model.note, usable);
  const urlLines = wrap(model.url, usable);
  const height = 210 + amountLines.length * 58 + rowLines.reduce((sum,row)=>sum+45+row.lines.length*27,0)
    + (noteLines.length + urlLines.length) * 24 + 110;
  canvas.height = Math.ceil(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#ebd272"; ctx.fillRect(0, 0, width, 10);
  const ink = "#171710", muted = "#57594f";
  function line(text: string, x: number, y: number, size: number, weight: number, color = ink) {
    ctx.font = `${weight} ${size}px ${font}`; ctx.fillStyle = color; ctx.fillText(text, x, y);
  }
  ctx.fillStyle = "#ebd272"; ctx.beginPath(); if (ctx.roundRect) { ctx.roundRect(margin, 44, 46, 46, 12); ctx.fill(); } else { ctx.fillRect(margin, 44, 46, 46); }
  if (logo.complete && logo.naturalWidth) ctx.drawImage(logo, margin + 8, 51, 30, 32);
  else line("A", margin + 12, 78, 29, 700);
  line("Anyway", margin + 60, 77, 26, 700);
  line(model.documentTitle.toUpperCase(), margin, 130, 14, 700, muted);
  let y = 166;
  for (const text of amountLines) { line(text, margin, y + 34, amountFont, 700); y += 58; }
  const color = model.tone === "success" ? "#21603b" : model.tone === "warning" ? "#825309" : muted;
  line(model.status, margin, y + 23, 23, 700, color); y += 47;
  ctx.strokeStyle="#deded7";ctx.beginPath();ctx.moveTo(margin,y);ctx.lineTo(width-margin,y);ctx.stroke();y+=27;
  for(const row of rowLines){
    line(row.label, margin, y+15, 15, 600, muted); y+=25;
    for(const text of row.lines){line(text,margin,y+18,19,500);y+=27;}
    y+=20;
  }
  ctx.strokeStyle="#deded7";ctx.beginPath();ctx.moveTo(margin,y);ctx.lineTo(width-margin,y);ctx.stroke();y+=20;
  for(const text of noteLines){line(text,margin,y+14,16,500,muted);y+=24;}
  y+=12;
  if (model.url) { line("View receipt online",margin,y+14,16,700);y+=27; }
  for(const text of urlLines){line(text,margin,y+14,16,400,muted);y+=24;}
  const blob = await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error("Image export failed.")),"image/png"));
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = objectUrl; a.download = model.filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(objectUrl),30000);
}
