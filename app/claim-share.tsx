"use client";
import { useState } from "react";
import { useToast } from "./toast";

export function ClaimShareActions({ link, amount, asset, onCopied }: {
  link: string; email?: string; amount?: string | number; asset?: string; onCopied?: () => void;
}) {
  const [working, setWorking] = useState(false);
  const toast = useToast();
  if (!link) return null;
  const money = amount ? `${amount} ${String(asset || "").replace(/ \(.*\)$/, "")}`.trim() : "money";
  async function share() {
    setWorking(true);
    try {
      if (typeof navigator.share === "function") {
        try { await navigator.share({ title: "Money waiting for you", text: `I sent you ${money} with Anyway. Open this private link to claim it.`, url: link }); return; }
        catch (error) { if ((error as Error)?.name === "AbortError") return; }
      }
      await navigator.clipboard.writeText(link);
      toast("Claim link copied. Share it privately with the recipient.", "ok");
      onCopied?.();
    } catch { toast("Could not share the claim link. Try again.", "err"); }
    finally { setWorking(false); }
  }
  return <button className="btn-ghost claim-share-action" type="button" disabled={working} onClick={share}>Share claim link</button>;
}
