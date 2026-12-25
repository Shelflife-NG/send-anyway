"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";

export const short = (s: string) => (s && s.length > 18 ? `${s.slice(0, 6)}…${s.slice(-5)}` : s);
export const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export type WalletKind = "varial" | "xbull" | "lobstr" | "walletconnect" | "browser";
export const walletName: Record<WalletKind, string> = {
  varial: "Varial",
  xbull: "xBull",
  lobstr: "LOBSTR",
  walletconnect: "Mobile wallet",
  browser: "Anyway wallet",
};

// Never show the connection method as the wallet name. Old sessions may have saved it.
export const cleanWalletName = (name: string | null | undefined, fallback = "Mobile wallet") => {
  const value = (name || "").trim();
  return !value || /^walletconnect$/i.test(value) ? fallback : value;
};

export function useWallet() {
  const [wallet, setWallet] = useState("");
  const [kind, setKind] = useState<WalletKind>("varial");
  const [displayName, setDisplayName] = useState("");
  useEffect(() => {
    const sync = () => {
    const savedWallet = localStorage.getItem("sa-wallet") || "";
    const savedRaw = localStorage.getItem("sa-wallet-kind");
    const savedKind = (savedRaw === "freighter" ? "varial" : savedRaw) as WalletKind | null;
    if (!/^G[A-Z2-7]{55}$/.test(savedWallet) || !savedKind || !(savedKind in walletName)) {
      localStorage.removeItem("sa-wallet");
      localStorage.removeItem("sa-wallet-kind");
      localStorage.removeItem("sa-wc-topic");
      setWallet(""); setDisplayName("");
      return;
    }
    setWallet(savedWallet);
    setKind(savedKind);
    setDisplayName(savedKind === "walletconnect" ? cleanWalletName(localStorage.getItem("sa-wc-wallet-name")) : walletName[savedKind]);
    };
    sync();
    window.addEventListener("sa-wallet", sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener("sa-wallet", sync); window.removeEventListener("storage", sync); };
  }, []);
  function connect(value: string, nextKind: WalletKind = "varial") {
    const prior=localStorage.getItem("sa-wallet");if(prior && prior!==value){sessionStorage.removeItem("anyway-owner-token:"+prior);localStorage.removeItem("anyway-owner-token:"+prior);void fetch("/api/owner-session",{method:"DELETE"}).catch(()=>{});}
    setWallet(value);
    setKind(nextKind);
    localStorage.setItem("sa-wallet", value);
    localStorage.setItem("sa-wallet-kind", nextKind);
    setDisplayName(nextKind === "walletconnect" ? cleanWalletName(localStorage.getItem("sa-wc-wallet-name")) : walletName[nextKind]);
    window.dispatchEvent(new Event("sa-wallet"));
  }
  function disconnect() {
    if(wallet){sessionStorage.removeItem("anyway-owner-token:"+wallet);localStorage.removeItem("anyway-owner-token:"+wallet);}
    void fetch("/api/owner-session",{method:"DELETE"}).catch(()=>{});
    setWallet("");
    localStorage.removeItem("sa-wallet");
    localStorage.removeItem("sa-wallet-kind");
    localStorage.removeItem("sa-wc-topic");
    localStorage.removeItem("sa-wc-wallet-name");
    localStorage.removeItem("sa-wc-native");
    localStorage.removeItem("sa-wc-universal");
    localStorage.removeItem("WALLETCONNECT_DEEPLINK_CHOICE");
    setDisplayName("");
    window.dispatchEvent(new Event("sa-wallet"));
  }
  return { wallet, kind, displayName: displayName || walletName[kind], connect, disconnect };
}

const TESTNET_PASSPHRASE = "Test SDF Network ; September 2015";
const MAINNET_PASSPHRASE = "Public Global Stellar Network ; September 2015";

async function varialInstalled(api: any) {
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      if ((await api.isConnected()).isConnected) return true;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 350));
  }
  return false;
}

async function connectVarial(mode: Mode) {
  const api = await import("@stellar/varial-sdk");
  if (!(await varialInstalled(api))) {
    throw new Error("Varial was not detected. Install or unlock Varial (formerly Freighter), reload this page, then try again. On a phone, choose Mobile wallet, then Varial.");
  }
  const access = await api.requestAccess();
  if (access.error || !access.address) throw new Error(access.error?.message || "Varial connection was declined. Unlock Varial and approve the connection.");
  const network = await api.getNetwork();
  const wanted = mode === "live" ? MAINNET_PASSPHRASE : TESTNET_PASSPHRASE;
  if (!network.error && network.networkPassphrase && network.networkPassphrase !== wanted) {
    throw new Error(`Varial is on ${network.network || "another network"}. Switch Varial to ${mode === "live" ? "Mainnet" : "Testnet"}, then connect again.`);
  }
  return access.address;
}

async function connectXBull() {
  const api = (window as any).xBullSDK;
  if (!api) throw new Error("xBull is not installed in this browser. Install xBull, then reload this page.");
  await api.connect({ canRequestPublicKey: true, canRequestSign: true });
  const address = await api.getPublicKey();
  if (!address) throw new Error("xBull did not return an address.");
  return String(address);
}

async function connectLobstr() {
  const api = await import("@lobstrco/signer-extension-api");
  if (!(await api.isConnected())) throw new Error("LOBSTR signer extension is not connected. Install it, connect your LOBSTR app, then try again.");
  return api.getPublicKey();
}

let wcClient: any = null;
async function walletConnectClient() {
  const projectId = process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID;
  if (!projectId) throw new Error("Mobile wallet connection is not set up yet. Use the Anyway wallet or a browser wallet for now.");
  if (wcClient) return wcClient;
  const { SignClient } = await import("@walletconnect/sign-client");
  wcClient = await SignClient.init({
    projectId,
    metadata: {
      name: "Anyway",
      description: "Send money on Stellar, even if they are not ready.",
      url: "https://anyway.treshtech.dev",
      icons: ["https://anyway.treshtech.dev/anyway-logo.png?v=bceef7cc"],
      redirect: { universal: `${window.location.origin}${window.location.pathname}` },
    },
  });
  return wcClient;
}

export function walletConnectError(error: any, walletName = "That wallet", mode: Mode = "test") {
  const message = String(error?.message || error || "");
  console.error("[Anyway mobile wallet]", error);
  if (/user rejected|rejected by user|request rejected|declined/i.test(message)) {
    return `Connection declined in ${walletName}. Approve it in the wallet, or choose another wallet.`;
  }
  if (/unsupported.*chain|chain.*not supported|namespace|stellar:testnet|stellar:pubnet/i.test(message)) {
    return mode === "test"
      ? `${walletName} does not work with practice money. Use Varial or Scopuly for Test, or switch Anyway to Live for ${walletName}.`
      : `${walletName} is not on Stellar mainnet. Switch the wallet to mainnet, then try again.`;
  }
  if (/unsupported.*method|method.*not supported|stellar_sign/i.test(message)) {
    return `${walletName} cannot approve Stellar sends from this page. Choose Varial, Scopuly, LOBSTR, or HOT instead.`;
  }
  if (/origin|allowlist|unauthorized|forbidden|403|project id|projectId/i.test(message)) {
    return "This site is blocked from connecting to that wallet. Try another wallet, or reconnect after the site setup is fixed.";
  }
  if (/nothing was sent/i.test(message)) return message;
  if (/timed out|timeout|expired/i.test(message)) {
    return `${walletName} did not approve in time. Open the wallet, check the connection request, then try again.`;
  }
  if (/relay|websocket|network|fetch/i.test(message)) {
    return "Could not reach your wallet app. Check your connection, then try again.";
  }
  return message ? `${walletName} connection failed: ${message}` : `${walletName} connection failed. Try again, or choose another wallet.`;
}

async function connectWalletConnect(mode: Mode, showUri: (uri: string) => void, walletName = "That wallet") {
  const client = await walletConnectClient();
  const chain = mode === "live" ? "stellar:pubnet" : "stellar:testnet";
  let uri = "";
  let approval: () => Promise<any>;
  try {
    ({ uri, approval } = await client.connect({
      requiredNamespaces: {
        stellar: {
          chains: [chain],
          methods: ["stellar_signXDR"],
          events: ["accountsChanged"],
        },
      },
      optionalNamespaces: {
        stellar: {
          chains: [chain],
          methods: ["stellar_signAndSubmitXDR", "stellar_signMessage", "stellar_signAuthEntry"],
          events: ["chainChanged"],
        },
      },
    }));
  } catch (error) {
    throw new Error(walletConnectError(error, walletName, mode));
  }
  if (!uri) throw new Error("Could not start the wallet connection. Try again.");
  showUri(uri);
  let session: any;
  try {
    session = await Promise.race([
      approval(),
      new Promise((_, reject) => setTimeout(() => reject(new Error("Wallet approval timed out")), 120000)),
    ]);
  } catch (error) {
    throw new Error(walletConnectError(error, walletName, mode));
  }
  const accounts: string[] = session.namespaces?.stellar?.accounts || [];
  const account = accounts.find((value) => value.startsWith(`${chain}:`)) || "";
  if (!account) {
    throw new Error(mode === "test"
      ? `${walletName} connected without a practice-money account. Use Varial or Scopuly for Test, or switch Anyway to Live.`
      : `${walletName} connected without a real-money account. Switch the wallet to Live, then try again.`);
  }
  const address = account.split(":").pop() || "";
  if (!/^G[A-Z2-7]{55}$/.test(address)) throw new Error("That wallet did not return a valid wallet address.");
  localStorage.setItem("sa-wc-topic", session.topic);
  const peer = session.peer?.metadata?.name;
  if (peer) localStorage.setItem("sa-wc-wallet-name", peer);
  return address;
}

export function walletDeepLink(native: string, uri: string) {
  if (native.endsWith("/wc")) return `${native}?uri=${encodeURIComponent(uri)}`;
  const base = native.endsWith("/") ? native : `${native}/`;
  return `${base}wc?uri=${encodeURIComponent(uri)}`;
}

export type SignStage = "opening" | "waiting" | "returned" | "approved";

function withSignTimeout<T>(work: Promise<T>, name: string): Promise<T> {
  return Promise.race([
    work,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`${name} did not approve in time. Nothing was sent. Open the wallet, check the request, then try again.`)), 295000)),
  ]);
}

async function verifySignedXdr(signed: string, passphrase: string, address: string, name: string) {
  const StellarSdk = await import("@stellar/stellar-sdk");
  let tx: any;
  try { tx = StellarSdk.TransactionBuilder.fromXDR(signed, passphrase); }
  catch { throw new Error(`${name} returned something we cannot read. Nothing was sent. Try again.`); }
  const inner = tx.innerTransaction || tx;
  const hash = inner.hash();
  const keys = StellarSdk.Keypair.fromPublicKey(address);
  const ok = (inner.signatures || []).some((sig: any) => {
    const signature = typeof sig.signature === "function" ? sig.signature() : sig.signature;
    try { return Boolean(signature) && keys.verify(hash, signature); } catch { return false; }
  });
  if (!ok) throw new Error(`${name} approved with a different wallet or network. Nothing was sent. Check the wallet account and Test/Live mode, then try again.`);
}

function rememberWalletDeepLink(native = "", universal = "") {
  const href = (native || universal).replace(/\/wc\/?$/, "");
  if (href) localStorage.setItem("WALLETCONNECT_DEEPLINK_CHOICE", JSON.stringify({ href }));
  else localStorage.removeItem("WALLETCONNECT_DEEPLINK_CHOICE");
}

async function signWithWalletInner(
  kind: WalletKind,
  xdr: string,
  passphrase: string,
  address: string,
  mode: Mode,
  onStage?: (stage: SignStage) => void,
) {
  onStage?.("opening");
  if (kind === "browser") {
    const { unlockBrowserWallet } = await import("@/lib/browser-wallet");
    const StellarSdk = await import("@stellar/stellar-sdk");
    const parsed: any = StellarSdk.TransactionBuilder.fromXDR(xdr, passphrase);
    const inner = parsed.innerTransaction || parsed;
    const lines = (inner.operations || []).map((op: any) => {
      const asset = op.asset?.isNative?.() ? "XLM" : op.asset?.code || op.sendAsset?.code || op.destAsset?.code || "";
      if (op.type === "payment") return `Send ${op.amount} ${asset} to ${short(op.destination)}`;
      if (op.type === "createClaimableBalance") return `Send ${op.amount} ${asset}, waiting to be claimed`;
      if (op.type === "pathPaymentStrictSend") return `Swap ${op.sendAmount} ${op.sendAsset?.isNative?.() ? "XLM" : op.sendAsset?.code} for at least ${op.destMin} ${op.destAsset?.isNative?.() ? "XLM" : op.destAsset?.code}`;
      if (op.type === "changeTrust") return "Make this wallet ready to receive dollars";
      if (op.type === "claimClaimableBalance") return "Claim money into this wallet";
      if (op.type === "manageData") return "Confirm this action in your wallet";
      return "Approve this Stellar transaction";
    });
    onStage?.("waiting");
    const keys = await unlockBrowserWallet({
      title: mode === "live" ? "Approve real-money transaction" : "Approve practice transaction",
      detail: lines.join(". ") || "Confirm it is you before this wallet signs.",
      challenge: new Uint8Array(inner.hash()),
    });
    if (keys.publicKey() !== address) throw new Error("Saved wallet does not match this address.");
    const tx = StellarSdk.TransactionBuilder.fromXDR(xdr, passphrase) as any;
    tx.sign(keys);
    onStage?.("approved");
    return tx.toXDR();
  }
  if (kind === "varial") {
    const api = await import("@stellar/varial-sdk");
    if (!(await varialInstalled(api))) throw new Error("Varial is not open in this browser. Unlock Varial, reload this page, then try again.");
    const access = await api.requestAccess();
    if (access.error || !access.address) throw new Error(access.error?.message || "Varial connection was declined. Unlock Varial and approve it.");
    if (access.address !== address) throw new Error("Varial is showing a different wallet address. Switch account in Varial, then try again.");
    const network = await api.getNetwork();
    if (!network.error && network.networkPassphrase && network.networkPassphrase !== passphrase) {
      throw new Error(`Varial is on ${network.network || "another network"}. Switch Varial to ${mode === "live" ? "Live" : "Test"}, then try again.`);
    }
    onStage?.("waiting");
    const signed = await api.signTransaction(xdr, { networkPassphrase: passphrase, address });
    if (signed.error || !signed.signedTxXdr) throw new Error(signed.error?.message || "Varial did not approve. Open Varial, check the request, then try again.");
    onStage?.("approved");
    return signed.signedTxXdr;
  }
  if (kind === "xbull") {
    const api = (window as any).xBullSDK;
    if (!api) throw new Error("xBull is not installed in this browser.");
    await api.connect({ canRequestPublicKey: true, canRequestSign: true });
    const current = String(await api.getPublicKey());
    if (current !== address) throw new Error("xBull is showing a different wallet address. Switch account in xBull, then try again.");
    onStage?.("waiting");
    const signed = await api.signXDR(xdr, { network: passphrase, publicKey: address });
    const result = String(signed?.signedTxXdr || signed?.xdr || signed);
    if (!result || result === "[object Object]") throw new Error("xBull did not approve. Open xBull, check the request, then try again.");
    onStage?.("approved");
    return result;
  }
  if (kind === "lobstr") {
    if (mode === "test") throw new Error("LOBSTR works with real money only. Switch Anyway to Live, or use Varial, Scopuly, or the Anyway wallet for Test.");
    const api = await import("@lobstrco/signer-extension-api");
    if (!(await api.isConnected())) throw new Error("LOBSTR is not connected in this browser. Open the LOBSTR extension, connect your app, then try again.");
    const current = await api.getPublicKey();
    if (current !== address) throw new Error("LOBSTR is showing a different wallet address. Switch account in LOBSTR, then try again.");
    onStage?.("waiting");
    const result = await api.signTransaction(xdr);
    onStage?.("approved");
    return result;
  }
  if (kind === "walletconnect") {
    const client = await walletConnectClient();
    const topic = localStorage.getItem("sa-wc-topic") || "";
    let session: any = null;
    try { session = topic ? client.session.get(topic) : null; } catch { session = null; }
    if (!session) {
      localStorage.removeItem("sa-wc-topic");
      throw new Error("Your wallet connection expired. Connect your wallet again.");
    }
    const chain = mode === "live" ? "stellar:pubnet" : "stellar:testnet";
    const accounts: string[] = session.namespaces?.stellar?.accounts || [];
    if (!accounts.includes(`${chain}:${address}`)) {
      throw new Error(`Your wallet is connected for ${mode === "live" ? "practice money" : "real money"}, but Anyway is set to ${mode === "live" ? "Live" : "Test"}. Reconnect the wallet in this mode.`);
    }
    const methods: string[] = session.namespaces?.stellar?.methods || [];
    if (!methods.includes("stellar_signXDR")) {
      throw new Error("This wallet connection cannot approve sends. Disconnect it in More, then connect again.");
    }
    // SignClient opens its deep link in parallel with publishing the
    // request, so the wallet can receive requestId before the relay
    // delivers the request and show "request not found or has expired"
    // even though approval then arrives. Suppress the automatic deep
    // link, wait until the request is published, then open the wallet
    // once with that exact requestId + sessionTopic.
    const href = (localStorage.getItem("sa-wc-native")
      || session.peer?.metadata?.redirect?.native
      || localStorage.getItem("sa-wc-universal")
      || session.peer?.metadata?.redirect?.universal
      || "").replace(/\/wc\/?$/, "");
    localStorage.removeItem("WALLETCONNECT_DEEPLINK_CHOICE");
    sessionStorage.setItem("anyway-pending-approval", JSON.stringify({ at: Date.now(), wallet: cleanWalletName(localStorage.getItem("sa-wc-wallet-name")) }));
    const onReturn = () => { if (document.visibilityState === "visible") onStage?.("returned"); };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    onStage?.("waiting");
    let openedRequestId = "";
    const openWalletOnce = (event: any) => {
      if (!href || !event?.id || event.topic !== topic || openedRequestId) return;
      openedRequestId = String(event.id);
      // Small grace so the relay message lands in the wallet before the
      // deep link asks it to show that request.
      setTimeout(() => {
        if (document.visibilityState !== "visible") return;
        window.location.href = `${href}/wc?requestId=${encodeURIComponent(openedRequestId)}&sessionTopic=${encodeURIComponent(topic)}`;
      }, 900);
    };
    client.on("session_request_sent", openWalletOnce);
    const request = client.request({
      topic,
      chainId: chain,
      expiry: 300,
      request: {
        method: "stellar_signXDR",
        params: { xdr, chain, account: `${chain}:${address}` },
      },
    });
    let result: any;
    try {
      result = await Promise.race([
        request,
        new Promise((_, reject) => setTimeout(() => reject(new Error("Wallet approval timed out. Nothing was sent. Open the wallet to check for a pending request, then try again.")), 295000)),
      ]);
    } catch (error) {
      throw new Error(walletConnectError(error, localStorage.getItem("sa-wc-wallet-name") || "Your wallet", mode));
    } finally {
      client.off?.("session_request_sent", openWalletOnce);
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      sessionStorage.removeItem("anyway-pending-approval");
    }
    const signed = String(result?.signedXDR || result?.signedTxXdr || result?.xdr || result);
    if (!signed || signed === "[object Object]") throw new Error("Your wallet did not return an approval. Open the wallet, check the request, then try again.");
    onStage?.("approved");
    return signed;
  }
  throw new Error("This connection cannot approve sends. Connect Varial, xBull, LOBSTR, or a mobile wallet.");
}

let signInFlight = false;
export async function signWithWallet(
  kind: WalletKind,
  xdr: string,
  passphrase: string,
  address: string,
  mode: Mode,
  onStage?: (stage: SignStage) => void,
) {
  // One approval at a time. A double tap or a second flow starting while
  // the wallet is open must not create a duplicate WalletConnect request,
  // which is how stale "request not found" prompts pile up in the wallet.
  if (signInFlight) {
    throw new Error("A wallet approval is already open. Approve or reject it in your wallet first, then try again.");
  }
  signInFlight = true;
  try {
    const name = kind === "walletconnect" ? cleanWalletName(typeof localStorage !== "undefined" ? localStorage.getItem("sa-wc-wallet-name") : "") : walletName[kind];
    const signed = await withSignTimeout(
      signWithWalletInner(kind, xdr, passphrase, address, mode, (stage) => { if (stage !== "approved") onStage?.(stage); }),
      name,
    );
    await verifySignedXdr(signed, passphrase, address, name);
    onStage?.("approved");
    return signed;
  } finally {
    signInFlight = false;
  }
}

type WalletOption = {
  kind: WalletKind;
  name: string;
  detail: string;
  mark: string;
  className: string;
};

const walletOptions: WalletOption[] = [
  { kind: "varial", name: "Varial", detail: "Formerly Freighter · browser extension", mark: "V", className: "mark-varial" },
  { kind: "xbull", name: "xBull", detail: "Browser extension", mark: "xB", className: "mark-xbull" },
  { kind: "lobstr", name: "LOBSTR", detail: "Extension and mobile app", mark: "L", className: "mark-lobstr" },
  { kind: "walletconnect", name: "Mobile wallet", detail: "Open your wallet app and approve", mark: "M", className: "mark-walletconnect" },
];

export type ReceiverCheckResult = {
  destination: string;
  accountExists: boolean;
  hasTrustline: boolean;
  usdcBalance: string;
  xlmBalance: string;
  reserveXlm: string;
  issuer?: string;
  route: "direct" | "claimable";
  reason: string;
};

type MobileWallet = { id: string; name: string; detail: string; mark: string; native?: string; universal?: string; image?: string; chains: Mode[]; className: string };
const mobileWallets: MobileWallet[] = [
  { id: "varial", name: "Varial", detail: "Test and Live", mark: "V", native: "freighterwallet://wc-redirect", chains: ["test", "live"], className: "mark-varial" },
  { id: "lobstr", name: "LOBSTR", detail: "Live only", mark: "L", native: "lobstr://", chains: ["live"], className: "mark-lobstr" },
  { id: "hot", name: "HOT Wallet", detail: "Mobile wallet · Live only", mark: "H", native: "hotwallet://", chains: ["live"], className: "mark-hot" },
  { id: "scopuly", name: "Scopuly", detail: "Test and Live", mark: "S", native: "scopuly://", chains: ["test", "live"], className: "mark-scopuly" },
  { id: "other", name: "Other wallet", detail: "Any Stellar wallet app", mark: "M", chains: ["test", "live"], className: "mark-walletconnect" },
];

export function WalletPicker({
  onConnect,
  onReceiver,
  compact,
}: {
  onConnect: (value: string, kind: WalletKind) => void;
  onReceiver?: (receiver: string, asset: string, result: ReceiverCheckResult) => void;
  compact?: boolean;
}) {
  const { mode } = useMode();
  const [receiver, setReceiver] = useState("");
  const [receiverAsset, setReceiverAsset] = useState("USDC");
  const [receiverResult, setReceiverResult] = useState<ReceiverCheckResult | null>(null);
  const [receiverError, setReceiverError] = useState("");
  const [checkingReceiver, setCheckingReceiver] = useState(false);
  const [receiverSaved, setReceiverSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [qr, setQr] = useState("");
  const [uri, setUri] = useState("");
  const [wcOpen, setWcOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [wcWallet, setWcWallet] = useState<MobileWallet | null>(null);
  const [registry, setRegistry] = useState<MobileWallet[]>([]);
  const [registryState, setRegistryState] = useState<"idle" | "loading" | "ready" | "failed">("idle");
  const [walletSearch, setWalletSearch] = useState("");
  const [detected, setDetected] = useState<Record<string, boolean | null>>({
    varial: null,
    xbull: null,
    lobstr: null,
  });
  const wcReady = Boolean(process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID);

  useEffect(() => {
    let active = true;
    async function detect() {
      const found: Record<string, boolean> = { xbull: Boolean((window as any).xBullSDK) };
      try {
        const varial = await import("@stellar/varial-sdk");
        found.varial = await varialInstalled(varial);
      } catch { found.varial = false; }
      try {
        const lobstr = await import("@lobstrco/signer-extension-api");
        found.lobstr = Boolean(await lobstr.isConnected());
      } catch { found.lobstr = false; }
      if (active) setDetected(found);
    }
    detect();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!wcOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setWcOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [wcOpen]);

  useEffect(() => {
    if (!wcOpen) return;
    let active = true;
    async function loadRegistry() {
      setRegistryState("loading");
      try {
        const res = await fetch(`/api/wallets?mode=${mode}`);
        if (!res.ok) throw new Error(`Wallet list ${res.status}`);
        const data = await res.json();
        const wallets: MobileWallet[] = (data.wallets || []).map((wallet: any) => ({
          id: wallet.id,
          name: wallet.name,
          detail: mode === "live" ? "Real money · Stellar" : "Practice money · Stellar",
          mark: wallet.name.slice(0, 1),
          native: wallet.native,
          universal: wallet.universal,
          image: wallet.image,
          chains: [mode],
          className: "mark-walletconnect",
        }));
        if (!active) return;
        setRegistry(wallets);
        setRegistryState(wallets.length ? "ready" : "failed");
      } catch (error) {
        console.error("[Anyway wallet list]", error);
        if (active) setRegistryState("failed");
      }
    }
    loadRegistry();
    return () => { active = false; };
  }, [wcOpen, mode]);

  async function run(kind: WalletKind, action: () => Promise<string>) {
    setBusy(kind);
    setError("");
    try {
      onConnect(await action(), kind);
      setWcOpen(false);
    } catch (e: any) {
      setError(e?.message || "Connection failed.");
    }
    setBusy("");
  }

  function walletConnect() {
    setError("");
    setQr("");
    setUri("");
    setCopied(false);
    setWcWallet(null);
    setWalletSearch("");
    setError("");
    setWcOpen(true);
  }

  async function chooseMobileWallet(wallet: MobileWallet) {
    setWcWallet(wallet);
    setQr("");
    setUri("");
    setCopied(false);
    if (wallet.native) localStorage.setItem("sa-wc-native", wallet.native); else localStorage.removeItem("sa-wc-native");
    if (wallet.universal) localStorage.setItem("sa-wc-universal", wallet.universal); else localStorage.removeItem("sa-wc-universal");
    localStorage.removeItem("sa-wc-scheme");
    rememberWalletDeepLink(wallet.native, wallet.universal);
    localStorage.setItem("sa-wc-wallet-name", wallet.name);
    await run("walletconnect", () => connectWalletConnect(mode, async (value) => {
      setUri(value);
      setQr(await QRCode.toDataURL(value, { width: 280, margin: 1, color: { dark: "#171400", light: "#ffffff" } }));
      if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
        const link = wallet.native || wallet.universal ? walletDeepLink(wallet.native || wallet.universal || "", value) : value;
        setTimeout(() => { window.location.href = link; }, 450);
      }
    }, wallet.name));
  }

  function status(option: WalletOption) {
    if (busy === option.kind) return "Waiting";
    if (option.kind === "walletconnect") return wcReady ? "Choose" : "Setup";
    if (detected[option.kind] === null) return "Checking";
    return detected[option.kind] ? "Detected" : "Install";
  }

  function choose(option: WalletOption) {
    if (option.kind === "varial") run(option.kind, () => connectVarial(mode));
    if (option.kind === "xbull") run(option.kind, connectXBull);
    if (option.kind === "lobstr") {
      if (mode === "test") { setError("LOBSTR works with real money only. Switch to Live, or use Varial, Scopuly, or the Anyway wallet for Test."); return; }
      run(option.kind, connectLobstr);
    }
    if (option.kind === "walletconnect") walletConnect();
  }

  async function checkReceiver() {
    const destination = receiver.trim();
    setReceiverError("");
    setReceiverResult(null);
    setReceiverSaved(false);
    if (!/^G[A-Z2-7]{55}$/.test(destination)) {
      setReceiverError("Enter the full wallet address. It starts with G and has 56 characters.");
      return;
    }
    setCheckingReceiver(true);
    try {
      if (mode === "live") {
        const StellarSdk = await import("@stellar/stellar-sdk");
        const horizon = new StellarSdk.Horizon.Server("https://horizon.stellar.org");
        try {
          const account: any = await horizon.loadAccount(destination);
          const usdc = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === CIRCLE_USDC_ISSUER);
          const xlm = account.balances.find((b: any) => b.asset_type === "native");
          const ready = receiverAsset === "XLM" || Boolean(usdc);
          setReceiverResult({
            destination,
            accountExists: true,
            hasTrustline: receiverAsset === "XLM" ? true : Boolean(usdc),
            usdcBalance: usdc?.balance || "0",
            xlmBalance: xlm?.balance || "0",
            reserveXlm: (1 + 0.5 * (account.subentry_count || 0)).toFixed(1),
            issuer: CIRCLE_USDC_ISSUER,
            route: ready ? "direct" : "claimable",
            reason: ready
              ? "This receiver is ready. Money lands straight away."
              : "This wallet cannot receive dollars yet. Money will wait behind a claim link.",
          });
        } catch (e: any) {
          if (e?.response?.status !== 404) throw e;
          setReceiverResult({
            destination,
            accountExists: false,
            hasTrustline: receiverAsset === "XLM",
            usdcBalance: "0",
            xlmBalance: "0",
            reserveXlm: "1.5",
            issuer: CIRCLE_USDC_ISSUER,
            route: "claimable",
            reason: "No wallet found yet. Money will wait behind a claim link until they claim it.",
          });
        }
      } else {
        const res = await fetch("/api/check", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ destination, asset: receiverAsset }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not check that receiver.");
        setReceiverResult(data);
      }
    } catch (e: any) {
      setReceiverError(e?.message || "Could not check that receiver. Try again.");
    }
    setCheckingReceiver(false);
  }

  function continueToSend() {
    if (!receiverResult) return;
    if (onReceiver) {
      onReceiver(receiverResult.destination, receiverAsset, receiverResult);
      setReceiverSaved(true);
      document.querySelector(".wallet-grid")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const query = new URLSearchParams({ receiver: receiverResult.destination, asset: receiverAsset });
    window.location.assign(`/send?${query.toString()}`);
  }

  function focusWalletCards() {
    const first = document.querySelector<HTMLButtonElement>(".wallet-card:not(:disabled)");
    first?.scrollIntoView({ behavior: "smooth", block: "center" });
    first?.focus({ preventScroll: true });
  }

  return (
    <div className="wallet-picker">
      <div className="wallet-network">
        <span><i />{mode === "live" ? "Real money · Stellar" : "Practice money · Stellar"}</span>
        <small>{mode === "live" ? "Real money. Your wallet signs." : "Test money. Your wallet signs."}</small>
      </div>

      <div className="wallet-grid">
        {walletOptions.map((option) => (
          <button
            key={option.kind}
            type="button"
            className={`wallet-card${busy === option.kind ? " is-busy" : ""}`}
            disabled={busy !== "" || (option.kind === "walletconnect" && !wcReady)}
            onClick={() => choose(option)}
          >
            <span className={`wallet-mark ${option.className}`} aria-hidden="true">{option.mark}</span>
            <span className="wallet-card-copy"><b>{option.name}</b><small>{option.detail}</small></span>
            <span className={`wallet-status${detected[option.kind] || (option.kind === "walletconnect" && wcReady) ? " ready" : ""}`}>{status(option)}</span>
            <span className="wallet-arrow" aria-hidden="true">{busy === option.kind ? "…" : "›"}</span>
          </button>
        ))}
      </div>

      {!compact && (<section className="receiver-flow" aria-labelledby="receiver-flow-title">
        <div className="receiver-flow-head">
          <div>
            <p>Send to a Stellar address</p>
            <h3 id="receiver-flow-title">Check the receiver first</h3>
          </div>
          <span>{mode === "live" ? "Mainnet" : "Testnet"}</span>
        </div>

        <ol className="receiver-steps">
          <li className={!receiverResult ? "on" : "done"}><i>1</i><span>Enter address</span></li>
          <li className={checkingReceiver ? "on" : receiverResult ? "done" : ""}><i>2</i><span>Check readiness</span></li>
          <li className={receiverResult ? "on" : ""}><i>3</i><span>Continue to send</span></li>
        </ol>

        <label className="receiver-label" htmlFor="receiver-address">Receiver wallet address</label>
        <div className="receiver-input-row">
          <input
            id="receiver-address"
            className="input"
            value={receiver}
            onChange={(e) => {
              setReceiver(e.target.value);
              setReceiverResult(null);
              setReceiverError("");
              setReceiverSaved(false);
            }}
            placeholder="G..."
            autoComplete="off"
            spellCheck={false}
          />
          <div className="receiver-assets" role="group" aria-label="Asset to check">
            {["USDC", "XLM"].map((name) => (
              <button
                key={name}
                type="button"
                className={receiverAsset === name ? "on" : ""}
                onClick={() => {
                  setReceiverAsset(name);
                  setReceiverResult(null);
                  setReceiverSaved(false);
                }}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
        <p className="receiver-help">
          We check whether the account exists, whether it can receive {receiverAsset === "USDC" ? (mode === "live" ? "Circle USDC" : "test USDC") : "XLM"}, and how much XLM reserve it has.
        </p>
        <button
          type="button"
          className="btn-ghost receiver-check-btn"
          disabled={checkingReceiver || !receiver.trim()}
          onClick={checkReceiver}
        >
          {checkingReceiver ? "Checking account..." : "Check receiver"}
        </button>
        {receiverError && <p className="wallet-error" role="alert">{receiverError}</p>}

        {receiverResult && (
          <div className={`receiver-result ${receiverResult.route === "direct" ? "ready" : "waiting"}`} role="status">
            <div className="receiver-result-head">
              <span>{receiverResult.route === "direct" ? "✓" : "◷"}</span>
              <div>
                <b>{receiverResult.route === "direct" ? "Ready to receive" : "Not ready yet"}</b>
                <p>{receiverResult.reason}</p>
              </div>
            </div>
            <dl>
              <div><dt>Receiver</dt><dd>{short(receiverResult.destination)}</dd></div>
              <div><dt>Account</dt><dd>{receiverResult.accountExists ? "Found" : "Not created yet"}</dd></div>
              <div>
                <dt>{receiverAsset} trustline</dt>
                <dd>{receiverAsset === "XLM" ? "Not needed for XLM" : receiverResult.hasTrustline ? "Ready" : "Missing"}</dd>
              </div>
              <div><dt>XLM balance</dt><dd>{money(Number(receiverResult.xlmBalance || 0))} XLM</dd></div>
              <div><dt>Reserve</dt><dd>{receiverResult.reserveXlm} XLM</dd></div>
              <div><dt>Route</dt><dd>{receiverResult.route === "direct" ? "Direct payment" : "Claim link"}</dd></div>
            </dl>
            <div className="receiver-actions">
              <button type="button" className="btn" onClick={continueToSend}>
                {receiverSaved ? "Receiver added" : "Continue to send"}
              </button>
              <button type="button" className="btn-ghost" onClick={focusWalletCards}>
                Connect wallet to sign
              </button>
            </div>
            <p className="receiver-next">
              {receiverSaved
                ? "Receiver saved below. Connect your wallet above, then sign the send."
                : "Next, connect your wallet to sign. The receiver address will be filled in for you."}
            </p>
          </div>
        )}
      </section>)}

      {error && <p className="wallet-error" role="alert">{error}</p>}

      {wcOpen && (
        <div className="wc-backdrop" role="presentation" onMouseDown={() => setWcOpen(false)}>
          <section className="wc-modal" role="dialog" aria-modal="true" aria-labelledby="wc-title" onMouseDown={(event) => event.stopPropagation()}>
            <button type="button" className="wc-close" onClick={() => setWcOpen(false)} aria-label="Close wallet picker">×</button>
            {!wcWallet ? (
              <>
                <span className="wallet-mark mark-walletconnect wc-mark" aria-hidden="true">WC</span>
                <h2 id="wc-title">Choose your wallet</h2>
                <p>Tap your wallet. We open the app, you approve there, then come back here.</p>
                <label className="wc-search">
                  <span aria-hidden="true">⌕</span>
                  <input value={walletSearch} onChange={(event) => setWalletSearch(event.target.value)} placeholder="Search wallets" aria-label="Search wallets" />
                </label>
                <p className="wc-count">
                  {registryState === "loading" && "Loading Stellar wallets..."}
                  {registryState === "ready" && `${registry.length} wallets work with ${mode === "live" ? "real money" : "practice money"}`}
                  {registryState === "failed" && "Wallet list could not load. Featured wallets below still work."}
                </p>
                <div className="wc-wallet-list">
                  {(registryState === "ready" ? registry : mobileWallets.filter((wallet) => wallet.chains.includes(mode)))
                    .filter((wallet) => wallet.name.toLowerCase().includes(walletSearch.trim().toLowerCase()))
                    .map((wallet) => (
                    <button key={wallet.id} type="button" className="wc-wallet-row" onClick={() => chooseMobileWallet(wallet)}>
                      <span className={`wallet-mark ${wallet.className} wc-logo-wrap`} aria-hidden="true">
                        {wallet.mark}
                        {wallet.image && <img className="wc-wallet-logo" src={wallet.image} alt="" width={48} height={48} loading="lazy" onError={(event) => { event.currentTarget.style.display = "none"; }} />}
                      </span>
                      <span><b>{wallet.name}</b><small>{wallet.detail}</small></span>
                      <span aria-hidden="true">›</span>
                    </button>
                  ))}
                  {registryState === "ready" && registry.filter((wallet) => wallet.name.toLowerCase().includes(walletSearch.trim().toLowerCase())).length === 0 && (
                    <p className="wc-note">No wallet matches that search for {mode === "live" ? "real money" : "practice money"}.</p>
                  )}
                </div>
                {mode === "test" && <p className="wc-note">LOBSTR and HOT work with real money only. Varial and Scopuly also work with practice money.</p>}
                {error && <p className="wallet-error" role="alert">{error}</p>}
                <small>{mode === "live" ? "Real money" : "Practice money"} · Anyway never sees your private key.</small>
              </>
            ) : (
              <>
                <button type="button" className="wc-back" onClick={() => { setWcWallet(null); setError(""); }}>‹ Wallets</button>
                <span className={`wallet-mark ${wcWallet.className} wc-mark`} aria-hidden="true">{wcWallet.mark}</span>
                <h2 id="wc-title">Open {wcWallet.name}</h2>
                <p className="wc-mobile-copy">Approve the connection in {wcWallet.name}, then return to this page.</p>
                <p className="wc-desktop-copy">Scan with {wcWallet.name} on your phone, or open the app if you are already on it.</p>
                <div className="wc-qr-box">
                  {qr ? <img src={qr} alt={`QR code to connect ${wcWallet.name}`} width={280} height={280} /> : <span className="wc-spinner" aria-label="Preparing connection" />}
                </div>
                {error ? <p className="wallet-error" role="alert">{error}</p> : <p className="wc-waiting"><i />Waiting for {wcWallet.name} approval</p>}
                <div className="wc-actions">
                  <a className="btn" aria-disabled={!uri} href={uri ? (wcWallet.native || wcWallet.universal ? walletDeepLink(wcWallet.native || wcWallet.universal || "", uri) : uri) : undefined}>Open {wcWallet.name} app</a>
                  <button type="button" className="btn-ghost" disabled={!uri} onClick={async () => { await navigator.clipboard?.writeText(uri); setCopied(true); }}>{copied ? "Copied" : "Copy link"}</button>
                </div>
                <small>{mode === "live" ? "Real money" : "Practice money"} · Keep this page open while you approve.</small>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

export const CIRCLE_USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
export type Mode = "test" | "live";

export function useMode() {
  const [mode, setModeState] = useState<Mode>("test");
  useEffect(() => {
    const saved = localStorage.getItem("sa-mode");
    if (saved === "live" || saved === "test") setModeState(saved);
    const sync = () => {
      const value = localStorage.getItem("sa-mode");
      if (value === "live" || value === "test") setModeState(value);
    };
    window.addEventListener("sa-mode", sync);
    return () => window.removeEventListener("sa-mode", sync);
  }, []);
  function setMode(value: Mode) {
    setModeState(value);
    localStorage.setItem("sa-mode", value);
    window.dispatchEvent(new Event("sa-mode"));
  }
  return { mode, setMode };
}

export function ModeToggle() {
  const { mode, setMode } = useMode();
  return (
    <div className="mode-toggle" role="group" aria-label="Network mode">
      <button type="button" className={mode === "test" ? "on" : ""} onClick={() => setMode("test")}>Test</button>
      <button type="button" className={mode === "live" ? "on live-on" : ""} onClick={() => setMode("live")}>Live</button>
    </div>
  );
}

export function ModePill({ disabled = false }: { disabled?: boolean } = {}) {
  const { mode, setMode } = useMode();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  const options = [
    { value: "live" as Mode, name: "Mainnet", detail: "Live · real money" },
    { value: "test" as Mode, name: "Testnet", detail: "Test · practice money" },
  ];
  return (
    <div className="mode-pill-wrap">
      <button type="button" className={`mode-pill${mode === "live" ? " live" : ""}`} disabled={disabled} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {mode === "live" ? "Live · Real money" : "Test · Practice money"}<span aria-hidden="true">▾</span>
      </button>
      {open && <>
        <button type="button" className="mode-pill-scrim" aria-label="Close network menu" onClick={() => setOpen(false)} />
        <div className="mode-menu" role="menu" aria-label="Choose network">
          {options.map((option) => (
            <button key={option.value} type="button" role="menuitemradio" aria-checked={mode === option.value} className={mode === option.value ? "on" : ""} onClick={() => { setMode(option.value); setOpen(false); }}>
              <span><b>{option.name}</b><small>{option.detail}</small></span>
              {mode === option.value && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      </>}
    </div>
  );
}

export function ModeTag() {
  const { mode } = useMode();
  return mode === "live"
    ? <span className="live-tag">Live · Real money</span>
    : <span className="testnet-tag">Test · Practice money</span>;
}
