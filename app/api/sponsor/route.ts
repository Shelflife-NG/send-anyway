import { bindSponsoredHash, journalEntry, journalPayload } from "@/lib/transfer-journal";
import { NextRequest, NextResponse } from "next/server";
import * as StellarSdk from "@stellar/stellar-sdk";
import { testIssuer, testAssetIssuer, findSend, horizonFor } from "@/lib/stellar";
import { rateLimited, clientKey } from "@/lib/rate-limit";
import { xlmFunding, fundingMessage } from "@/lib/stellar-funding.mjs";
import { setupGrant, verifySetupGrant, walletSigned } from "@/lib/sponsor-policy";
import { recordActivity } from "@/lib/activity";

const CIRCLE = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

async function sponsor(mainnet: boolean) {
  if (!mainnet) return (await testIssuer()).issuer;
  if(process.env.ENABLE_MAINNET_SPONSORSHIP!=="1")return null;
  const secret = process.env.SPONSOR_SECRET;
  if (!secret) return null;
  return StellarSdk.Keypair.fromSecret(secret);
}

// Sponsor cover is always XLM, even when the money being sent is USDC:
// Stellar reserves and network fees are paid in XLM, never in the asset.
async function sponsorSpendableXlm(server: StellarSdk.Horizon.Server, sponsorKeys: StellarSdk.Keypair) {
  try {
    const account: any = await server.loadAccount(sponsorKeys.publicKey());
    const native = account.balances.find((b: any) => b.asset_type === "native");
    const xlm = Number(native?.balance || 0) - Number(native?.selling_liabilities || 0);
    const reserve = (2 + (account.subentry_count || 0) + (account.num_sponsoring || 0) - (account.num_sponsored || 0)) * 0.5;
    return Math.max(0, xlm - reserve);
  } catch {
    return -1; // sponsor account does not exist on this network yet
  }
}

function horizon(mainnet: boolean) {
  return horizonFor(mainnet ? "mainnet" : "testnet");
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if(await rateLimited(clientKey(req,"sponsor"),40))return NextResponse.json({error:"Too many requests. Try again shortly."},{status:429});
  const mainnet = body.network === "mainnet";
  const network=mainnet?"mainnet":"testnet";
  const passphrase = mainnet ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const server = horizon(mainnet);
  const statusOnly=body.action === "status";
  if(body.action==="submit-direct-fee")return NextResponse.json({error:"Normal payments use your own XLM for network fees. No payment was submitted."},{status:403});
  // No public fee subsidy for normal payments. The Testnet issuer may
  // sponsor disposable test setup/escrow; existing Live claims retain their
  // explicitly configured legacy recovery path.
  const sponsorKeys = (mainnet && body.action!=="feebump" || !mainnet && statusOnly) ? null : await sponsor(mainnet).catch(() => null);

  try {
    if (body.action === "status") {
      const key = mainnet ? sponsorKeys?.publicKey() : (()=>{try{return testAssetIssuer();}catch{return undefined;}})();
      const directFeeAvailable=false;
      if (!key) return NextResponse.json({ available: false, directFeeAvailable, reason: "not-funded" });
      const spendable = await sponsorSpendableXlm(server, StellarSdk.Keypair.fromPublicKey(key));
      return NextResponse.json({
        available: spendable >= 1.01,
        directFeeAvailable,
        sponsor: key,
        reason: spendable < 0 ? "sponsor-missing" : spendable >= 1.01 ? "ready" : "sponsor-low",
      });
    }

    if (body.action === "submit-sponsored") {
      if(mainnet)return NextResponse.json({error:"Live sponsorship is unavailable. Use the managed email transfer flow. No payment was submitted."},{status:403});
      if(await rateLimited("sponsor-budget:"+network,20,86400000))return NextResponse.json({error:"Setup cover is temporarily busy."},{status:429});
      // Sender signed a send whose waiting-money reserve is sponsored in
      // XLM. Verify the exact shape before the sponsor signs anything, so
      // the sponsor can never be used to pay for other operations.
      if (!sponsorKeys) return NextResponse.json({ error: "Setup cover is not funded yet." }, { status: 501 });
      const inner = StellarSdk.TransactionBuilder.fromXDR(String(body.xdr || ""), passphrase) as StellarSdk.Transaction;
      const ops: any[] = inner.operations || [];
      const claimable = ops.find((op) => op.type === "createClaimableBalance");
      const begin = ops.find((op) => op.type === "beginSponsoringFutureReserves");
      const end = ops.find((op) => op.type === "endSponsoringFutureReserves");
      const assetOk = claimable && (
        (claimable.asset?.isNative?.() && claimable.asset.code === "XLM") ||
        (claimable.asset?.code === "USDC" && claimable.asset?.issuer === (mainnet ? CIRCLE : (await testIssuer()).asset.getIssuer()))
      );
      const shapeOk = ops.length === 3 && ops[0]===begin && ops[1]===claimable && ops[2]===end && begin && claimable && end
        && inner.source!==sponsorKeys.publicKey() && walletSigned(inner,inner.source)
        && (!claimable.source||claimable.source===inner.source)
        && claimable.claimants?.length===2 && claimable.claimants.some((c:any)=>c.destination===inner.source)
        && claimable.claimants.every((c:any)=>c.destination!==sponsorKeys.publicKey())
        && begin.sponsoredId === inner.source
        && begin.source === sponsorKeys.publicKey()
        && end.source === inner.source
        && assetOk
        && Number(claimable.amount) > 0 && Number(claimable.amount) <= 10000;
      if (!shapeOk) return NextResponse.json({ error: "That send cannot be covered. Nothing was sent." }, { status: 400 });
      const spendable = await sponsorSpendableXlm(server, sponsorKeys);
      if (spendable < 1.01) {
        return NextResponse.json({ error: "Setup cover is low right now, so this send cannot be covered. Nothing was sent. Try again later." }, { status: 501 });
      }
      const innerHash=Buffer.from(inner.hash()).toString("hex");
      const id=String(body.id||""),capability=String(body.capability||"");
      const entry=await journalEntry(id,capability);
      if(!entry||entry.completed||entry.network!==network||entry.inner_hash!==innerHash||entry.tx_hash!==innerHash||
         journalPayload(entry).record.route!=="claimable"||Number(inner.fee)>3000)
        return NextResponse.json({error:"No eligible pending transfer approval."},{status:403});
      if(await rateLimited("sponsor-claimable-wallet:"+inner.source,2,86400000))
        return NextResponse.json({error:"Reserve cover limit reached."},{status:429});
      inner.sign(sponsorKeys);
      const bump = StellarSdk.TransactionBuilder.buildFeeBumpTransaction(sponsorKeys, "1000", inner, passphrase);
      bump.sign(sponsorKeys);
      if(!await bindSponsoredHash(id,capability,network,innerHash,Buffer.from(bump.hash()).toString("hex")))return NextResponse.json({error:"This approval is already being processed."},{status:409});
      const result: any = await server.submitTransaction(bump);
      return NextResponse.json({ hash: result.hash, result_xdr: result.result_xdr });
    }

    if (body.action === "submit") {
      const tx = StellarSdk.TransactionBuilder.fromXDR(String(body.xdr || ""), passphrase) as StellarSdk.Transaction;
      const approved=verifySetupGrant(tx,String(body.setupGrant||""),network);
      if(!approved)return NextResponse.json({error:"Setup approval is invalid or expired. Request a fresh setup."},{status:403});
      const subsidized=Boolean(sponsorKeys && (tx.source===sponsorKeys.publicKey() || tx.operations.some(op=>op.source===sponsorKeys.publicKey())));
      if(subsidized){
        if(await rateLimited("sponsor-setup:"+approved,2,86400000)||await rateLimited("sponsor-budget:"+network,20,86400000))return NextResponse.json({error:"Testnet setup temporarily unavailable. Try again later."},{status:429});
        tx.sign(sponsorKeys!);
      }
      const result: any = await server.submitTransaction(tx);
      const trustOp: any = (tx.operations || []).find((op: any) => op.type === "changeTrust");
      const readyWallet = trustOp?.source || tx.source;
      if (/^G[A-Z2-7]{55}$/.test(String(readyWallet || ""))) {
        await recordActivity({
          wallet: readyWallet, kind: "ready", title: "USDC enabled",
          detail: "USDC trustline added", network: mainnet ? "mainnet" : "testnet",
          txHash: result.hash,
        });
      }
      return NextResponse.json({ hash: result.hash });
    }

    if (body.action === "feebump") {
      if (!sponsorKeys) return NextResponse.json({ error: "Live setup cover is not funded yet. Your wallet can still set itself up if it has some XLM." }, { status: 501 });
      if ((await sponsorSpendableXlm(server, sponsorKeys)) < 0.01) {
        return NextResponse.json({ error: "Setup cover is low right now. The money is still waiting safely. Try again later." }, { status: 501 });
      }
      const inner = StellarSdk.TransactionBuilder.fromXDR(String(body.xdr || ""), passphrase) as StellarSdk.Transaction;
      const op:any=inner.operations?.[0];
      const send=await findSend(String(body.sendId||""));
      const eligible=send&&send.network===network&&send.status==="waiting"&&send.destination===inner.source&&inner.source!==sponsorKeys.publicKey()&&walletSigned(inner,inner.source)&&inner.operations.length===1&&op?.type==="claimClaimableBalance"&&op.balanceId===send.balanceId&&(!op.source||op.source===inner.source);
      if(!eligible)return NextResponse.json({error:"This transaction is not eligible for fee cover. Use your wallet to submit it."},{status:501});
      if(await rateLimited("sponsor-claim:"+send.id,3,600000)||await rateLimited("sponsor-budget:"+network,20,86400000))return NextResponse.json({error:"Fee cover limit reached."},{status:429});
      const bump = StellarSdk.TransactionBuilder.buildFeeBumpTransaction(sponsorKeys, "100000", inner, passphrase);
      bump.sign(sponsorKeys);
      const result: any = await server.submitTransaction(bump);
      return NextResponse.json({ hash: result.hash });
    }

    const destination = String(body.destination || "");
    if (!/^G[A-Z2-7]{55}$/.test(destination)) {
      return NextResponse.json({ error: "Enter a valid Stellar address." }, { status: 400 });
    }
    const issuer = mainnet ? CIRCLE : (await testIssuer()).asset.getIssuer();
    const asset = new StellarSdk.Asset("USDC", issuer);

    let account: any = null;
    try { account = await server.loadAccount(destination); } catch (error:any) { if(error?.response?.status!==404)throw error; }
    const hasTrust = Boolean(account?.balances?.some((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer));
    if (account && (body.asset === "XLM" || hasTrust)) {
      return NextResponse.json({ ready: true, stage: "ready" });
    }
    if (!sponsorKeys) {
      if (!account) {
        return NextResponse.json({ error: "Receive XLM on Stellar to activate this wallet, then enable USDC. See Get XLM for help." }, { status: 501 });
      }
      const latest=await server.ledgers().order("desc").limit(1).call();
      const funding=xlmFunding(account,{baseReserveStroops:Number(latest.records[0]?.base_reserve_in_stroops),feeStroops:Number(StellarSdk.BASE_FEE),additionalReserves:1});
      if(!funding.ready)return NextResponse.json({error:fundingMessage(funding)},{status:400});
      const selfTx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.changeTrust({ asset, source: destination }))
        .setTimeout(180)
        .build();
      return NextResponse.json({ ready: false, stage: "trustline", selfPay: true, xdr: selfTx.toXDR(), setupGrant:setupGrant(selfTx,destination,network) });
    }
    const neededXlm = !account && body.asset !== "XLM" ? 1.51 : account ? 0.51 : 1.01;
    const spendableXlm = await sponsorSpendableXlm(server, sponsorKeys);
    if (spendableXlm < neededXlm) {
      return NextResponse.json({
        error: mainnet
          ? "Setup cover is low right now, so we cannot set this wallet up for free yet. The money is still waiting safely. Try again later."
          : "Testnet setup cover is low right now. Try again in a moment.",
      }, { status: 501 });
    }
    const sponsorAccount = await server.loadAccount(sponsorKeys.publicKey());

    const txSource = account ? await server.loadAccount(destination) : sponsorAccount;
    const builder = new StellarSdk.TransactionBuilder(txSource, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
      .addOperation(StellarSdk.Operation.beginSponsoringFutureReserves({ sponsoredId: destination, source: sponsorKeys.publicKey() }));
    if (!account) {
      builder.addOperation(StellarSdk.Operation.createAccount({ destination, startingBalance: "0" }));
      if (body.asset !== "XLM") {
        builder.addOperation(StellarSdk.Operation.changeTrust({ asset, source: destination }));
      }
    } else {
      builder.addOperation(StellarSdk.Operation.changeTrust({ asset, source: destination }));
    }
    const tx = builder
      .addOperation(StellarSdk.Operation.endSponsoringFutureReserves({ source: destination }))
      .setTimeout(180)
      .build();
    return NextResponse.json({ ready: false, stage: account ? "trustline" : "account", xdr: tx.toXDR(), sponsor: sponsorKeys.publicKey(), setupGrant:setupGrant(tx,destination,network) });
  } catch (e: any) {
    const codes = e?.response?.data?.extras?.result_codes;
    const raw = codes ? JSON.stringify(codes) : String(e?.message || "");
    const error = /op_low_reserve|tx_insufficient_balance/i.test(raw)
      ? "Setup cover could not lock the XLM reserve for this wallet. The money is still waiting safely. Try again later."
      : /op_no_trust|trust/i.test(raw)
        ? "The dollar setup did not finish. Tap Make ready again and approve in your wallet."
        : /not found|404/i.test(raw)
          ? "We could not find that wallet on this network. Check Test or Live matches your wallet, then try again."
          : "Dollar setup failed. Check Test or Live matches your wallet, approve in your wallet, then try again.";
    return NextResponse.json({ error }, { status: 400 });
  }
}
