import type { Metadata } from "next";
import { pageMeta } from "../seo";
import Link from "next/link";
import { SiteNav, SiteFooter } from "../site";
import { DocsNav } from "./docs-nav";
import { CodeExample } from "./code-example";

const code = `// Use the SDK source from lib/sdk.ts in the project repository.
import { Anyway } from "./sdk";

const pay = new Anyway(process.env.ANYWAY_KEY!);
// Key from Anyway Send, API keys. Sent as x-api-key.

const check = await pay.check("G...receiver", "USDC", "testnet");
// { accountExists: true, hasTrustline: false,
//   route: "claimable", reason: "..." }

// Your wallet signs on Stellar first: payment when the
// receiver is ready, claimable balance when they are not.
// Then record the signed send:
const { send } = await pay.recordSend({
  record: {
    id, amount: "40", asset: "USDC", issuer,
    destination, contact: "ada@example.com",
    route: "claimable", status: "waiting",
    createdAt, expiresAt, createTx, balanceId,
    network: "testnet", sender,
  },
  claimLink, escrowSecret, claimToken,
});
// send.status: "waiting" | "landed"
// Anyway emails the claim link from your Resend
// settings and fires signed webhooks to your URL.`;

const hook = `{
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
              When the sponsor is funded, it can cover account and trustline reserves. Reserves are locked XLM, separate from network fees. Receiver email is not a
              public directory; the claim token travels only in the link fragment and the escrow key is encrypted server-side.
            </p>

            <h2 id="check">Destination check</h2>
            <div className="endpoint">
              <span className="method">POST</span>
              <code>/api/check</code>
              <span>account, trustline, reserve, route</span>
            </div>
            <p>Body: destination Stellar address, asset USDC or XLM, network testnet or mainnet. Set directOnly: true for direct address routing: direct, activate (new XLM account), or blocked (recipient not ready). The existing default retains claimable routing for integrations. Send your API key in the x-api-key header; a wrong or revoked key is rejected.</p>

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
            <p>The sender wallet signs on Stellar first. The API checks that transaction really is on Stellar, records it, sends the claim email from your own Resend settings, and fires signed webhooks to your webhook URL. Contact is an email or a Stellar address. Expiry: 48 hours, 7 days default, or 30 days. Reads are scoped to your key: nobody can list another app&apos;s sends or receiver emails.</p>

            <p>Paginate with <code>?limit=25&amp;network=testnet</code>. Pass the returned <code>nextCursor</code> as <code>cursor</code> until it is null. The SDK also supports <code>listSendsPage</code>. Keep API keys server-side.</p>
            <h2 id="wallet">Anyway Wallet and claim onboarding</h2>
            <p>Anyway Wallet is separate from Anyway Send: create one on the device (passkey gate where supported, key encrypted on device, backup key shown once), import a backup key, or connect Varial, xBull, LOBSTR or a mobile wallet. Balances, send, receive QR, history and sponsored USDC setup live there. API keys and webhooks live in Anyway Send.</p>
            <p>Claim links land in the receiver&apos;s own wallet. The receiver confirms the email with a 6-digit code when email delivery is configured, then creates a wallet here, connects an existing wallet, or pastes an address. When sponsorship is available, it can cover account and trustline reserves. Live sponsoring requires a funded mainnet sponsor account.</p>
            <h2 id="mistakes">Wrong email, cancel, resend</h2>
            <p>For an email-based waiting transfer, the sender can fix the receiver email, resend a fresh claim link, or cancel from Activity. A transfer to a wallet address cannot be cancelled early. The sender signs the change with their wallet. Every change rotates the claim token so the old link dies, and writes to the audit log on the send. After expiry, the sender can reclaim the balance.</p>
            <div className="endpoint"><span className="method">POST</span><code>/api/claim</code><span>email code, verify, execute claim to receiver wallet</span></div>
            <div className="endpoint"><span className="method">POST</span><code>/api/sponsor</code><span>sponsored account and trustline setup, fee bump</span></div>
            <div className="endpoint"><span className="method">POST</span><code>/api/sends/:id</code><span>edit-email, resend, cancel with sender signature</span></div>

            <h2 id="webhooks">Webhooks</h2>
            <p>
              send.waiting, send.landed, send.claimed, send.returned.
              Delivered to the webhook URL in your Anyway Send settings,
              HMAC SHA-256 signed with your webhook secret, header
              x-anyway-signature. Verify the signature over the exact raw
              body before trusting the status. Use a public HTTPS URL on port 443 and configure your own webhook secret. Redirects are not followed. Failed deliveries retry.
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
