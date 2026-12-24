"use client";
import { useState } from "react";
export function CodeExample({ code }: { code: string }) {
  const [message, setMessage] = useState("Copy");
  return <div className="code-example"><div className="code-tools"><button type="button" className="btn-ghost" onClick={async () => { try { await navigator.clipboard.writeText(code); setMessage("Copied"); } catch { setMessage("Copy unavailable"); } }}>{message}</button></div><pre className="code"><code>{code}</code></pre></div>;
}
