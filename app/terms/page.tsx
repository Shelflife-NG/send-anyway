import { LegalPage } from "../legal";

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Terms"
      title="Terms of Service"
      intro="The rules for using Anyway Wallet and Anyway Send, including wallet responsibility, claim links, fees, Stellar risks, and the limits of an early product."
      sections={[
        {
          title: "Agreement and eligibility",
          paragraphs: [
            "These terms apply when you use Anyway, operated by Tresh Tech. By creating or connecting a wallet, sending or claiming money, or using the developer API, you agree to these terms and the Privacy Policy.",
            "You must be an adult and legally allowed to use crypto wallet software and hold the assets you send or receive where you live. Do not use Anyway where doing so would break the law or a sanctions restriction that applies to you.",
          ],
        },
        {
          title: "What Anyway does",
          paragraphs: [
            "Anyway Wallet lets you create or connect a Stellar wallet, view balances, send USDC or XLM, receive money, swap between supported assets, and claim money sent to your email or wallet address.",
            "Anyway Send lets developers check whether a Stellar destination is ready, record a send signed by the sender wallet, email a claim link, receive signed webhooks, and manage API keys and settings.",
            "Anyway is wallet and sending infrastructure. It is not a bank, deposit account, exchange, broker, money transmitter, investment adviser, or cash-out service. Cash out is not live. A button marked Coming soon does not promise a launch date, partner, fee, or availability in your country.",
          ],
        },
        {
          title: "Test mode and Live mode",
          paragraphs: [
            "Test mode uses Stellar testnet and test assets. Test money has no real-world value and may be reset or become unusable.",
            "Live mode uses Stellar mainnet and real assets. Check the mode, asset, amount, receiver email or wallet address, and expiry before approving. A confirmed Live transaction usually cannot be reversed by Anyway.",
          ],
        },
        {
          title: "Your wallet and keys",
          items: [
            "You control your wallet. Anyway does not receive your plain wallet private key and cannot recover a lost private key, PIN, passkey, device, or external wallet for you.",
            "Keep your backup key offline and private. Anyone with the private key can take the money. Anyway will never ask for your private key, PIN, claim link, or one-time code.",
            "Email sign-in and encrypted backup help you restore a browser wallet only where the encrypted backup exists and you still have the recovery code (or legacy backup PIN). Email access alone does not move money and does not replace a backup.",
            "You are responsible for activity approved from your wallet or device, including activity by someone who gets your unlocked device, PIN, passkey, backup key, or external wallet approval.",
          ],
        },
        {
          title: "Sending and claiming",
          paragraphs: [
            "If the receiver is ready, money may land directly in their wallet. If they are not ready, Anyway may place the money behind a private claim link for the expiry the sender chose: 48 hours, 7 days, or 30 days. The receiver may need to confirm the email with a one-time code, then create a wallet, connect an existing wallet, or provide a wallet address.",
            "A waiting email transfer is not a completed payment. The recipient cannot be changed and the sender cannot cancel early through Anyway. Resending a link to the original email invalidates the previous link. If nobody claims before expiry, the money becomes returnable to the sender under the Stellar claim rules. Return may require a later transaction and network fee.",
            "Check receiver details carefully. Sending to the wrong email, wrong wallet address, wrong asset, or wrong network can cause permanent loss. A claim link is private. If you share it, the person who receives it may claim the money.",
            "Email delivery is not guaranteed. Messages can be delayed, filtered, rejected, or sent to an inbox you do not control. Where Anyway shows a copy or share option, you are responsible for sending the claim link safely yourself.",
          ],
        },
        {
          title: "Receiver setup and XLM reserve",
          paragraphs: [
            "A new Stellar account and USDC trustline need XLM reserves. New email USDC payments include a sender-funded setup allowance; only required reserves and the claim network fee are used. Unused XLM is refunded automatically to the original sender when the payment settles. Wallet reserves are locked on Stellar, not a service fee.",
            "Direct USDC deposits and older claims without a setup allowance may require a wallet already enabled for USDC. XLM claims to new wallets must meet the minimum account reserve.",
          ],
        },
        {
          title: "Fees and pricing",
          paragraphs: [
            "Stellar network fees, reserve requirements, swap prices, and third-party wallet or cash-out charges are separate from Anyway fees. Swap quotes can move. The least amount you can receive is shown before you approve, and a swap outside your selected price limit should fail rather than complete at a worse price.",
            "Anyway Send pricing is shown on the Pricing page. The current published model is first 20 claimed sends free per verified workspace, then pay per claimed send or a monthly plan. Checking a receiver, waiting sends, and returned sends are not counted as claimed sends under that model.",
            "Anyway is early and paid billing may not be switched on for every workspace yet. We will not charge a paid Anyway fee that has not been shown or agreed through the product, an invoice, or a separate agreement. Pricing can change for future use, and changes should be shown before they apply to a new paid period or new sends.",
            "If a sender chooses to add an amount toward a receiver cash-out fee, that amount is an estimate included in the send. It does not guarantee a future cash-out service, exchange rate, or final fee.",
          ],
        },
        {
          title: "Assets and market risk",
          paragraphs: [
            "USDC and XLM can lose value, become illiquid, or be affected by issuer, network, wallet, exchange, or regulatory problems. Test assets are not real USDC or XLM. Anyway does not guarantee the value, redemption, or future availability of any asset.",
            "Balances and dollar estimates depend on Stellar data and available swap prices. They can be delayed or wrong during network or provider problems. The Stellar ledger is the final record of confirmed balances and transactions.",
          ],
        },
        {
          title: "Developer use",
          items: [
            "Keep API keys and webhook secrets private. You are responsible for activity made with your keys and for revoking a key you believe is exposed.",
            "Only send claim email to people who should receive it. Do not use Anyway Send for spam, phishing, fake claims, or messages that pretend to be from someone else.",
            "Your app must tell your users what is being sent, to whom, the expiry, and how to claim or get help. You remain responsible for your own product, customer support, taxes, licences, and legal duties.",
            "Verify webhook signatures before trusting an event. Do not treat an unsigned or replayed request as proof that money moved.",
            "Developer email configuration is your responsibility. If you provide your own Resend key and sender domain, claim email for your app uses that configuration.",
          ],
        },
        {
          title: "Acceptable use",
          paragraphs: [
            "Do not use Anyway for fraud, theft, money laundering, sanctions evasion, phishing, malware, spam, harassment, or any illegal activity. Do not attack, overload, scrape private records from, reverse engineer to bypass security, or interfere with Anyway, Stellar, email providers, wallets, or other users.",
            "We may limit, suspend, or stop access where we reasonably believe there is abuse, a security risk, a legal duty, or a threat to payment integrity or other users. Suspension of Anyway access does not give us control of your self-custody wallet, but waiting claims and developer features may be affected while we investigate or comply with law.",
          ],
        },
        {
          title: "Availability and early product limits",
          paragraphs: [
            "Anyway is an early product and may change, break, or be unavailable. Features may be added, removed, limited, or marked Coming soon. Email, WalletConnect, Horizon, hosting, database, signing, and wallet providers can fail or delay transactions.",
            "Do not rely on Anyway as your only record. Keep your own transaction hashes, claim details, wallet backups, and business records. Before sending a large Live amount, test with a small amount and confirm the receiver can claim.",
          ],
        },
        {
          title: "No guarantee and liability",
          paragraphs: [
            "Anyway is provided as available, without a guarantee that it will always work, that email will arrive, that a receiver will claim, that network reserve or fee requirements will stay the same, or that an asset will keep its value. Nothing in these terms removes rights or liability that cannot legally be removed.",
            "To the extent allowed by law, Tresh Tech is not liable for loss caused by wrong receiver details, lost keys or devices, shared claim links or codes, external wallet approval, Stellar or provider failure, market movement, issuer action, or use of Test mode as if it were real money. Our total liability for a claim connected with Anyway is limited to the Anyway fees you paid for the affected service in the three months before the event, unless applicable law requires more.",
          ],
        },
        {
          title: "Changes, law and contact",
          paragraphs: [
            "We may update these terms as Anyway changes. The date at the top will change. Material changes should be explained in the product or by email where appropriate. If you do not agree with an update, stop using Anyway and move your assets with your own wallet where possible. Waiting claims remain subject to their expiry and Stellar rules.",
            "These terms are governed by the laws of Nigeria, subject to mandatory consumer or data-protection rights that apply where you live. Contact us first so we can try to resolve a problem before formal proceedings.",
          ],
        },
      ]}
    />
  );
}
