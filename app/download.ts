// Download a small text file (wallet backup). A data: link does not save on
// many Android browsers, and a blob anchor that is never added to the page
// is ignored by some of them too. On touch devices with file sharing, the
// share sheet (Save to Files / Drive) is the reliable route.
export async function downloadTextFile(filename: string, text: string): Promise<"shared" | "downloaded"> {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const file = new File([blob], filename, { type: "text/plain" });
  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Anyway wallet backup" });
      return "shared";
    } catch (error: any) {
      if (error?.name === "AbortError") throw error;
      // Sharing refused for another reason: fall through to a real download.
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}
