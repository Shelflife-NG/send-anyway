// Anyway Send SDK. The sender wallet signs on Stellar first; Anyway never
// sends from a server wallet. Your app builds and signs the payment or
// claimable-balance transaction, journals the signed intent before broadcast,
// then records or recovers the original transaction without broadcasting again.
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
  activationDeposit?: string;
  claimFeeAllowance?: string;
  activationBalanceId?: string;
  memoType?: "none" | "text" | "id";
  memo?: string;
  network: "testnet" | "mainnet";
  sender: string;
};

export type TransferDraft = Omit<SendRecord, "createTx" | "balanceId">;
export type EmailReservationInput = Pick<TransferDraft,"id"|"network"|"sender"|"contact"|"asset"|"amount"|"expiresAt">;
export type ManagedEscrowReservation = { destination: string; ticket: string; memoHash: string; activationDeposit?:string; claimFeeAllowance?:string; activationReserve?:string; additionalClaimableReserve?:string };
export type PrepareTransferInput = {
  signedXdr: string;
  capability: string;
  payload: { record: TransferDraft; escrowTicket?: string; claimToken?: string };
};
export type RecoveryResult = {send?: SendRecord;claimLink?: string;pending?: boolean;hash?: string;notSubmitted?: boolean;error?:string};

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

  // Reserve an independent email claim wallet. Do not generate an escrow key.
  async reserveEmail(input: EmailReservationInput): Promise<ManagedEscrowReservation> {
    const result=await this.call("/api/transfer-intents",{action:"escrow-prepare",...input});
    if(!/^managed-v1:[A-Za-z0-9_-]{43}$/.test(result.ticket||"")||!/^G[A-Z2-7]{55}$/.test(result.destination||"")||! /^[a-f0-9]{64}$/.test(result.memoHash||""))
      throw new Error("Independent email escrow is not available. No payment was sent.");
    return result;
  }

  // Call before broadcast. Keep the capability in durable private storage.
  prepareTransfer(input: PrepareTransferInput): Promise<{id:string;hash:string}> {
    return this.call("/api/transfer-intents",{action:"prepare",...input});
  }

  // Never submits a transaction. Retry this, not the original send, when
  // submission or recording is uncertain. HTTP 202 means still pending.
  recoverTransfer(id:string,capability:string): Promise<RecoveryResult> {
    return this.call("/api/transfer-intents",{action:"recover",id,capability});
  }

  // Record the exact transaction already submitted on Stellar. For email,
  // use the managed reservation ticket and claim token from the journal.
  recordSend(input: {
    record: SendRecord;
    managedEscrowTicket?: string;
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

