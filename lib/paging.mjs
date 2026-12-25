// Opaque cursor encoding for stable descending date/id pagination.
export function pageLimit(value, fallback=20, max=50) {
  const n=Number(value);
  return Number.isInteger(n)&&n>0?Math.min(n,max):fallback;
}
export function encodeCursor(row) {
  return Buffer.from(JSON.stringify([row.createdAt,row.id])).toString("base64url");
}
export function decodeCursor(value) {
  if (!value || typeof value!=="string" || value.length>250) return null;
  try {
    const [at,id]=JSON.parse(Buffer.from(value,"base64url").toString("utf8"));
    if (typeof at!=="string"||!Number.isFinite(Date.parse(at))||typeof id!=="string"||!/^[a-zA-Z0-9_-]{1,80}$/.test(id)) return null;
    return {at:new Date(at).toISOString(),id};
  } catch{return null;}
}
export function pageRows(rows, limit, cursor) {
  const selected=rows.filter(r=>!cursor||r.createdAt<cursor.at||(r.createdAt===cursor.at&&r.id<cursor.id))
     .sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))||String(b.id).localeCompare(String(a.id)));
  const items=selected.slice(0,limit);
  return {items,nextCursor:selected.length>limit?encodeCursor(items.at(-1)):null};
}
