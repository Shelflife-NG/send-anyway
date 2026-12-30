"use client";
import { createContext, useContext, useState, type ReactNode } from "react";

export type CompletionData = {
  id: string; wallet: string; network: string; kind: "send" | "swap";
  status: string; amount: string; asset: string; claimLink?: string;
  email?: string; emailStatus?: string;
};

const CompletionContext = createContext<{
  completion: CompletionData | null;
  setCompletion: (data: CompletionData | null) => void;
}>({ completion: null, setCompletion: () => {} });

// Claim capabilities stay in memory, not the confirmation URL or browser storage.
export function WalletCompletionProvider({ children }: { children: ReactNode }) {
  const [completion, setCompletion] = useState<CompletionData | null>(null);
  return <CompletionContext.Provider value={{ completion, setCompletion }}>{children}</CompletionContext.Provider>;
}
export function useWalletCompletion() { return useContext(CompletionContext); }
