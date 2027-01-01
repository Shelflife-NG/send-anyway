export type Article = {
  slug: string; category: string; title: string; description: string; sections: { heading: string; paragraphs: string[] }[]; related: string[]; sources?: { label:string; url:string }[];
};
export const articles: Article[] = [
  {
    slug:"cash-out",category:"Getting started",title:"How to turn USDC or XLM into cash",description:"Understand how to withdraw crypto to a bank account or local currency, and what to check before sending.",
    sections:[
      {heading:"Your wallet balance is not a bank balance",paragraphs:["USDC and XLM live on the Stellar network. To receive money in a bank account, you need a provider that accepts your asset on Stellar and pays out in the currency you want. Anyway does not currently process bank withdrawals directly."]},
      {heading:"Find a compatible cash-out provider",paragraphs:["Check the Stellar Anchor Directory or a reputable exchange available in your country. For a Nigerian bank account, confirm that NGN payouts are offered and that Stellar deposits are currently supported. Availability, identification requirements, limits and charges vary. Do not assume that a provider accepting USDC on another blockchain accepts USDC on Stellar."]},
      {heading:"Review the amount before sending",paragraphs:["Obtain the deposit address and any required memo directly from the provider. If a memo is required and your sending wallet cannot provide it, do not proceed. Ask the provider for a supported method. Compare the amount you will receive after conversion charges, network fees and withdrawal fees. Keep enough XLM to pay the [network fee and any required account reserve](/blog/network-fees)."]},
      {heading:"Complete the withdrawal",paragraphs:["Follow the provider’s deposit and withdrawal instructions. For an unfamiliar route, first consider a small transfer that meets the provider’s minimum. Wait for confirmation, then request the bank payout. Never share your [private key or recovery code](/blog/wallet-keys), or a one-time password, with an agent offering to help you cash out."]}
    ],related:["network-fees","get-xlm","wallet-keys"],sources:[{label:"Stellar Anchor Directory",url:"https://anchors.stellar.org/"},{label:"Stellar: on- and off-ramps",url:"https://developers.stellar.org/docs/learn/fundamentals/anchors"}]
  },
  {
    slug:"network-fees",category:"Getting started",title:"Why do I need XLM to send or swap?",description:"How Stellar network fees, wallet activation, USDC trustlines and automatic refunds work.",
    sections:[
      {heading:"Think of a network fee like postage",paragraphs:["Imagine sending a parcel. The parcel is what the other person receives; postage pays for delivery. When you send USDC on Stellar, the recipient receives the USDC and the network fee is paid separately in XLM, Stellar’s native digital currency. XLM is not XRP."]},
      {heading:"A reserve is not a fee",paragraphs:["Stellar also requires accounts to retain a minimum balance. Holding USDC and creating a waiting payment can require additional XLM reserves. Those reserves remain locked while the relevant account entries exist, rather than being a transaction charge. Your spendable XLM may therefore be lower than your displayed XLM balance."]},
      {heading:"Email USDC: how the refundable setup allowance works",paragraphs:["When the review shows a refundable setup allowance, it covers the recipient’s missing wallet reserves and claim fee. At a base reserve of 0.5 XLM, this is 1 XLM to activate a new account, 0.5 XLM to enable USDC, and up to 0.00007 XLM for the claim, or 1.50007 XLM total. The exact quote uses the current Stellar reserve. The recipient receives the full USDC amount, with no upfront XLM purchase required.","If the receiving wallet is already USDC-ready, only the claim network fee is used. Any unused XLM goes back to the original sender automatically in the same blockchain transaction. No duplicate activation charge. For example, at the normal minimum network fee, a new wallet uses 1.5 XLM in reserves and 0.00006 XLM in claim fees; an already-ready wallet uses 0.00004 XLM and returns 1.50003 XLM. These figures exclude the initial send fee, normally 0.00002 XLM for the two operations.","The wallet reserves remain in the recipient’s account, not with Anyway, and cannot normally be spent on future network fees. Stellar also temporarily locks 2 XLM of the sender’s balance for the two waiting payments at the current base reserve. This is released after claim or reclaim. If the transfer expires unclaimed, reclaim both the USDC and the full allowance in Activity; the reclaim transaction has its own network fee. The dollar value varies with XLM’s market price."]},
      {heading:"What to do if you cannot send",paragraphs:["[Get a small amount of XLM on Stellar](/blog/get-xlm) from a trusted provider or another wallet. Check the required amount on the review screen. Keep a little extra for future transactions. A swap from USDC to XLM still needs a network fee paid in XLM first."]},
      {heading:"Who pays the fee?",paragraphs:["Your wallet pays the initial send network fee. For email USDC transfers with a setup allowance, the allowance covers the claim fee. Anyway does not collect the reserve as revenue. Network demand can affect availability and fees; review the amount before confirming."]}
    ],related:["get-xlm","cash-out","send-money","swap-assets"],sources:[{label:"Stellar: lumens and minimum balances",url:"https://developers.stellar.org/docs/learn/fundamentals/lumens"},{label:"Stellar: fees and resource limits",url:"https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering"}]
  },
  {
    slug:"get-xlm",category:"Getting started",title:"How to get XLM and fund your wallet",description:"Choose the right network and activate your wallet without sending money to the wrong address.",
    sections:[
      {heading:"Find your receiving address",paragraphs:["Open Receive in Anyway and copy your public Stellar address. For direct wallet-address deposits, a new Live wallet needs XLM to activate before receiving USDC. An email USDC payment with a setup allowance can activate it automatically during claim. The address is safe to share, but your private key and recovery code are not."]},
      {heading:"Get XLM on the correct network",paragraphs:["You can ask someone you trust to send XLM to you, or choose a reputable exchange or on-ramp that supports withdrawals on the Stellar network and is available in your country. Review provider fees, minimum amounts, identity requirements and the network before buying. Anyway does not sell XLM directly."]},
      {heading:"Fund the account and enable USDC",paragraphs:["Choose enough XLM to meet Stellar’s minimum account balance, any USDC trustline reserve and the network fee. At the current base reserve of 0.5 XLM, a typical classic account without sponsorship requires at least 1 XLM to exist and another 0.5 XLM to hold USDC, plus spendable XLM for fees. Requirements can change. After your XLM arrives, use Enable USDC in Receive and review the transaction."]},
      {heading:"Avoid common mistakes",paragraphs:["Use Live for real money. Test mode assets have no financial value. Double-check the receiving address and Stellar network; never send assets via a different blockchain just because they have the same name."]}
    ],related:["network-fees","receive-money","wallet-keys"],sources:[{label:"Stellar: lumens and reserves",url:"https://developers.stellar.org/docs/learn/fundamentals/lumens"},{label:"Stellar Anchor Directory",url:"https://anchors.stellar.org/"}]
  },
  {
    slug:"wallet-keys",category:"Security",title:"Your wallet address, private key and recovery code",description:"Learn which details are safe to share and which must remain private.",
    sections:[
      {heading:"Your public address is like an account number",paragraphs:["A public Stellar address identifies where funds should go. You can share it with a sender. Blockchain transactions and balances linked to it can be publicly visible. Check the address before sending and never rely on its appearance alone."]},
      {heading:"Your private key is what authorizes spending",paragraphs:["The secret key can authorize transactions from your classic wallet. Anyone who obtains it may be able to move your funds. Never paste it into a website you do not trust, send it to support, or put it in a screenshot. Anyway’s own built-in wallet lets you reveal it in Security after a warning and an approval step. Only do that for a legitimate recovery or migration when you understand the risk."]},
      {heading:"A PIN and recovery code have different jobs",paragraphs:["Your device PIN or passkey approves access to the wallet on your device. The separate recovery code decrypts your encrypted backup. For a backed-up wallet, restoring on another device uses your verified email and recovery code, or the encrypted backup file and recovery code. A code alone is not the backup."]},
      {heading:"Keep the recovery material safe",paragraphs:["Store your recovery code in a trusted password manager or another secure offline location. Keep any additional encrypted file separate from the code. Never send the code or key to anyone, even if they claim to work for Anyway."]}
    ],related:["back-up-wallet","wallet-security","receive-money"]
  },
  {
    slug:"back-up-wallet",category:"Security",title:"How to back up and restore your Anyway wallet",description:"Protect your wallet before you start using it, and recover it on a different device.",
    sections:[
      {heading:"Back up after creating your wallet",paragraphs:["Create your wallet, then open the backup prompt on Home or Security in Settings. Confirm your email address and save the encrypted backup. New built-in wallets require this before sending or swapping. An external wallet has its own recovery method."]},
      {heading:"Save the recovery code separately",paragraphs:["The recovery code is a separate secret used to decrypt the backup. Keep it somewhere only you can access. An email account by itself is not enough to restore your funds. Read about [your recovery code and private key](/blog/wallet-keys). If you choose the additional encrypted file, keep that file and its own recovery code in separate secure places."]},
      {heading:"Restore on another device",paragraphs:["Choose Sign in, verify your email, and enter the recovery code for that encrypted backup. Alternatively, use the offline backup file with its corresponding recovery code. Check that the restored wallet address matches your original address. Do not delete your existing wallet until you have confirmed recovery."]},
      {heading:"Avoid accidental loss",paragraphs:["If you lose access to both your key and recovery material, Anyway may be unable to restore the wallet. Never share your recovery code or private key with support."]}
    ],related:["wallet-keys","wallet-security"]
  },
  {
    slug:"wallet-security",category:"Security",title:"How Anyway protects your wallet and payments",description:"What our security controls do, how to verify transactions and what you are responsible for.",
    sections:[
      {heading:"Your wallet and approvals",paragraphs:["Anyway’s built-in wallet stores an encrypted local key and uses a device approval step. The email recovery flow stores an encrypted backup that requires your separate recovery secret. These controls help protect against accidental loss and unauthorized access, but they do not make the browser immune to malware or a compromised website."]},
      {heading:"Verify money on the network",paragraphs:["Stellar records settled transfers on a public ledger. Use the transfer receipt and transaction reference to verify the correct network, asset, amount and destination. A waiting claim is not the same as money already in a recipient’s wallet."]},
      {heading:"Email payments",paragraphs:["Email claims verify the recipient’s inbox and use an independent signing authority with claim-specific on-chain settlement. Testnet settlement and duplicate rejection have been tested. Live email transfers use real funds; keep the private claim link and verification code safe."]},
      {heading:"What security does not promise",paragraphs:["Do not assume a trial or prototype is audited or insured. Smart-contract wallet support is under development and is not currently the built-in wallet's signing architecture. Use trusted devices, keep recovery secrets offline and check the site address before approving anything. Never authorize an unexpected payment."]}
    ],related:["wallet-keys","back-up-wallet","email-payments","send-money"]
  },
  {
    slug:"email-payments",category:"Payments",title:"How sending money by email works",description:"Understand claim links, verification, waiting payments and expiry.",
    sections:[
      {heading:"For a recipient who is not ready",paragraphs:["An email payment uses a private claim link instead of an immediate wallet-address payment. The intended recipient verifies their inbox and can choose a compatible Stellar wallet. An email payment is not a bank transfer and never sends cash to an inbox. Email transfers are available in Test mode and Live. When a USDC payment includes a [refundable setup allowance](/blog/network-fees), the recipient can create a wallet and enable USDC during claim without buying XLM first."]},
      {heading:"Waiting is not delivered",paragraphs:["A waiting payment reserves money for a defined claim window. The recipient must complete the claim before the money is credited. Check the receipt and blockchain confirmation, not a screenshot or a message from the sender."]},
      {heading:"If the payment expires",paragraphs:["The sender may reclaim an unclaimed payment after the claim window closes. Already-claimed transfers cannot be reversed by Anyway. A recipient should never pay someone a fee outside the verified app to unlock a payment. Keep claim links private."]}
    ],related:["wallet-security","send-money","receive-money","network-fees"]
  },
  {
    slug:"send-money",category:"Payments",title:"How to send money on Anyway",description:"Send USDC or XLM to a Stellar wallet and check that it arrived.",
    sections:[
      {heading:"Choose your asset and recipient",paragraphs:["Open Send, select USDC or XLM, enter the amount and paste the recipient’s Stellar wallet address. An inactive address can require XLM to activate, and USDC recipients must be able to receive that asset. You can also enter an email address to send a private claim link."]},
      {heading:"Review before approving",paragraphs:["Check the recipient, asset, amount, network and fee. You need sufficient spendable XLM for network fees. Use Test mode only for test assets. If a recipient needs a memo and the app cannot supply it, do not send."]},
      {heading:"Check Activity",paragraphs:["After approval, verify the transaction in Activity or the receipt. If a submission is uncertain, check the existing transaction rather than sending again. Confirmed direct payments are generally irreversible."]}
    ],related:["network-fees","get-xlm","email-payments","wallet-security"]
  },
  {
    slug:"receive-money",category:"Payments",title:"How to receive USDC or XLM",description:"Get your wallet ready, share your address and check incoming funds.",
    sections:[
      {heading:"Prepare your wallet",paragraphs:["Open Receive → Wallet address, copy your Stellar address and check the selected network. For direct address payments, a new Live wallet needs XLM for activation and a USDC trustline to receive dollars. If an email USDC payment includes a setup allowance, follow the claim link instead: wallet activation and USDC setup can happen automatically."]},
      {heading:"Share the correct address",paragraphs:["Send your public address or QR code to the payer. Confirm the asset and Stellar network. Never share the secret key, PIN or recovery code."]},
      {heading:"Verify your balance",paragraphs:["Check Activity and the on-chain transaction. A private claim link must be claimed before funds become spendable. If the payer says a transaction happened but there is no matching confirmed record, ask for the transaction reference rather than relying on a screenshot."]}
    ],related:["get-xlm","wallet-keys","email-payments"]
  },
  {
    slug:"swap-assets",category:"Payments",title:"How to swap USDC and XLM",description:"Understand quotes, price tolerance and why swaps also need XLM.",
    sections:[
      {heading:"Get a quote",paragraphs:["Open Swap and choose the asset you want to exchange. Enter the amount and request a quote. Quotes are estimates based on current market liquidity and can change before approval."]},
      {heading:"Review the minimum received",paragraphs:["Price tolerance sets how much less than the quote you accept. A submitted swap may fail if the market moves beyond the permitted amount, and a failed transaction can still use its network fee. Never approve a rate you do not understand."]},
      {heading:"Keep enough XLM",paragraphs:["All Stellar network fees are paid in XLM, including a USDC-to-XLM swap. If you have no spendable XLM yet, [get XLM](/blog/get-xlm) from another wallet or a suitable provider first."]}
    ],related:["network-fees","get-xlm","cash-out"]
  },
];
export const articleBySlug = (slug: string) => articles.find(article=>article.slug===slug);
