"use client";
import { money } from "./wallet";

// Balance line under every amount input, with a Max tap.
// maxValue is the spendable amount (for XLM the locked reserve and a
// fee buffer are already taken off by the caller), so Max never sets
// an amount the wallet cannot actually send.
export function trimAmount(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "0";
  return n.toFixed(7).replace(/\.?0+$/, "");
}

export function AmountHint({ balance, maxValue, asset, value, onMax }: {
  balance: number | null;
  maxValue: number | null;
  asset: string;
  value: string;
  onMax: (next: string) => void;
}) {
  const entered = Number(value);
  const over = balance !== null && Number.isFinite(entered) && entered > 0 && maxValue !== null && entered > maxValue + 1e-9;
  return (
    <div className="amount-hint">
      <span className={over ? "amount-over" : undefined}>
        {balance === null
          ? "Checking balance…"
          : over
            ? `More than you can send. Balance ${money(balance)} ${asset}`
            : `Balance ${money(balance)} ${asset}`}
      </span>
      <button
        type="button"
        className="max-btn"
        disabled={maxValue === null || maxValue <= 0}
        onClick={() => maxValue !== null && onMax(trimAmount(maxValue))}
      >
        Max
      </button>
    </div>
  );
}
