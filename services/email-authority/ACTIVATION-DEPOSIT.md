# Sender-funded USDC activation (protocol draft)

Status: **feature-gated integration candidate; not enabled in production.**
Do not add a second balance to a live payment until both databases, the
authority, the signer, the app, receipts, recovery jobs and SDK agree.

## Product rules

- Every new managed USDC email transfer has a disclosed XLM activation
  deposit, quoted by the independent authority from the current ledger base
  reserve (three base reserves) plus a small disclosed claim fee allowance. No platform treasury reserve subsidy.
- Recipient gets the complete approved USDC amount. No deductions.
- Quote and sign the USDC and native XLM deposits in one transaction.
- The recipient chooses an address after verifying email. Do not reveal or
  trust an email-to-wallet lookup as a proof that this recipient will use
  that wallet. Check the chosen account on the correct chain.
- If recipient can receive the USDC already, refund the entire XLM deposit
  to the **original sender**, not the recipient or a supplied refund address.
- If an existing account needs only a trustline, fund only its exact
  reserve shortfall after considering liabilities and existing sponsorship;
  refund the unused XLM to sender.
- For an uncreated account, the deposit funds account creation and USDC
  trustline. The account's owner signs the trustline operation; Anyway
  does not create or hold their key. The deposited XLM remains in the
  recipient account as reserve, not revenue to Anyway.
- No activation deposit for a direct address transfer. Never charge a
  second activation deposit for the same email claim on retry.
- The initial sender transaction fee is separate. The claim allowance covers the fixed 100-stroop per-operation fee, leaving unused XLM refunded atomically. At base fee 100, the allowance is 0.00007 XLM; if surge pricing exceeds this bid, retry later rather than silently take more. The second claimable balance also temporarily
  requires two base reserves from the sender, released when consumed.
  At a 0.5 XLM base reserve, the activation allowance totals 1.50007 XLM; two
  waiting balances temporarily lock 2 XLM in additional sender reserves.
- No silent use of authority XLM if the reserve changes and the deposit is
  insufficient. Choose another ready recipient wallet or recover after
  expiry; no partial claim. Existing legacy single-balance claims keep
  their current path.

## Ledger protocol

1. Reserve an immutable quote against the transfer ID, network, sender,
   recipient email, asset, issuer, amount, expiry and deposit amount.
2. Bind a signed transaction with exactly two create-claimable-balance
   operations (USDC first, deposit second); both have identical complementary
   predicates: authority before expiry, original sender at/after expiry.
   Use a hash memo linked to the reservation. Both operations must have
   the approved sender as source.
3. Register both balance IDs from the successful bound transaction result
   and independently verify live assets, amounts, claimants and predicates.
4. After email OTP, prepare an exact settlement from the current ledger
   account state. For missing account, only a genuine Horizon 404 means
   absent. Return an exact XDR for the recipient to sign if setup is needed.
5. Under the authority lock, revalidate the grant, both live balances,
   recipient identity, amount conservation, signer operation shape and
   expiry. Bind the exact signed XDR in the durable payout journal before
   broadcast. Never re-sign an ambiguous settlement; reconcile the hash.
6. Atomic settlement claims both balances, creates/funds the recipient
   account or tops up its reserve if needed, adds the USDC trustline with
   recipient authorization, pays the full USDC, and returns unused XLM to
   the original sender. No recipient can alter the refund.
7. At expiry, sender signs two claim operations. Both assets return to
   the original sender; waiting reserves are released. A receipt cannot
   report returned/claimed until both ledger outcomes are verified.

## Integration gates

- Add repeatable app and authority migrations for immutable activation
  deposit and balance ID, refund amount, and settlement result. Existing
  records must remain backward-compatible; no inferred legacy deposit.
- Expose quote in transfer review, update sender XLM funding checks to
  include two waiting balance reserves, activation deposit and fees;
  enforce deposit requirement in API and authority, not just UI.
- Update SDK guide and signed deposit journal/record validation. Persist both
  balance IDs from chain; validate original sender refund from on-chain ops.
- Wire OTP-authenticated prepare/execute to the signer with independent
  verification and recipient signature; rate limit and release stale
  prepare leases. Protect claimed balances against duplicate or racing
  submissions, expiry, concurrent wallet setup and lost responses.
- Update receipt verification, return/reclaim UI, scheduler reconciliation,
  and recovery to verify both balances and exact refund. Ensure authority
  and app cannot disagree about whether funds were returned.
- E2E Testnet: fresh account, already-ready account, partial top-up,
  insufficient deposit, wrong signer, refund redirection, expiry, lost
  response, duplicate claim, changing reserve, existing wallet activation
  race, legacy email and direct transfers. Only then coordinated Mainnet
  deployment with the user-approved deposit disclosure.
