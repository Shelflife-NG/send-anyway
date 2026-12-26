// Anyway Send SDK. The sender wallet signs on Stellar first; Anyway never
// sends from a server wallet. Your app builds and signs the payment or
// claimable-balance transaction, then records it here so Anyway sends the
// claim email, watches status and fires signed webhooks.
export type SendRecord = {
  id: string;
  amount: string;
  asset: "USDC" | "XLM";
  issuer: string;
  destination: string;
  contact: string;
  note?: string;
  route: "direct" | "claimable";
  status: "waiting" | "landed";
  createdAt: string;
  expiresAt: string;
  createTx: string;
  balanceId?: string;
  network: "testnet" | "mainnet";
  sender: string;
};

export class Anyway {
  constructor(
    private apiKey: string,
    private baseUrl = "https://anyway.treshtech.dev",
  ) {}

  private async call(path: string, body?: unknown) {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", "x-api-key": this.apiKey },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data: any = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Anyway ${path} failed: ${res.status}`);
    return data;
  }

  // Is this receiver ready? Returns account, trustline, reserve and route:
  // "direct" when money can land now, "claimable" when it must wait.
  check(destination: string, asset: "USDC" | "XLM" = "USDC", network: "testnet" | "mainnet" = "testnet", directOnly = false) {
    return this.call("/api/check", { destination, asset, network, directOnly });
  }

  // Record a send your wallet already signed and submitted on Stellar.
  // For claimable sends to an email, pass the escrow secret and claim token
  // your app generated; the secret is encrypted server-side and the claim
  // link fragment carries only the token.
  recordSend(input: {
    record: SendRecord;
    claimLink?: string;
    escrowSecret?: string;
    claimToken?: string;
  }) {
    return this.call("/api/sends", input);
  }

  // Alias with the same contract as recordSend.
  send(input: Parameters<Anyway["recordSend"]>[0]) {
    return this.recordSend(input);
  }

  getSend(id: string) {
    return this.call(`/api/sends/${encodeURIComponent(id)}`);
  }

  listSendsPage(options: { limit?: number; cursor?: string; network?: "testnet" | "mainnet" } = {}) {
    const query=new URLSearchParams({limit:String(options.limit??25)});
    if(options.cursor)query.set("cursor",options.cursor);
    if(options.network)query.set("network",options.network);
    return this.call("/api/sends?"+query);
  }

  listSends() {
    return this.call("/api/sends");
  }
}
