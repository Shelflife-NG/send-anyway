import type { Metadata } from "next";
import { pageMeta } from "../seo";
import Link from "next/link";
import { SiteNav, SiteFooter } from "../site";
import { DocsNav } from "./docs-nav";
import { CodeExample } from "./code-example";

const code = `// Run on your backend. Keep your API key and capabilities private.
import { Anyway } from "./sdk";
import * as Stellar from "@stellar/stellar-sdk";
import { randomBytes } from "node:crypto";

const pay = new Anyway(process.env.ANYWAY_KEY!);
// Test mode uses test assets; Live uses mainnet and Circle USDC.
const network = "testnet";
const passphrase = Stellar.Networks.TESTNET;
const horizon = new Stellar.Horizon.Server(
  "https://horizon-testnet.stellar.org"
);

// Direct: check readiness, sign payment (or XLM createAccount).
const check = await pay.check(receiver, "XLM", network, true);
// Do not send if check.route is "blocked".

// Email XLM example: reserve an independent escrow before deposit.
// For USDC, use the exact activation quote and second XLM operation below the example.
const draft = {
  id: randomBytes(12).toString("hex"), network, sender,
  contact: "ada@example.com", asset: "XLM", amount: "0.75",
  issuer: "native", route: "claimable", status: "waiting",
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
} as const;
const reservation = await pay.reserveEmail(draft);
const before = Stellar.Claimant.predicateBeforeAbsoluteTime(
  String(Math.floor(Date.parse(draft.expiresAt) / 1000))
);
const tx = new Stellar.TransactionBuilder(
  await horizon.loadAccount(sender), {
    fee: Stellar.BASE_FEE, networkPassphrase: passphrase
  }
).addMemo(Stellar.Memo.hash(reservation.memoHash))
 .addOperation(Stellar.Operation.createClaimableBalance({
   asset: Stellar.Asset.native(), amount: draft.amount,
   claimants: [
     new Stellar.Claimant(reservation.destination, before),
     new Stellar.Claimant(sender, Stellar.Claimant.predicateNot(before))
   ]
 })).setTimeout(900).build();

// Ask the sender's wallet for signed XDR; do not broadcast yet.
const signedXdr = await signWithSenderWallet(tx.toXDR(), passphrase);
const capability = randomBytes(32).toString("base64url");
const claimToken = randomBytes(32).toString("base64url");
const record = { ...draft, destination: reservation.destination };
// Persist id, capability and claimToken privately BEFORE submitting.
const prepared = await pay.prepareTransfer({
  signedXdr, capability,
  payload: { record, escrowTicket: reservation.ticket, claimToken }
});
try {
  await horizon.submitTransaction(
    Stellar.TransactionBuilder.fromXDR(signedXdr, passphrase)
  );
} catch {
  // A timeout is not proof that submission failed. Do not submit again.
}
// Recover/record the exact prepared hash, not another transaction.
const result = await pay.recoverTransfer(prepared.id, capability);
// pending: retry recovery; notSubmitted: safe to prepare a new transfer.
// On success: result.send and private result.claimLink.
`;

const hook = `{
  "eventId": "d8fa5a3d4693...",
  "event": "send.claimed",
  "sendId": "1a887ed6",
  "amount": "40",
  "asset": "USDC",
  "claimTx": "c73a6798..."
}`;

export default function Docs() {
  return (
    <div>
      <SiteNav />
      <main className="wrap">
        <div className="docs">
          <DocsNav />

          <div className="docs-body">
            <h1 id="overview">Anyway Send docs</h1>
            <p>
              Integrate wallet-signed Stellar payments and claim links. Check a destination before signing, record the transfer and track its status through webhooks.
            </p>

            <div className="docs-quick-actions"><Link href="/developers/keys" className="btn">Create API key</Link><Link href="/developers/api-test" className="btn-ghost">Try the API</Link></div>
            <h2 id="quickstart">Quickstart</h2>
            <CodeExample code={code} />

            <h2 id="routing">How routing works</h2>
            <p>
              Wallet-address payments are direct: the account must be active and USDC must have a trustline to the correct issuer. XLM can activate a new account with sufficient starting balance. Email payments use claim links. Integrations can explicitly retain the original claimable routing behavior.
            </p>
            <p>
              Email USDC uses a sender-funded setup allowance on both networks. It covers any missing recipient reserve and claim fee; unused XLM returns to the original sender automatically. Setup reserves are locked in the recipient’s wallet, not paid to Anyway. Receiver email is not a
              public directory; the claim token travels in the private link fragment. The independent authority holds the escrow signing key, never your app or the sender.
            </p>

            <h2 id="check">Destination check</h2>
            <div className="endpoint">
              <span className="method">POST</span>
              <code>/api/check</code>
              <span>account, trustline, reserve, route</span>
            </div>
            <p>Body: destination Stellar address, asset USDC or XLM, network testnet or mainnet. Set directOnly: true for direct address routing: direct, activate (new XLM account), or blocked (recipient not ready). The existing default retains claimable routing for integrations. Send your API key in the x-api-key header; a wrong or revoked key is rejected.</p>

            <h2 id="recovery">Prepare and recover</h2>
            <div className="endpoint"><span className="method">POST</span><code>/api/transfer-intents</code><span>escrow-prepare, prepare, recover</span></div>
            <p>For email, call <code>escrow-prepare</code> with id, network, sender, contact, asset, amount and expiresAt. The response provides destination, managed ticket and memoHash. Use the hash memo and two complementary claim predicates in your signed deposit, as shown above. If the reservation includes activationDeposit and claimFeeAllowance, copy both into the draft record and append a second native XLM createClaimableBalance operation with the exact quoted amount and identical claimants. Unused activation XLM is returned to the original sender automatically on claim. Send <code>prepare</code> with signedXdr, a random 32-byte base64url capability, and payload containing record, escrowTicket and claimToken. Use your API key for preparation and recording.</p>
            <p>For direct transfers, prepare the signed payment with destination and contact set to the recipient address, route direct, status landed; omit the escrow ticket and claim token. Save the recovery capability securely before broadcasting. After submitting, use <code>recover</code> with id and capability, or record the exact hash. HTTP 202 means pending, not failed; never send again while unresolved. A confirmed <code>notSubmitted</code> result permits a new preparation. Recovery preserves the developer owner and does not broadcast a transaction.</p>
            <h2 id="sends">Sends</h2>
            <div className="endpoint">
              <span className="method">POST</span>
              <code>/api/sends</code>
              <span>record a wallet-signed send</span>
            </div>
            <div className="endpoint">
              <span className="method">GET</span>
              <code>/api/sends</code>
              <span>your sends and webhook log, API key required for full details</span>
            </div>
            <div className="endpoint">
              <span className="method">GET</span>
              <code>/api/sends/:id</code>
              <span>one of your sends, status and hashes</span>
            </div>
            <p>After pre-broadcast preparation, record the submitted hash with recordSend (record.createTx is the hash). For email include managedEscrowTicket and the original claimToken. The API verifies the transaction on Stellar, records it, sends the claim email from your own Resend settings when configured, and fires signed webhooks. Otherwise share the private claim link returned by recovery. The recipient must still verify their email. Contact is an email or a Stellar address. Expiry: 48 hours, 7 days default, or 30 days. Reads are scoped to your key: nobody can list another app&apos;s sends or receiver emails.</p>

            <p>Paginate with <code>?limit=25&amp;network=testnet</code>. Pass the returned <code>nextCursor</code> as <code>cursor</code> until it is null. The SDK also supports <code>listSendsPage</code>. Keep API keys server-side.</p>
            <h2 id="wallet">Anyway Wallet and claim onboarding</h2>
            <p>Anyway Wallet is separate from Anyway Send: create one on the device (passkey gate where supported, key encrypted on device, backup key shown once), import a backup key, or connect Varial, xBull, LOBSTR or a mobile wallet. Balances, send, receive QR, history and USDC setup live there. API keys and webhooks live in Anyway Send.</p>
            <p>Claim links land in the receiver&apos;s own wallet. The receiver confirms the email with a 6-digit code before claiming an email payment, then creates a wallet here, connects an existing wallet, or pastes an address. For email USDC, new wallets can be created and enabled during claim with the sender’s setup allowance. A pasted address must already be USDC-ready or be connected to approve setup. For XLM, a new account can be funded directly when the payment meets the minimum reserve.</p>
            <h2 id="mistakes">Resend and return unclaimed funds</h2>
            <p>Email claim links can be resent to the original recipient only. The sender cannot change the recipient or cancel early. After expiry, unclaimed funds can be returned to the sender using their wallet. Live and Test email use separate independent authorities. The release flag and settlement checks remain enforced.</p>
            <div className="endpoint"><span className="method">POST</span><code>/api/claim</code><span>email code, verify, execute claim to receiver wallet</span></div>
            <div className="endpoint"><span className="method">POST</span><code>/api/sponsor</code><span>legacy/Testnet setup and fee help (not required for managed email USDC)</span></div>
            <div className="endpoint"><span className="method">POST</span><code>/api/sends/:id</code><span>resend with sender signature; chain-verified return after expiry</span></div>

            <h2 id="webhooks">Webhooks</h2>
            <p>
              send.waiting, send.landed, send.claimed, send.returned.
              Delivered to the webhook URL in your Anyway Send settings,
              HMAC SHA-256 signed with your webhook secret, header
              x-anyway-signature. Verify the signature over the exact raw
              body before trusting the status. Use a public HTTPS URL on port 443 and configure your own webhook secret. Redirects are not followed. Failed deliveries retry with exponential backoff, up to eight attempts. The same eventId and raw payload are reused; acknowledge with HTTP 2xx and deduplicate eventId. Delivery logs distinguish attempts from successful receipt.
            </p>
            <CodeExample code={hook} />
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export const metadata: Metadata = pageMeta("Anyway Send docs", "Build with the Anyway Send API and SDK. Check receivers, route direct payments or claim links, and listen to signed webhooks.", "/docs");

