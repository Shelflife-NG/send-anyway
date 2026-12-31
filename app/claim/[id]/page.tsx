"use client";
import { useEffect, useState } from "react";
import { EmailCodeResend, useEmailCodeCooldown } from "../../email-code-resend";
import { CODE_RESEND_SECONDS, codeRetryDelay } from "../../../lib/email-code-policy.mjs";
import { useParams } from "next/navigation";
import * as StellarSdk from "@stellar/stellar-sdk";
import { Logo } from "../../site";
import { PageStatus } from "../../page-status";
import { WalletPicker, useWallet, signWithWallet, short } from "../../wallet";
import { createBrowserWallet, savedBrowserWallet, unlockBrowserWallet, setBrowserWalletEmail, approveBrowserWallet, setBrowserWalletPin } from "@/lib/browser-wallet";
import { AssetIcon } from "../../asset-icon";
import { askWalletPin } from "../../approval-gate";
import { recordActivity } from "../../activity-client";
import { FundingHelp } from "../../funding-help";
import { FlowStatus } from "../../feedback";
import { HowTo } from "../../how-to";
import { ReceiptActions } from "../../receipt-actions";

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

type Choice = "create" | "connect" | "paste" | null;

export default function ClaimPage() {
  const params = useParams();
  const id = String(params.id);
  const { wallet: sessionWallet, kind: sessionKind, connect } = useWallet();
  // Connecting a wallet to claim is only for this transaction. It must not
  // become the person's Anyway Wallet session, so the address and kind are
  // kept on this page only and never saved as a sign-in.
  const [claimWallet, setClaimWallet] = useState<{ address: string; kind: any } | null>(null);
  const wallet = claimWallet?.address || (sessionKind !== "browser" ? sessionWallet : "");
  const kind = claimWallet?.kind || sessionKind;
  const [send, setSend] = useState<any>(null);
  const [state, setState] = useState("loading");
  const [message, setMessageRaw] = useState("");
  const setMessage = setMessageRaw;
  const [tx, setTx] = useState("");
  const [choice, setChoice] = useState<Choice>(null);
  const [paste, setPaste] = useState("");
  const [created, setCreated] = useState<any>(null);
  const [savedWallet, setSavedWallet] = useState<any>(null);
  const [linkedEmail, setLinkedEmail] = useState("");
  const [claimedTo, setClaimedTo] = useState("");
  const [otp, setOtp] = useState("");
  const [otpState, setOtpState] = useState("idle");
  const otpCooldown = useEmailCodeCooldown();
  const otpHasCode = ["sent", "verifying", "resending"].includes(otpState);
  const otpWorking = ["sending", "verifying", "resending"].includes(otpState);
  const [claimGrant,setClaimGrant]=useState("");
  const [otpNote, setOtpNote] = useState("");
  const [promo, setPromo] = useState(false);
  const [backupSaved, setBackupSaved] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);

  useEffect(() => {
    savedBrowserWallet().then(setSavedWallet).catch(() => {});
    const claimToken = window.location.hash.slice(1).split(".")[0];
    fetch(`/api/sends/${id}`, { headers: claimToken ? { "x-claim-token": claimToken } : {}, signal: AbortSignal.timeout(15000) }).then(async (r) => { if (!r.ok && r.status !== 404) throw new Error("Payment unavailable"); return { data: await r.json(), missing: r.status === 404 }; }).then(({data: d, missing}) => {
      if (d.send) { setSend(d.send); setState("ready"); return; }
      const packed = window.location.hash.split(".")[1];
      if (packed) {
        try {
          const binary = atob(packed.replace(/-/g, "+").replace(/_/g, "/"));
          let decoded;
          try { decoded = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, c => c.charCodeAt(0)))); }
          catch { decoded = JSON.parse(binary); }
          setSend(decoded); setState("ready"); return;
        } catch {}
      }
      setState(missing ? "missing" : "error");
    }).catch(() => setState("error"));
  }, [id]);

  const mainnet = send?.network === "mainnet";
  const addressClaim=Boolean(send?.balanceId&&send?.contact===send?.destination&&/^G[A-Z2-7]{55}$/.test(send?.destination||""));
  useEffect(()=>{if(addressClaim&&savedWallet?.publicKey!==send.destination)setChoice("connect");},[addressClaim,savedWallet,send?.destination]);
  const expired = send?.status === "waiting" && new Date(send.expiresAt).getTime() <= Date.now();
  const passphrase = mainnet ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const server = () => new StellarSdk.Horizon.Server(mainnet ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
  const assetObj = () => String(send.asset || "").startsWith("XLM") ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", send.issuer);

  async function sponsorSetup(destination: string, sign: ((xdr: string) => Promise<string>) | null) {
    const res = await fetch("/api/sponsor", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ destination, issuer: send.issuer, asset: send.asset, network: send.network }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Could not make this wallet ready.");
    if (data.ready) return;
    if (!sign) {
      throw new Error("That address is not ready to receive yet and a pasted address cannot approve setup. Connect that wallet and approve setup, or choose an address that can already receive this asset.");
    }
    setMessage(mainnet?"Approve the wallet setup. Stellar requires XLM for account reserves and fees.":"Setting up your Testnet wallet.");
    const signed = await sign(data.xdr);
    const submit = await fetch("/api/sponsor", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "submit", xdr: signed, setupGrant:data.setupGrant, network: send.network }),
    });
    const submitted = await submit.json();
    if (!submit.ok) throw new Error(submitted.error || "Wallet setup failed.");
  }

  async function submitWithFeeHelp(tx: StellarSdk.Transaction) {
    // Fee help first, never inner-first: a failed inner try still burns
    // its fee and sequence, which stranded XLM claims on retry.
    const res = await fetch("/api/sponsor", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "feebump", sendId:id, xdr: tx.toXDR(), network: send.network }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.hash) return data.hash as string;
    if (res.status !== 501) throw new Error(data.error || "Claim failed. The money is still waiting safely. Try again in a moment.");
    const result: any = await server().submitTransaction(tx);
    return result.hash as string;
  }

  async function makeWallet() {
    setState("creating"); setMessage("");
    try {
      const made = await createBrowserWallet(send?.contact || "");
      setCreated(made);
      setSavedWallet({ publicKey: made.publicKey, passkey: made.passkey, email: send?.contact || "" });
      // Local approval PIN is separate from the recovery code. The user
      // can save a strong encrypted backup after claiming in Settings.

      try {
        const pin = await askWalletPin({
          title: "Set your PIN",
          detail: "This PIN approves payments on this device. Set up a separate recovery code in wallet settings.",
          mode: "set",
        });
        await setBrowserWalletPin(pin);

      } catch {}
      if (String(send?.contact || "").includes("@") && otpState === "verified") {
        const token = window.location.hash.slice(1).split(".")[0];
        const linked = await fetch("/api/wallet-link", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "link-claim", id, token, grant:claimGrant, publicKey: made.publicKey, consentPromo: promo }),
        }).then((r) => r.json()).catch(() => null);
        if (linked?.ok) { setLinkedEmail(linked.email); setBackupSaved(Boolean(linked.backupSaved)); await setBrowserWalletEmail(linked.email); }
      }
      localStorage.setItem("anyway-onboarding-pending", "1");
      connect(made.publicKey, "browser");
      recordActivity({ wallet: made.publicKey, kind: "wallet", title: "Wallet created", detail: "Created to claim money", network: send?.network });
      setState("ready");
    } catch (e: any) {
      setState("ready");
      setMessage(e?.message || "Could not create a wallet on this device.");
    }
  }

  async function claim() {
    setState("claiming"); setMessage("Getting your wallet ready...");
    try {
      const fragment0 = window.location.hash.slice(1).split(".")[0];
      if (!fragment0 && !send.balanceId) throw new Error("This claim link is missing its key. Ask the sender for the full link.");
      // New links carry a 43-character claim token, not a Stellar secret.
      // Only old links carry the escrow secret itself. Parsing the token as
      // a secret was the "expected 56, got 43" failure.

      let destination = "";
      let sign: ((xdr: string) => Promise<string>) | null = null;
      if (choice === "create") {
        const keys = created ? StellarSdk.Keypair.fromSecret(created.secret) : await unlockBrowserWallet();
        destination = keys.publicKey();
        sign = async (xdr: string) => {
          const tx = StellarSdk.TransactionBuilder.fromXDR(xdr, passphrase) as StellarSdk.Transaction;
          await approveBrowserWallet({
            title: "Approve wallet setup",
            detail: mainnet ? "Make this wallet ready to receive. Stellar requires XLM for account reserves and fees." : "Make this Testnet wallet ready to receive.",
            challenge: new Uint8Array(tx.hash()),
          });
          tx.sign(keys);
          return tx.toXDR();
        };
      } else if (choice === "connect") {
        if (!wallet) throw new Error("Connect your wallet first, then claim.");
        destination = wallet;
        sign = (xdr: string) => signWithWallet(kind, xdr, passphrase, wallet, mainnet ? "live" : "test", (next) => { if (next === "waiting") setMessage("Approve in your wallet, then return here."); if (next === "returned") setMessage("Checking wallet approval…"); if (next === "approved") setMessage("Claiming your payment…"); });
      } else {
        destination = paste.trim();
        if (!/^G[A-Z2-7]{55}$/.test(destination)) throw new Error("Paste a valid wallet address starting with G.");
      }

      if(!fragment0&&(destination!==send.destination||!sign))throw Error("This payment is assigned to a specific wallet. Open or connect that exact wallet.");
      if(send.managedEmailClaim && send.activationDeposit && send.asset==="USDC" && fragment0){
        // The sender already approved the reserve and claim fee allowance.
      } else if (send.managedEmailClaim && send.asset === "XLM" && fragment0 && !/^S[A-Z2-7]{55}$/.test(fragment0)) {
        // The managed claim can create and fund a new Stellar account itself.
        try { await server().loadAccount(destination); }
        catch (e: any) {
          if (e?.response?.status !== 404) throw e;
          const latest = await server().ledgers().order("desc").limit(1).call();
          const reserve = Number(latest.records[0]?.base_reserve_in_stroops) * 2 / 10000000;
          if (!Number.isFinite(reserve) || reserve <= 0) throw Error("Could not check wallet activation. Try again.");
          if (Number(send.amount) < reserve) throw Error(`A new wallet needs at least ${reserve} XLM. Choose an active wallet or fund this one first.`);
        }
      } else {
        await sponsorSetup(destination, sign);
      }

      const fragment = window.location.hash.slice(1).split(".")[0];
      const legacySecret = /^S[A-Z2-7]{55}$/.test(fragment);
      // Sent straight to a wallet address: that wallet claims the balance
      // itself, signed here. No escrow, no server claim.
      if (!fragment && send.balanceId && destination === send.destination && sign) {
        setMessage("Wallet ready. Claiming your money into it...");
        const account = await server().loadAccount(destination);
        const claimTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
          .addOperation(StellarSdk.Operation.claimClaimableBalance({ balanceId: send.balanceId }))
          .setTimeout(120).build();
        const signed = await sign(claimTx.toXDR());
        const hash = await submitWithFeeHelp(StellarSdk.TransactionBuilder.fromXDR(signed, passphrase) as StellarSdk.Transaction);
        setTx(hash);
        setClaimedTo(destination);
        await fetch(`/api/sends/${id}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "claimed", claimTx: hash, destination }),
        });
        setState("done");
        return;
      }
      if (!fragment) {
        throw new Error("This money was sent to a wallet address. Connect that exact wallet, then claim.");
      }
      if (!legacySecret) {
        setMessage("Wallet ready. Claiming your money into it...");
        let activationXdr: string | undefined;
        if(send.managedEmailClaim&&send.activationDeposit){
          const prepared=await fetch("/api/claim",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"activation-prepare",id,token:fragment,grant:claimGrant,destination})});
          const data=await prepared.json();
          if(!prepared.ok)throw Error(data.error||"Could not prepare your claim. Try again.");
          if(data.hash){setTx(data.hash);setClaimedTo(destination);setState("done");return;}
          if(typeof data.xdr!=="string")throw Error("Could not prepare wallet activation.");
          if(data.requiresRecipientSignature&&!sign)throw Error("Connect your wallet or create an Anyway wallet to approve USDC setup.");
          activationXdr=data.requiresRecipientSignature?await sign!(data.xdr):data.xdr;
        }
        const res = await fetch("/api/claim", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "execute", id, token: fragment, grant:claimGrant, destination,xdr:activationXdr }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Claim failed. Money still waiting safely.");
        setTx(data.hash);
        setClaimedTo(destination);
        setState("done");
        return;
      }

      const escrow = StellarSdk.Keypair.fromSecret(fragment);
      setMessage("Wallet ready. Claiming your money into it...");
      await sponsorSetup(escrow.publicKey(), async (xdr: string) => {
        const tx = StellarSdk.TransactionBuilder.fromXDR(xdr, passphrase) as StellarSdk.Transaction;
        tx.sign(escrow);
        return tx.toXDR();
      });

      let account: any = await server().loadAccount(escrow.publicKey());
      const heldOf = (a: any) => Number(a.balances.find((b: any) =>
        assetObj().isNative() ? b.asset_type === "native" : b.asset_code === "USDC" && b.asset_issuer === send.issuer)?.balance || 0);
      if (heldOf(account) < Number(send.amount) - 0.01) {
        const claimTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
          .addOperation(StellarSdk.Operation.claimClaimableBalance({ balanceId: send.balanceId }))
          .setTimeout(120).build();
        claimTx.sign(escrow);
        await submitWithFeeHelp(claimTx);
        account = await server().loadAccount(escrow.publicKey());
      }
      const payTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.payment({ destination, asset: assetObj(), amount: String(Math.min(Number(send.amount), heldOf(account))) }))
        .setTimeout(120).build();
      payTx.sign(escrow);
      const hash = await submitWithFeeHelp(payTx);
      setTx(hash);
      setClaimedTo(destination);
      await fetch(`/api/sends/${id}`, {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "claimed", claimTx: hash, destination }),
      });
      setState("done");
    } catch (e: any) {
      setState("ready");
      const codes = JSON.stringify(e?.response?.data?.extras?.result_codes || "");
      setMessage(/op_does_not_exist/.test(codes)
        ? "That waiting money could not be found on Stellar anymore. It may already have been claimed or returned. The sender can check Activity."
        : /tx_bad_seq/.test(codes)
          ? "Stellar was busy with another step for this money. Wait a few seconds, then try again. The money is still waiting safely."
          : e?.message && !/tx_failed|op_/.test(e.message) ? e.message : "Claim failed. The money is still waiting safely. Try again in a moment.");
    }
  }

  async function sendOtp() {
    if (otpWorking || otpState === "verified" || !otpCooldown.begin()) return;
    const hadCode = otpHasCode;
    setOtpState(hadCode ? "resending" : "sending"); setOtpNote("");
    const fragment = window.location.hash.slice(1).split(".")[0];
    let delay = CODE_RESEND_SECONDS;
    try {
      const res = await fetch("/api/claim", { method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "otp-send", id, token: fragment }) });
      const data = await res.json().catch(() => ({}));
      delay = codeRetryDelay(res.headers.get("Retry-After"));
      if (!res.ok) { setOtpState(hadCode ? "sent" : "unavailable"); setOtpNote(data.error || "Code could not send."); return; }
      setOtp(""); setOtpState("sent");
      setOtpNote(`Code sent to ${send.contact}. It expires in 10 minutes.`);
    } catch { setOtpState(hadCode ? "sent" : "unavailable"); setOtpNote("Could not reach the verification service. Try again."); }
    finally { otpCooldown.finish(delay); }
  }
  async function verifyOtp() {
    if (otpState !== "sent" || otp.trim().length !== 6) return;
    setOtpState("verifying");
    const fragment = window.location.hash.slice(1).split(".")[0];
    try {
    const res = await fetch("/api/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "otp-verify", id, token: fragment, code: otp }) });
    const data = await res.json();
    if (!res.ok) { setOtpState("sent"); setOtpNote(data.error || "Code not right."); return; }
    setClaimGrant(data.grant||"");
    setOtpState("verified");
    setOtpNote("Email confirmed. Now choose where the money lands.");
    } catch { setOtpState("sent"); setOtpNote("Could not verify the code. Try again."); }
  }

  const emailStep = Boolean(send && String(send.contact).includes("@") && otpState !== "verified" && send.status === "waiting" && !expired && state !== "done");
  const canClaim =
    choice === "paste" ? /^G[A-Z2-7]{55}$/.test(paste.trim()) :
    choice === "connect" ? Boolean(wallet) :
    choice === "create" && Boolean(created || savedWallet);
  const working = state === "claiming" || state === "creating";

  return (
    <div className="claim-wrap">
      <header className="claim-top">
        <Logo />
        {send && (mainnet ? <span className="live-tag">Stellar mainnet</span> : <span className="testnet-tag">Testnet · No real value</span>)}
      </header>
      <main className="claim-card">
        {state === "loading" && <PageStatus title="Loading payment" compact />}
        {state === "missing" && !send && <PageStatus title="Payment link not found" detail="Check the link or ask the sender for the correct one." compact home />}
        {state === "error" && !send && <PageStatus title="Payment unavailable" detail="Check your connection and try again." compact onRetry={() => window.location.reload()} />}
        {send && (
          <>
            <p className="from">{send.status === "claimed" || state === "done" ? "Received" : send.status === "returned" ? "Returned to sender" : send.status === "cancelled" ? "Cancelled" : expired ? "Claim window expired" : "Payment to claim"}</p>
            <div className="claim-amount num">{Number(send.amount).toLocaleString()} <small className="asset-label"><AssetIcon asset={send.asset} size={22}/>{send.asset}</small></div>
            {String(send.asset).startsWith("USDC") && <p className="muted small">{mainnet ? "USDC is a dollar-linked stablecoin on Stellar." : "Testnet USDC has no real-world value."}</p>}
            {state !== "done" && send.status === "waiting" && send.expiresAt && <p className="claim-deadline">Claim before {when(send.expiresAt)}</p>}
            {send.note && <p className="claim-note">{send.note}</p>}

            {state === "done" || send.status === "claimed" ? (
              <div className="claim-done">
                <h2>{state === "done" ? "Payment received" : "Payment claimed"}</h2>
                {claimedTo && <p className="claim-done-text">Landed in <b className="mono">{short(claimedTo)}</b>.</p>}
                <ReceiptActions id={send.id} compact />
                <a className="btn claim-btn claim-wallet-cta" href="/wallet">Open wallet</a>
              </div>
            ) : send.status === "returned" ? (
              <div className="claim-done">
                <h2>This money went back to the sender.</h2>
                <p className="claim-done-text">Ask the sender to send it again.</p>
                <ReceiptActions id={send.id} compact />
              </div>
            ) : expired ? (
              <div className="claim-done"><h2>Claim window expired</h2><p>The sender can reclaim this money. Contact them for a new transfer.</p><ReceiptActions id={send.id} compact /></div>
            ) : working ? (
              <FlowStatus stage="sending" message={message || (state === "creating" ? "Creating your wallet…" : "Claiming your payment…")} exclusive />
            ) : send.status === "waiting" ? (
              <>
                <p className="claim-step">{emailStep ? "Step 1 of 2 · Confirm your email" : "Step 2 of 2 · Receive"}</p>
                {emailStep && (
                  <div className="claim-panel otp-panel">
                    <b>Confirm this email is yours</b>
                    <p>We send a code to {send.contact}.</p>
                    {!otpHasCode && (
                      <button type="button" className="btn-ghost" onClick={sendOtp} disabled={otpWorking || otpCooldown.seconds > 0}>
                        {otpState === "sending" ? "Sending code..." : otpCooldown.seconds > 0 ? `Try again in ${otpCooldown.seconds}s` : "Email me a code"}
                      </button>
                    )}
                    {otpHasCode && (
                      <><div className="row">
                        <input aria-label="Email verification code" className="input" disabled={otpWorking} value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" inputMode="numeric" autoComplete="one-time-code" />
                        <button type="button" className="btn" onClick={verifyOtp} disabled={otpWorking || otp.trim().length < 6}>Confirm</button>
                      </div>
                      <EmailCodeResend seconds={otpCooldown.seconds} disabled={otpState === "verifying"} sending={otpState === "resending"} onClick={sendOtp}/>
                      </>
                    )}
                    {otpNote && <p className="muted small" role="status">{otpNote}</p>}
                  </div>
                )}
                {!emailStep && (<>
                {!choice ? <><h2 className="claim-where">{addressClaim?"Open the recipient wallet":"Where should it land?"}</h2>{addressClaim&&<p className="muted small">This payment belongs to {short(send.destination)}. Open that wallet to claim it.</p>}
                <div className="claim-choices" role="group" aria-label="Claim destination">
                  <button disabled={addressClaim&&savedWallet?.publicKey!==send.destination} type="button" aria-pressed={choice === "create"} className={choice === "create" ? "on" : ""} onClick={() => setChoice("create")}>
                    <b>{savedWallet ? "My Anyway wallet" : "Create my wallet"}</b><span>{savedWallet ? "Already saved on this device." : "No app to install."}</span>
                  </button>
                  <button type="button" aria-pressed={choice === "connect"} className={choice === "connect" ? "on" : ""} onClick={() => setChoice("connect")}>
                    <b>I have a wallet</b><span>Connect it here.</span>
                  </button>
                  <button disabled={addressClaim} type="button" aria-pressed={choice === "paste"} className={choice === "paste" ? "on" : ""} onClick={() => setChoice("paste")}>
                    <b>Paste address</b><span>An address you own.</span>
                  </button>
                </div></> : <><div className="field-heading"><h2 className="claim-where">{choice==="create" ? (savedWallet || created ? "Your Anyway wallet" : "Create your wallet") : choice==="connect" ? "Connect your wallet" : "Enter your wallet address"}</h2><button type="button" className="btn-link" onClick={()=>{setChoice(null);setMessage("");}}>Change</button></div>

                {choice === "create" && (
                  <div className="claim-panel">
                    {!created && !savedWallet && (
                      <>
                        <p>Create a wallet on this device to receive {send.asset}.</p>
                        <label className="consent-row">
                          <input type="checkbox" checked={promo} onChange={(e) => setPromo(e.target.checked)} />
                          <span>Email me Anyway product updates and offers.</span>
                        </label>
                        <button className="btn claim-btn" onClick={makeWallet}>
                          Create my wallet
                        </button>
                      </>
                    )}
                    {!created && savedWallet && (
                      <p><b className="mono">{short(savedWallet.publicKey)}</b></p>
                    )}
                    {created && (
                      <>
                        <p><b className="mono">{short(created.publicKey)}</b></p>
                        <div className="backup-box">
                          <p>{backupSaved ? "Backup saved." : "Save your recovery backup in Settings."}</p>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {choice === "connect" && (
                  <div className="claim-panel">
                    {wallet
                      ? <><p>Connected: <b className="mono">{short(wallet)}</b>. Money lands there.</p><button type="button" className="btn-ghost" onClick={() => setClaimWallet(null)}>Use a different wallet</button></>
                      : <WalletPicker onConnect={(address, walletKind) => setClaimWallet({ address, kind: walletKind })} networkMode={mainnet ? "live" : "test"} compact />}
                  </div>
                )}

                {choice === "paste" && (
                  <div className="claim-panel">
                    <label htmlFor="claim-wallet-address">Your wallet address</label>
                    <input id="claim-wallet-address" className="input" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="G..." autoComplete="off" />
                    <p className="muted small">Only an address you control.</p>
                  </div>
                )}

                {(choice === "paste" || canClaim) && <button className="btn claim-btn" onClick={claim} disabled={!canClaim || expired}>
                  {`Claim ${Number(send.amount).toLocaleString()} ${send.asset}`}
                </button>}
                </>}
                </>)}
              </>
            ) : (
              <div className="claim-done"><h2>Status: {send.status}</h2></div>
            )}

            {message && state !== "done" && !working && (<>
              {send.asset !== "XLM" && /XLM|fee|reserve/i.test(message) && <FundingHelp live={mainnet} low/>}
              <FlowStatus
                stage={state === "claiming" || state === "creating" ? "sending" : /fail|error|not valid|could not|wrong/i.test(message) ? "failed" : "idle"}
                message={message}
                label="Claim update"
              />
            </>)}
            {send.status === "waiting" && !expired && state !== "done" && !working && (
              <button type="button" className="btn-link claim-howto" onClick={() => setHowToOpen(true)}>Need help claiming?</button>
            )}
          </>
        )}
      </main>
      {send?.status === "waiting" && !expired && state !== "done" && !working && (
        <HowTo
          id="claim"
          title="How to claim"
          forceOpen={howToOpen}
          onClose={() => setHowToOpen(false)}
          steps={[
            { heading: "Confirm your email", text: "Tap Email me a code, then type the 6-digit code from your inbox. This proves the money is yours." },
            { heading: "Choose where it lands", text: "Create a wallet here if you do not have one. It takes seconds and needs no app install. Or connect a wallet you already use." },
            { heading: "Tap Claim", text: "The money goes into that wallet. If you do not claim in time, the sender can reclaim it." },
          ]}
        />
      )}
    </div>
  );
}

