import Link from "next/link";
import { HelpTip } from "./help-tip";
import type { PreparedTransfer } from "./transfer-review";

export function TransferReviewCard({ review, busy, onEdit, onConfirm }: {
  review: PreparedTransfer; busy: boolean; onEdit: () => void; onConfirm: () => void;
}) {
  return (
    <section className="transfer-review" aria-label="Review transfer">
      <h2>Review transfer</h2>
      <p className="review-amount num">{review.amount} <small>{review.asset}</small></p>
      <dl className="kv">
        <dt>Recipient</dt><dd className="review-recipient">{review.contact}</dd>
        {review.memoType!=="none"&&<><dt>Memo</dt><dd className="review-recipient">{review.memo}</dd></>}
        <dt>Network</dt><dd>{review.live ? "Stellar mainnet" : "Stellar testnet · Test assets"}</dd>
        <dt>Recipient receives</dt><dd className="num">{review.amount} {review.asset}</dd>
        <dt>Delivery</dt><dd>{review.activatesAccount ? "Activate wallet with XLM" : review.ready ? "Direct to wallet" : review.contact.includes("@") ? "Private claim link" : "Waiting for recipient to claim"}</dd>
        {!review.ready && <><dt>Claim before</dt><dd>{review.expiresAt.toLocaleString()}</dd></>}
        <dt><Link href="/blog/network-fees">Network fee</Link></dt><dd>{review.sponsorCover ? "Covered by Anyway (Testnet)" : `${Number(review.tx.fee) / 1e7} XLM`}</dd>
        {review.activationDeposit&&<><dt>Refundable setup allowance <HelpTip label="How the setup allowance is calculated">Covers any missing Stellar wallet reserve and the claim network fee. The recipient receives the full USDC amount. Unused XLM is automatically refunded to you in the same claim transaction. <Link href="/blog/network-fees">See fee breakdown</Link>.</HelpTip></dt><dd>{review.activationDeposit} XLM</dd></>}
        {!review.ready && <><dt>Locked reserve <HelpTip label="Why XLM is temporarily locked">Stellar temporarily locks XLM in your wallet while the payment is waiting. It is released when the claim settles or you reclaim the expired transfer. It is not a fee.</HelpTip></dt><dd>{review.sponsorCover ? "Sponsor covers reserve" : `${review.lockedReserve} XLM (not a fee)`}</dd></>}
      </dl>
      {review.activationDeposit&&<p className="muted small">Unused XLM is automatically refunded when the recipient claims.</p>}
      {review.activatesAccount && <p className="muted small">This payment creates the recipient’s Stellar account. Stellar requires part of their XLM balance to stay reserved.</p>}
      {review.ready && review.live && <p className="muted small">Check the recipient address. Confirmed payments cannot be reversed.</p>}
      {!review.ready && <p className="muted small">The recipient must claim this transfer before it appears in their balance. After expiry, you can reclaim unclaimed funds from Activity.</p>}
      <div className="row">
        <button type="button" className="btn-ghost" disabled={busy} onClick={onEdit}>Edit</button>
        <button type="button" className="btn grow" disabled={busy} onClick={onConfirm}>{busy ? "Approving…" : "Confirm and send"}</button>
      </div>
    </section>
  );
}
