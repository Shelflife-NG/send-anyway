import { LegalPage } from "../legal";

export default function PrivacyPage() {
  return (
    <LegalPage
      eyebrow="Privacy"
      title="Privacy Policy"
      intro="What Anyway collects, why it needs it, who processes it, and what stays public on Stellar. Written for the product as it works today."
      sections={[
        {
          title: "Who runs Anyway",
          paragraphs: [
            "Anyway is an early product operated by Tresh Tech. It includes Anyway Wallet for people sending, receiving, swapping and claiming USDC or XLM on Stellar, and Anyway Send for developers adding the same sending flow to their own apps.",
            "Anyway is not a bank. Creating an Anyway Wallet does not create a bank account, and Anyway does not hold your wallet private key in plain form.",
          ],
        },
        {
          title: "Information we collect",
          items: [
            "Email addresses entered by a sender for a receiver, an email you link to your wallet, and an email you use for sign-in codes, claim codes, reminders, or optional product updates.",
            "Wallet addresses, amounts, assets, notes, expiry choices, send status, claim status, transaction hashes, claimable balance IDs, and activity records such as sends, claims, swaps, returns, cancellations, email fixes, resends, API-key actions, and settings changes.",
            "Receiver records used to show recent receivers and avoid making the sender enter the same details again.",
            "Developer information needed for Anyway Send: owner wallet address, API-key names and hashes, webhook URLs and delivery attempts, and encrypted developer email or WalletConnect configuration. API keys are shown once and stored hashed. Developer secrets are encrypted at rest and are not returned to the browser.",
            "Optional onboarding answers and your product-update choice, including when and where you made that choice. Product-update email is opt-in only.",
            "Technical information our hosting and security systems process to run and protect the service, such as request time, browser or device information sent by your browser, error details, and rate-limit records. Anyway does not currently use advertising trackers.",
          ],
        },
        {
          title: "Wallet keys and encrypted backup",
          paragraphs: [
            "An Anyway Wallet created in your browser keeps its private key encrypted on your device. Sends, swaps and claims are approved with your passkey where available, or your wallet PIN, and signed by your wallet. Anyway servers do not receive the plain private key.",
            "If you save an encrypted backup, the key is encrypted on your device with a key derived from a randomly generated recovery code (older backups use a PIN). Our database stores only the encrypted backup, salt and related settings against your confirmed email and wallet address. The recovery credential is not sent to us, and an email code alone cannot move money.",
            "External wallets keep their keys in that wallet app. Anyway receives the public address and signatures needed for the action you approve, not the external wallet private key.",
            "A waiting claim uses a temporary claim account so the money can wait safely until the receiver is ready. The temporary claim secret is encrypted on our server, and the claim token is stored hashed. This is different from your own wallet key, which stays under your control.",
          ],
        },
        {
          title: "Why we use information",
          items: [
            "To check whether a receiver can receive an asset, route money directly or through a claim link, fund receiver setup using the sender’s quoted allowance where applicable, and return unclaimed money after expiry.",
            "To email claim links, reminders, claim codes and sign-in codes, and to show whether email delivery worked.",
            "To show balances, activity, receipts and send status, and to let a sender resend a link to the original recipient or return unclaimed funds after expiry.",
            "To provide developer API keys, webhooks, records and settings.",
            "To prevent abuse, rate-limit repeated requests, investigate failures, protect accounts and claim links, and keep the service working.",
            "To understand optional onboarding answers and send product updates only where you opted in.",
          ],
        },
        {
          title: "Email",
          paragraphs: [
            "Anyway product email is sent through Resend, with SendPulse as a fallback when Resend cannot send. Those providers process the receiver email address and message content needed to deliver claim links, reminders and codes. Developer sends use the developer's own Resend configuration where they have provided one.",
            "A claim email contains a private claim link. Anyone who gets that link may be able to start the claim, and the receiver also needs the email code where email confirmation is enabled. Do not forward claim links or codes.",
            "If email cannot be delivered, Anyway may show the sender a copy or share option so they can send the claim link themselves. That message then goes through whatever app the sender chooses.",
          ],
        },
        {
          title: "Service providers",
          paragraphs: [
            "We use service providers only to run Anyway. Current providers include Vercel for hosting, Neon for the production database, Resend and SendPulse for email, Stellar Horizon services for reading and submitting Stellar transactions, and WalletConnect or Reown infrastructure when you connect a compatible external wallet. Your chosen wallet provider also processes the connection and signing request under its own terms.",
            "Providers may process information in countries outside Nigeria. We do not sell personal information. We may disclose information where required by law, to protect users or the service, or as part of a business transfer, subject to applicable law.",
          ],
        },
        {
          title: "Stellar is public",
          paragraphs: [
            "Stellar transactions are public. Wallet addresses, amounts, assets, times and transaction hashes can be seen by anyone using a Stellar explorer. Anyway cannot delete or hide a confirmed Stellar transaction.",
            "Email addresses and notes are not written to the Stellar ledger by Anyway, but people who know a wallet address may be able to connect it with public activity. Do not put private information in a send note.",
          ],
        },
        {
          title: "Storage on your device",
          paragraphs: [
            "Anyway uses browser storage for things such as your selected Test or Live mode, theme, connected wallet address and wallet type, WalletConnect session details, linked email, sign-in state, onboarding state, backup status, and encrypted wallet material. This is functional storage needed to use the wallet, not advertising tracking.",
            "Clearing browser storage can sign you out and may remove the only copy of a browser wallet if you have not saved its backup key or encrypted backup. Back up your wallet before clearing storage or changing device.",
          ],
        },
        {
          title: "How long we keep information",
          paragraphs: [
            "We keep send, activity, receiver, developer, email-delivery and security records while they are needed to operate Anyway, show history, prevent abuse, resolve disputes, and meet legal or accounting duties. Anyway is still early, so we have not yet published fixed deletion periods for every record type.",
            "One-time codes expire, claim tokens are replaced when a fresh link is created, and revoked API keys stop working. Public Stellar records remain public permanently. Email providers and hosting providers may keep their own delivery and security logs under their policies.",
          ],
        },
        {
          title: "Your choices and rights",
          paragraphs: [
            "You may ask what personal information we hold about you, ask us to correct it, withdraw product-update consent, or ask us to delete information we no longer need. Email us from the address concerned where possible so we can verify the request. We may need wallet proof for records tied to a wallet address.",
            "Deletion may not remove public Stellar transactions, records another developer controls through Anyway Send, or information we must keep for security, dispute, tax or legal reasons. A self-service deletion tool is not available yet.",
          ],
        },
        {
          title: "Security and limits",
          paragraphs: [
            "We use hashed claim tokens and API keys, encrypted developer secrets and claim secrets, scoped send records, signed webhooks, rate limits, and wallet-signature proofs for sensitive sender and developer actions. No internet service is perfectly secure.",
            "Protect your device, email account, PIN, passkey, backup key and claim links. Malware, a stolen unlocked device, a compromised email account, or a copied private key can still lead to loss.",
          ],
        },
        {
          title: "Children and changes",
          paragraphs: [
            "Anyway is for adults who can legally use crypto wallet software where they live. It is not directed at children.",
            "We may update this policy as the product changes. The date at the top will change, and material changes should be explained in the product or by email where appropriate. Continuing to use Anyway after an update means the updated policy applies from its stated date.",
          ],
        },
      ]}
    />
  );
}
