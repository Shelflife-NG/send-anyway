import { NextRequest, NextResponse } from "next/server";
import * as StellarSdk from "@stellar/stellar-sdk";
import { testIssuer } from "@/lib/stellar";
import { recordActivity } from "@/lib/activity";

const CIRCLE = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

async function sponsor(mainnet: boolean) {
  if (!mainnet) return (await testIssuer()).issuer;
  const secret = process.env.SPONSOR_SECRET;
  if (!secret) return null;
  return StellarSdk.Keypair.fromSecret(secret);
}

function horizon(mainnet: boolean) {
  return new StellarSdk.Horizon.Server(mainnet ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const mainnet = body.network === "mainnet";
  const passphrase = mainnet ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
  const server = horizon(mainnet);
  const sponsorKeys = await sponsor(mainnet).catch(() => null);

  try {
    if (body.action === "submit") {
      const tx = StellarSdk.TransactionBuilder.fromXDR(String(body.xdr || ""), passphrase) as StellarSdk.Transaction;
      if (sponsorKeys) tx.sign(sponsorKeys);
      const result: any = await server.submitTransaction(tx);
      const trustOp: any = (tx.operations || []).find((op: any) => op.type === "changeTrust");
      const readyWallet = trustOp?.source || tx.source;
      if (/^G[A-Z2-7]{55}$/.test(String(readyWallet || ""))) {
        await recordActivity({
          wallet: readyWallet, kind: "ready", title: "Made ready to receive dollars",
          detail: "USDC trustline added", network: mainnet ? "mainnet" : "testnet",
          txHash: result.hash,
        });
      }
      return NextResponse.json({ hash: result.hash });
    }

    if (body.action === "feebump") {
      if (!sponsorKeys) return NextResponse.json({ error: "Live setup cover is not funded yet. Your wallet can still set itself up if it has some XLM." }, { status: 501 });
      const inner = StellarSdk.TransactionBuilder.fromXDR(String(body.xdr || ""), passphrase) as StellarSdk.Transaction;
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
    try { account = await server.loadAccount(destination); } catch {}
    const hasTrust = Boolean(account?.balances?.some((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer));
    if (account && (body.asset === "XLM" || hasTrust)) {
      return NextResponse.json({ ready: true, stage: "ready" });
    }
    if (!sponsorKeys) {
      if (!account) {
        return NextResponse.json({ error: "This live wallet does not exist on Stellar yet, and live setup cover is not funded. Fund the wallet with a little XLM first, then tap Make ready again." }, { status: 501 });
      }
      const selfTx = new StellarSdk.TransactionBuilder(await server.loadAccount(destination), { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.changeTrust({ asset, source: destination }))
        .setTimeout(180)
        .build();
      return NextResponse.json({ ready: false, stage: "trustline", selfPay: true, xdr: selfTx.toXDR() });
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
    return NextResponse.json({ ready: false, stage: account ? "trustline" : "account", xdr: tx.toXDR(), sponsor: sponsorKeys.publicKey() });
  } catch (e: any) {
    const codes = e?.response?.data?.extras?.result_codes;
    const raw = codes ? JSON.stringify(codes) : String(e?.message || "");
    const error = /op_low_reserve|tx_insufficient_balance/i.test(raw)
      ? "This wallet needs a little more XLM locked before it can receive dollars. Add some XLM, then tap Make ready again."
      : /op_no_trust|trust/i.test(raw)
        ? "The dollar setup did not finish. Tap Make ready again and approve in your wallet."
        : /not found|404/i.test(raw)
          ? "We could not find that wallet on this network. Check Test or Live matches your wallet, then try again."
          : "Dollar setup failed. Check Test or Live matches your wallet, approve in your wallet, then try again.";
    return NextResponse.json({ error }, { status: 400 });
  }
}
