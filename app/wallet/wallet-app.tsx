"use client";
import { useEffect, useRef, useState } from "react";
import { useCurrencyValuation } from "./use-currency-valuation";
import { formatFiat, currencyName, walletValuation } from "../../lib/wallet-valuation.mjs";
import { useToast } from "../toast";
import { EmailCodeResend, useEmailCodeCooldown } from "../email-code-resend";
import { CODE_RESEND_SECONDS, codeRetryDelay } from "../../lib/email-code-policy.mjs";
import { FlowStatus, isFlowActive, type FlowStage } from "../feedback";
import { plainSendError, assertRecordingReady, journalTransfer, recoverTransfer, loadPendingTransfer } from "../send-record";
import { ThemeToggle } from "../theme";
import Link from "next/link";
import QRCode from "qrcode";
import * as StellarSdk from "@stellar/stellar-sdk";
import { WalletPicker, useWallet, useMode, currentMode, ModeToggle, signWithWallet, short, money, walletName, CIRCLE_USDC_ISSUER } from "../wallet";
import { LogoMark } from "../site";
import { PageStatus } from "../page-status";
import { House, PaperPlaneTilt, QrCode, ClockCounterClockwise, DotsThree, Copy, CheckCircle, Eye, EyeSlash, ShieldCheck, LinkSimple, ArrowClockwise, Info, CaretRight, ArrowDownLeft, ArrowUpRight, ArrowsLeftRight, Gear, Code, Bank, MagnifyingGlass, DownloadSimple, X } from "@phosphor-icons/react";
import { createBrowserWallet, importBrowserWallet, savedBrowserWallet, exportBrowserWalletSecret, setBrowserWalletEmail, setBrowserWalletPin, checkBrowserWalletPin, signBrowserWalletMessage, requireEmailBackup } from "@/lib/browser-wallet";
import { askRecoveryCode } from "../recovery-code";
import { encryptBackup, decryptBackup, isStrongBackup } from "@/lib/encrypted-backup";
import { askWalletPin } from "../approval-gate";
import { downloadTextFile } from "../download";
import { useSends, SendsTable, useActivity, ActivityIcon } from "../dashboard/data";
import { recordActivity } from "../activity-client";
import { activityMatches, activityCsv, usableRecipient } from "../../lib/wallet-tools.mjs";
import { ShareAddress, PaymentRequestForm } from "../receive-tools";
import { ChoiceDialog } from "../action-dialog";
import { PaymentMemo } from "../payment-memo";
import { RecipientPicker, rememberRecipient } from "../recipient-picker";
import { AmountHint } from "../amount-hint";
import { useRouter } from "next/navigation";
import { useWalletCompletion, type CompletionData } from "./completion-context";
import { sendCompletion, completionPath } from "../../lib/transaction-completion.mjs";
import { prepareTransfer, transferKey, type PreparedTransfer } from "../transfer-review";
import { useDialogFocus } from "../dialog-focus";
import { FundingHelp } from "../funding-help";
import { TransferReviewCard } from "../transfer-review-card";
import { AssetIcon } from "../asset-icon";
import { HelpTip } from "../help-tip";
import { xlmFunding, fundingMessage } from "../../lib/stellar-funding.mjs";
import { validTransferAmount, validRecipient } from "../../lib/transfer-rules.mjs";

export default function WalletApp({ initialTab = "home" }: { initialTab?: string }) {
  const { wallet, kind, displayName, connect, disconnect, ready: walletReady, sessionError } = useWallet();
  const { mode, ready: modeReady } = useMode();
  const live = mode === "live";
  const router = useRouter();
  const { setCompletion } = useWalletCompletion();
  const [openingCompletion, setOpeningCompletion] = useState(false);
  function openCompletion(data: CompletionData) {
    setOpeningCompletion(true);
    setCompletion(data);
    router.replace(completionPath(data.id, data.network));
  }
  const [tab, setTab] = useState(initialTab);
  const [settingsSection, setSettingsSection] = useState("general");
  const [activityFilter, setActivityFilter] = useState("all");
  const [activityQuery,setActivityQuery]=useState("");
  const [filterOpen,setFilterOpen]=useState(false);
  const [currencyOpen,setCurrencyOpen]=useState(false);
  const activityOptions = [["all","All activity"],["waiting","Waiting"],["send","Sent"],["receive","Received"],["swap","Swaps"],["account","Wallet & security"]] as const;
  const [activitySearchOpen,setActivitySearchOpen]=useState(false);
  useEffect(()=>{setFilterOpen(false);setCurrencyOpen(false);},[tab,wallet,mode]);
  useEffect(()=>{setActivityQuery("");setActivitySearchOpen(false);setActivityFilter("all");},[wallet,mode]);
  const [showBalance, setShowBalance] = useState(true);
  const needsBalance = ["home","send","swap","receive","receive-address","receive-setup"].includes(tab);
  const historyEnabled = tab === "home" || tab === "activity";
  const { sends, state: sendsState, refresh: refreshSends, loadMore: moreSends, hasMore: hasMoreSends } = useSends({ enabled: historyEnabled, pageSize: 15 });
  // Keep the pending indicator independent of recent-history pagination and the current tab.
  const { sends: waitingSends, state: waitingState, refresh: refreshWaiting, loadMore: moreWaiting, hasMore: hasMoreWaiting } = useSends({ enabled: Boolean(wallet) && modeReady, pageSize: 15, status: "waiting" });
  const hasWaitingTransfers = waitingSends.some((send: any) => send.sender === wallet && send.status === "waiting");
  const activitySends = tab === "activity" && activityFilter === "waiting"
    ? Array.from(new Map([...waitingSends, ...sends].map((send: any) => [send.id, send])).values())
    : sends;
  const { activity, accountActivity, activityState, refreshActivity, loadMore: moreActivity, hasMore: hasMoreActivity } = useActivity(activitySends, historyEnabled);
  const refreshHistoryRef=useRef(()=>{});
  refreshHistoryRef.current=()=>{refreshWaiting();if(historyEnabled){refreshSends();refreshActivity();}};
  useEffect(() => {
    if (!wallet || !modeReady) return;
    let lastRefresh=0;
    const onVisible = () => { if (document.visibilityState === "visible"&&Date.now()-lastRefresh>1500) {lastRefresh=Date.now();refreshHistoryRef.current();} };
    document.addEventListener("visibilitychange", onVisible);window.addEventListener("focus",onVisible);
    return () => {document.removeEventListener("visibilitychange", onVisible);window.removeEventListener("focus",onVisible);};
  }, [wallet, live, modeReady,historyEnabled]);
  const allActivity = [...activity, ...accountActivity].sort((a,b)=>String(b.at).localeCompare(String(a.at)));
  const filteredActivity = allActivity.filter(item => activityMatches(item,activityQuery) && (activityFilter==="all" || (activityFilter==="waiting" ? item.status==="waiting"||item.status==="expired" : activityFilter==="account" ? ["wallet","security","developer","ready"].includes(item.kind) : activityFilter==="receive" ? ["receive","claim","test-funds"].includes(item.kind) : activityFilter==="send" ? ["send","return","cancel"].includes(item.kind) : item.kind===activityFilter)));
  const [balances, setBalances] = useState<any>(null);
  const { rates, currency, selectCurrency, ready: currencyReady, rateLoading, options: currencies, valuation } = useCurrencyValuation(Boolean(wallet && (tab === "home" || tab === "settings" || tab === "send" || tab === "swap")), balances);
  const [balanceError, setBalanceError] = useState(false);
  const [qr, setQr] = useState("");
  const [incomingData,setIncomingData]=useState<{scope:string;claims:any[]}>({scope:"",claims:[]});
  const incomingScope=wallet+":"+(live?"mainnet":"testnet");
  const incomingClaims=incomingData.scope===incomingScope?incomingData.claims:[];
  const [incomingError,setIncomingError]=useState(false);
  useEffect(()=>{
    let active=true,inFlight=false;setIncomingError(false);
    if(!modeReady||!wallet)return;
    async function refreshIncoming(){
      if(inFlight||document.visibilityState==="hidden")return;inFlight=true;
      try{const r=await fetch("/api/address-claims?wallet="+encodeURIComponent(wallet)+"&network="+(live?"mainnet":"testnet"),{cache:"no-store",signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error();const d=await r.json();if(active){setIncomingData({scope:incomingScope,claims:d.claims||[]});setIncomingError(false);}}
      catch{if(active)setIncomingError(true);}finally{inFlight=false;}
    }
    void refreshIncoming();const timer=setInterval(refreshIncoming,60000);
    document.addEventListener("visibilitychange",refreshIncoming);window.addEventListener("focus",refreshIncoming);
    return()=>{active=false;clearInterval(timer);document.removeEventListener("visibilitychange",refreshIncoming);window.removeEventListener("focus",refreshIncoming);};
  },[wallet,live,tab,modeReady]);
  async function openIncomingClaim(claim:any){
    if(busy||!wallet)return;
    setBusy(true);setStage("opening");setStageMessage("Approve to open this waiting transfer. No payment will be sent.");
    try{
      const passphrase=live?StellarSdk.Networks.PUBLIC:StellarSdk.Networks.TESTNET;
      const value=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(claim.balanceId)))).map(b=>b.toString(16).padStart(2,"0")).join("");
      const proof=new StellarSdk.TransactionBuilder(new StellarSdk.Account(wallet,"0"),{fee:StellarSdk.BASE_FEE,networkPassphrase:passphrase}).addOperation(StellarSdk.Operation.manageData({name:"sa-recover",value})).setTimeout(180).build();
      const signed=await signWithWallet(kind,proof.toXDR(),passphrase,wallet,mode,(next)=>{if(next==="waiting"){setStage("waiting");setStageMessage(`Approve in ${displayName}, then return here.`);}else if(next==="returned"){setStage("waiting");setStageMessage("Checking wallet approval…");}else if(next==="approved"){setStage("sending");setStageMessage("Opening payment…");}});
      const res=await fetch("/api/address-claims",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({network:live?"mainnet":"testnet",wallet,balanceId:claim.balanceId,proofXdr:signed})});
      const data=await res.json();if(!res.ok)throw Error(data.error);
      window.location.assign("/claim/"+data.id);
    }catch(e:any){setStage("failed");setStageMessage(e.message||"Could not open this transfer.");}
    finally{setBusy(false);}
  }

  const toast = useToast();
  const setMessage = (text: string) => { if (text) toast(text, /fail|error|not valid|could not|wrong/i.test(text) ? "err" : "info"); };
  const [importSecret, setImportSecret] = useState("");
  const [replaceWallet,setReplaceWallet]=useState(false);
  const [saved, setSaved] = useState<any>(null);
  const [amount, setAmount] = useState("");
  const [asset, setAsset] = useState("USDC");
  const [contact, setContact] = useState("");
  const [confirmContact, setConfirmContact] = useState("");
  const [memoType,setMemoType]=useState("none");const [memo,setMemo]=useState("");
  useEffect(()=>{setMemoType("none");setMemo("");},[contact,wallet,mode]);
  const [expiry, setExpiry] = useState("10080");
  const [review, setReview] = useState<PreparedTransfer | null>(null);
  const [selection, setSelection] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [claimLink, setClaimLink] = useState("");
  const [stage, setStage] = useState<FlowStage>("idle");
  const [stageMessage, setStageMessage] = useState("");
  const [sentKey, setSentKey] = useState("");
  const [pendingRecord,setPendingRecord]=useState<any>(null);
  useEffect(()=>{const entry=wallet?loadPendingTransfer(wallet,live?"mainnet":"testnet"):null;setPendingRecord(entry);if(entry){setStage("pending");setStageMessage("A transfer is awaiting confirmation. We will keep checking it.");}},[wallet,live]);

  const [revealedSecret, setRevealedSecret] = useState("");
  const [revealUnderstood, setRevealUnderstood] = useState(false);
  const [signinEmail, setSigninEmail] = useState("");
  const [signinCode, setSigninCode] = useState("");
  const [signinState, setSigninState] = useState("idle");
  const signinCooldown = useEmailCodeCooldown();
  const signinHasCode = ["sent", "verifying", "resending"].includes(signinState);
  const signinWorking = ["sending", "resending", "verifying"].includes(signinState);
  const [signinNote, setSigninNote] = useState("");
  const [linkedEmail, setLinkedEmail] = useState("");
  const [backupDone, setBackupDone] = useState(false);
  const [pinCurrent, setPinCurrent] = useState("");
  const [pinNext, setPinNext] = useState("");
  const [pinAgain, setPinAgain] = useState("");
  const [authView, setAuthView] = useState<"signin" | "create" | "options" | "email" | "connect" | "import" | "file" | "key">("signin");
  const [savedChecked, setSavedChecked] = useState(false);
  const [savedError, setSavedError] = useState(false);
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [fileBackup, setFileBackup] = useState(false);
  const [backupReminder, setBackupReminder] = useState(false);
  const [backupPanel,setBackupPanel]=useState<"options"|"email"|"key"|null>(null);
  const [pinEditing,setPinEditing]=useState(false);
  const backupReminderRef = useDialogFocus(kind==="browser" && saved?.publicKey===wallet && backupReminder && !busy, () => setBackupReminder(false));
  const [restoreFile, setRestoreFile] = useState<File | null>(null);
  const [backupStatus, setBackupStatus] = useState<any>(null);
  const emailBackedUp=backupStatus?.hasBackup===true&&backupStatus?.version===2;
  function closeBackup(){if(busy||signinWorking)return;setBackupPanel(null);setRevealedSecret("");setRevealUnderstood(false);setSigninNote("");}
  const backupPanelRef=useDialogFocus(Boolean(kind==="browser"&&saved?.publicKey===wallet&&backupPanel&&!busy),closeBackup,signinWorking||busy);
  function openEmailBackup(){const known=linkedEmail&&signinState==="verified"&&linkedEmail===(saved?.email||linkedEmail);setSigninEmail(saved?.email||linkedEmail||"");if(!known)setSigninState("idle");setSigninCode("");setSigninNote("");setBackupPanel("email");}
  function openBackup(){if(kind!=="browser"||saved?.publicKey!==wallet||busy)return;setBackupReminder(false);if(emailBackedUp)setBackupPanel("options");else openEmailBackup();}
  useEffect(()=>{setBackupPanel(null);setPinEditing(false);setRevealedSecret("");},[wallet,kind]);

  const [swapFrom, setSwapFrom] = useState("USDC");
  const [swapAmount, setSwapAmount] = useState("");
  const [swapQuote, setSwapQuote] = useState<any>(null);
  const [uncertainSwap, setUncertainSwap] = useState("");

  const [slippage, setSlippage] = useState(1);
  const swapTo = swapFrom === "USDC" ? "XLM" : "USDC";
  useEffect(() => {
    setLinkedEmail(localStorage.getItem("sa-wallet-email") || "");
    setSigninEmail(localStorage.getItem("sa-wallet-email") || "");
  }, []);
  useEffect(() => {
    setBackupDone(Boolean(wallet && localStorage.getItem(`anyway-backup-done:${wallet}`)));
    setFileBackup(Boolean(wallet && localStorage.getItem(`anyway-file-backup:${wallet}`)));
    setBackupReminder(false);
  }, [wallet]);
  useEffect(()=>{
    if(!wallet || kind!=="browser" || saved?.publicKey!==wallet || tab!=="home" || busy || (backupStatus?.hasBackup && backupStatus?.version===2))return;
    const key=`anyway-backup-reminder:${wallet}`;
    const last=Number(localStorage.getItem(key)||0);
    if(!last){localStorage.setItem(key,String(Date.now()));return;}
    if(Date.now()-last<3*86400000)return;
    const timer=setTimeout(()=>{setBackupReminder(true);localStorage.setItem(key,String(Date.now()));},1200);
    return ()=>clearTimeout(timer);
  },[wallet,kind,saved?.publicKey,tab,busy,fileBackup,backupStatus]);
  useEffect(()=>{setBackupStatus(null);setSigninNote("");setLinkedEmail("");setSigninState("idle");setSigninCode("");},[wallet]);
  useEffect(() => {
    let active=true;
    if (wallet && kind==="browser" && (tab==="home" || tab==="settings" && settingsSection==="security")) fetch("/api/wallet-link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "backup-status", publicKey: wallet }) }).then((r) => r.ok?r.json():null).then(status=>{if(active&&status)setBackupStatus(status);}).catch(() => {});
    return ()=>{active=false;};
  }, [wallet,kind,tab,settingsSection]);
  useEffect(() => {
    const sync = () => { const requested = new URLSearchParams(window.location.search).get("tab") || window.location.pathname.split("/")[2] || "home"; const t = requested === "more" ? "settings" : requested; setTab(["home","send","receive","receive-address","receive-request","receive-setup","receive-incoming","swap","activity","settings","claim"].includes(t) ? t : "home"); };
    sync();
    try { const raw=sessionStorage.getItem("anyway-transfer-draft"); if(raw){const d=JSON.parse(raw);sessionStorage.removeItem("anyway-transfer-draft");if(validTransferAmount(d.amount))setAmount(d.amount);if(["USDC","XLM"].includes(d.asset))setAsset(d.asset);if(typeof d.contact==="string")setContact(d.contact.slice(0,254));} } catch {}
    window.addEventListener("popstate", sync); return () => window.removeEventListener("popstate", sync);
  }, []);
  useEffect(() => {
    const onReturn = () => {
      if (document.visibilityState !== "visible") return;
      if (sessionStorage.getItem("anyway-pending-approval")) {
        setStage("waiting");
        setStageMessage("Checking wallet approval…");
      }
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => { document.removeEventListener("visibilitychange", onReturn); window.removeEventListener("focus", onReturn); };
  }, [toast]);
  const go = (next: string) => {
    if (busy) return; setReview(null); setSelection(null); setStage("idle"); setStageMessage(""); setRevealedSecret(""); setRevealUnderstood(false); setPinCurrent(""); setPinNext(""); setPinAgain("");
    if (tab === next) return; setTab(next);
    if (next === "home" || next === "activity") refreshWaiting();
    window.history.pushState(null, "", next === "home" ? "/wallet" : `/wallet/${next}`);
    window.scrollTo({ top: 0 });
  };
  const activeTab = tab.startsWith("receive-") ? "receive" : tab;
  const goWalletTab = (next: string) => {
    if (busy) return;
    if (next === "activity" && tab !== "activity") setActivityFilter("all");
    go(next);
  };
  const rememberEntry = (choice: "create" | "connect" | "developer") => {
    localStorage.setItem("anyway-entry-choice", choice);
    if (choice === "developer") localStorage.setItem("anyway-developer", "yes");
  };
  const connectPrevious = (value: string, nextKind: Parameters<typeof connect>[1]) => {
    localStorage.removeItem("anyway-signed-out");
    rememberEntry("connect");
    connect(value, nextKind);
    recordActivity({ wallet: value, kind: "wallet", title: "Wallet connected", detail: "Connected to Anyway Wallet", network: live ? "mainnet" : "testnet" });
  };
  const disconnectWallet = () => {
    // Sign out ends the session only. An Anyway wallet stays encrypted on
    // this device and is offered again on the sign-in page; it is never
    // deleted by signing out.
    recordActivity({ wallet, kind: "wallet", title: kind === "browser" ? "Signed out" : "Wallet disconnected", detail: displayName, network: live ? "mainnet" : "testnet" });
    localStorage.setItem("anyway-signed-out", "1");
    disconnect();
    setAuthView("signin");
    go("home");
    toast(kind === "browser" ? "Signed out. Your wallet stays saved on this device." : "Wallet disconnected.", "info");
  };

  const openSavedWallet = () => {
    if (!saved?.publicKey) return;
    localStorage.removeItem("anyway-signed-out");
    rememberEntry("connect");
    connect(saved.publicKey, "browser");
    recordActivity({ wallet: saved.publicKey, kind: "wallet", title: "Signed in", detail: "Opened the Anyway wallet saved on this device", network: live ? "mainnet" : "testnet" });
  };

  // Resolve the saved session independently of Horizon and balance refresh.
  // A slow or inaccessible local wallet store must not look like a new account.
  useEffect(() => {
    if (!walletReady || sessionError) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    setSavedError(false);
    if (!wallet) setSavedChecked(false);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Wallet storage timed out.")), 8000);
    });
    Promise.race([savedBrowserWallet(true), timeout]).then(found => {
      if (!active) return;
      setSaved(found);
      if (!wallet && found?.publicKey && !localStorage.getItem("anyway-signed-out") && !localStorage.getItem("sa-wallet")) {
        connect(found.publicKey, "browser");
      }
      setSavedChecked(true);
    }).catch(() => { if (active) { setSavedError(true); setSavedChecked(true); } })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); };
  }, [walletReady, sessionError, wallet, restoreAttempt]);

  async function updateSavedWallet() {
    try { setSaved(await savedBrowserWallet(true)); } catch {}
  }

  const balanceVersion = useRef(0);
  async function refresh() {
    const version = ++balanceVersion.current;
    const current = () => version === balanceVersion.current;
    if (!wallet) { setBalances(null); setBalanceError(false); setQr(""); return; }
    if (!needsBalance) return;
    setBalanceError(false);
    try {
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const [account, issuer]: [any, string] = await Promise.all([horizon.loadAccount(wallet), live ? Promise.resolve(CIRCLE_USDC_ISSUER) : fetch("/api/sends?issuerOnly=1").then(r => { if(!r.ok) throw Error("Issuer unavailable");return r.json(); }).then(d=>d.issuer)]);
      const usdc = account.balances.find((b: any) => b.asset_code === "USDC" && b.asset_issuer === issuer);
      const xlm = account.balances.find((b: any) => b.asset_type === "native");
      // XLM locked as reserve cannot move, so Max uses what is spendable.
      const xlmSpendable = Math.max(0, xlmFunding(account).available - Number(StellarSdk.BASE_FEE)/1e7);
      const otherUsdc = account.balances.some((b: any) => b.asset_code === "USDC" && b.asset_issuer !== issuer && Number(b.balance) > 0);
      if (!current()) return;
      setBalances({ exists: true, usdc: usdc?.balance || "0", usdcSpendable: Math.max(0,Number(usdc?.balance||0)-Number(usdc?.selling_liabilities||0)), xlm: xlm?.balance || "0", trustline: Boolean(usdc), xlmSpendable, otherUsdc });

    } catch (error: any) {
      if (!current()) return;
      if (error?.response?.status === 404) setBalances({ exists: false, usdc: "0", xlm: "0", trustline: false, xlmSpendable: 0 });
      else { setBalances(null); setBalanceError(true); }
    }
  }
  useEffect(() => { setBalances(null); setReview(null); setSwapQuote(null); setBalanceError(false); if(modeReady)refresh(); return () => { balanceVersion.current++; }; }, [wallet, live, needsBalance, modeReady]);

  useEffect(()=>{if(!wallet||!needsBalance)return;const update=()=>{if(document.visibilityState==="visible"&&!busy)void refresh();};const timer=setInterval(update,30000);window.addEventListener("focus",update);document.addEventListener("visibilitychange",update);return()=>{clearInterval(timer);window.removeEventListener("focus",update);document.removeEventListener("visibilitychange",update);};},[wallet,live,needsBalance,busy]);
  useEffect(() => { setQr(""); let active=true; if (wallet && tab === "receive-address") QRCode.toDataURL(wallet,{width:220,margin:1}).then(code=>{if(active)setQr(code);}).catch(()=>{}); return ()=>{active=false;}; },[wallet,tab]);
  useEffect(() => { const hide=()=>{if(document.visibilityState!=="visible"){setRevealedSecret("");setRevealUnderstood(false);setPinCurrent("");setPinNext("");setPinAgain("");}};document.addEventListener("visibilitychange",hide);return()=>document.removeEventListener("visibilitychange",hide); },[]);
  useEffect(() => { setRevealedSecret("");setRevealUnderstood(false);setPinCurrent("");setPinNext("");setPinAgain(""); },[wallet,settingsSection]);
  useEffect(() => { setShowBalance(localStorage.getItem("anyway-hide-balance") !== "yes"); },[]);

  async function createWallet() {
    setBusy(true); setMessage("");
    try {
      const made = await createBrowserWallet("");
      localStorage.removeItem("anyway-signed-out");
      rememberEntry("create");
      connect(made.publicKey, "browser");
      recordActivity({ wallet: made.publicKey, kind: "wallet", title: "Wallet created", detail: "Anyway wallet created on this device", network: live ? "mainnet" : "testnet" });
      try {
        if (!made.passkey) {
          const pin = await askWalletPin({ title: "Set your PIN", detail: "This PIN approves payments on this device. Your recovery code is separate.", mode: "set" });
          await setBrowserWalletPin(pin);
        }
        await updateSavedWallet();

      } catch {}
      localStorage.setItem(`anyway-backup-reminder:${made.publicKey}`,String(Date.now()));
      setMessage("Wallet created on this device. Set up your backup from Home.");
    } catch (e: any) { setMessage(e?.message || "Could not create wallet."); }
    setBusy(false);
  }

  async function importWallet() {
    setBusy(true); setMessage("");
    try {
      let secret=importSecret;
      if(restoreFile){
        if(restoreFile.size>16384)throw Error("Invalid backup file.");
        const file=JSON.parse(await restoreFile.text());
        if(file.format!=="anyway-encrypted-wallet-v2" || !StellarSdk.StrKey.isValidEd25519PublicKey(file.publicKey) || !isStrongBackup(file.backup))throw Error("Invalid encrypted backup.");
        secret=await decryptBackup(file.backup,await askRecoveryCode("restore","file"));
        if(StellarSdk.Keypair.fromSecret(secret).publicKey()!==file.publicKey)throw Error("The backup does not match this wallet.");
      }
      const made = await importBrowserWallet(secret, "", replaceWallet);
      if(restoreFile)localStorage.setItem(`anyway-file-backup:${made.publicKey}`,"yes");
      setRestoreFile(null);
      localStorage.removeItem("anyway-signed-out");
      rememberEntry("connect");
      connect(made.publicKey, "browser");
      recordActivity({ wallet: made.publicKey, kind: "wallet", title: "Wallet imported", detail: "Backup key imported on this device", network: live ? "mainnet" : "testnet" });
      setImportSecret("");
      setMessage("Wallet imported and saved encrypted on this device.");
    } catch { setMessage("Could not restore the wallet. Check your backup file and recovery code, or your private key."); }
    setBusy(false);
  }

  async function setupWallet() {
    if (!wallet || !modeReady || currentMode() !== mode) return;
    setBusy(true); setMessage(""); setStage("checking"); setStageMessage("Checking USDC setup.");
    try {
      const issuer = live ? CIRCLE_USDC_ISSUER : (await (await fetch("/api/sends")).json()).issuer;
      const res = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ destination: wallet, issuer, asset: "USDC", network: live ? "mainnet" : "testnet" }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (!data.ready) {
        const signed = await signWithWallet(kind, data.xdr, live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET, wallet, mode, (next) => {
          setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next);
          setStageMessage(next === "returned" ? "Checking wallet approval…" : next === "waiting" ? `Approve in ${displayName}, then come back here.` : next === "approved" ? "Approved. Finishing setup." : "Opening your wallet.");
         
        });
        const sub = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit", xdr: signed, setupGrant:data.setupGrant, network: live ? "mainnet" : "testnet" }) });
        const submitted = await sub.json();
        if (!sub.ok) throw new Error(submitted.error);
        recordActivity({ wallet, kind: "ready", title: "Made ready to receive dollars", detail: "USDC trustline added", network: live ? "mainnet" : "testnet", txHash: submitted.hash });
      }
      setStage("done"); setStageMessage("This wallet can receive dollars now.");
      setStageMessage(data.selfPay ? "USDC is ready to receive. A little XLM stays locked as reserve." : "USDC is ready to receive. Setup was covered for you.");
      await refresh();
    } catch (e: any) { setStage("failed"); setStageMessage(e?.message || "Setup failed."); }
    setBusy(false);
  }

  async function getTestUsdc() {
    if (!wallet || live) return;
    setBusy(true); setStage("checking"); setStageMessage("Adding test USDC to this wallet.");
    try {
      const horizon = new StellarSdk.Horizon.Server("https://horizon-testnet.stellar.org");
      try { await horizon.loadAccount(wallet); } catch {
        await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(wallet)}`);
      }
      if (!balances?.trustline) await setupWallet();
      const res = await fetch("/api/test-funds", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ destination: wallet }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not add test USDC.");
      setStage("done"); setStageMessage(data.message || "Test USDC added. You can send now.");
      await refresh();
    } catch (e: any) { setStage("failed"); setStageMessage(e?.message || "Could not add test USDC."); }
    setBusy(false);
  }

  const transferInput = {wallet, mode, asset, amount, contact, confirmation: confirmContact, memoType, memo, expiry};
  const draftKey = transferKey(transferInput);
  useEffect(() => { setReview(null); }, [draftKey]);

  async function reviewMoney() {
    if (busy || !wallet || !modeReady || currentMode() !== mode) return;
    setBusy(true); setStage("checking"); setStageMessage("Checking recipient, balance and fees.");
    try {
      await requireEmailBackup(wallet,kind);
      await assertRecordingReady();
      const prepared = await prepareTransfer(transferInput);
      setReview(prepared); setStage("idle"); setStageMessage("");
    } catch (e: any) { setStage("failed"); setStageMessage(e?.message || "Could not prepare transfer."); }
    finally { setBusy(false); }
  }

  async function retryRecord(){
    if(!pendingRecord||pendingRecord.record.sender!==wallet||busy)return;
    setBusy(true);setStage("checking");setStageMessage("Checking the same transaction. No new payment will be sent.");
    try{
      const recorded=await recoverTransfer(pendingRecord);
      if(!recorded){setStage("pending");setStageMessage("Still checking the transfer. You can leave this page and return later.");return;}
      setPendingRecord(null);
      if(recorded.notSubmitted){setStage("failed");setSentKey("");setStageMessage("No submitted transfer was found. Review a new transfer when ready.");return;}
      const completion = sendCompletion(recorded, wallet, live ? "mainnet" : "testnet") as CompletionData | null;
      if (!completion) { setStage("pending"); setStageMessage("Check Activity for this transfer before sending again."); return; }
      refreshSends();refreshActivity();refreshWaiting();
      openCompletion(completion);
    }finally{setBusy(false);}
  }
  useEffect(()=>{if(tab!=="send"||!pendingRecord||busy)return;const timer=setTimeout(()=>{void retryRecord();},15000);return()=>clearTimeout(timer);},[tab,pendingRecord,busy,stage]);

  async function sendMoney() {
    if (!review || busy || pendingRecord || !modeReady || currentMode() !== mode || review.key !== draftKey) return;
    if (Date.now() - review.preparedAt > 120000) { setReview(null); setStage("failed"); setStageMessage("Review expired. Review the transfer again."); return; }
    const { passphrase, horizon, issuer, destination, id, escrowTicket, ready, sponsorCover, expiresAt, tx, amount: sendAmount } = review;
    let submitted = false;
    setBusy(true); setStage("opening"); setStageMessage("Approve the reviewed transfer.");
    try {
      await requireEmailBackup(wallet,kind);
      const signed = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Checking wallet approval…" : next === "waiting" ? `Approve ${sendAmount} ${asset} in ${displayName}, then return here.` : next === "approved" ? "Sending transfer…" : ""); });
      setStage("sending"); setStageMessage("Sending transfer…");
      const send = {
        id, amount: sendAmount, asset, issuer: asset === "XLM" ? "native" : issuer,
        destination, contact:review.contact, memoType:review.memoType, memo:review.memo, note: "", route: ready ? "direct" : "claimable", status: ready ? "landed" : "waiting",
        createdAt: new Date().toISOString(), expiresAt: expiresAt.toISOString(), createTx: "",
        network: live ? "mainnet" : "testnet", sender: wallet,
        activationDeposit:review.activationDeposit,claimFeeAllowance:review.claimFeeAllowance,
      };
      const claimToken = escrowTicket ? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") : "";
      const payload={record:send,escrowTicket,claimToken};
      const journal=await journalTransfer(signed,payload);
      setPendingRecord(journal);
      let result: any;
      submitted = true;
      if (sponsorCover) {
        const covered = await fetch("/api/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "submit-sponsored", id:journal.id, capability:journal.capability, xdr: signed, network: live ? "mainnet" : "testnet" }) });
        const coveredData = await covered.json();
        if (!covered.ok) throw new Error(coveredData.error || "Send failed. Nothing was sent.");
        result = coveredData;
      } else {
        result = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signed, passphrase));
      }
      const recorded=await recoverTransfer(journal,5);
      if(recorded?.send||recorded?.notSubmitted)setPendingRecord(null);
      setSentKey(draftKey); setReview(null);
      const completion = sendCompletion(recorded, wallet, live ? "mainnet" : "testnet") as CompletionData | null;
      if (completion) {
        if(review.memoType==="none")rememberRecipient(wallet,live?"mainnet":"testnet",review.contact.trim());
        refreshSends(); refreshActivity(); refreshWaiting();
        openCompletion(completion);
      } else {
        setStage("pending");
        setStageMessage("Transfer submitted. Check Activity before sending again. We could not confirm the transfer record yet.");
        await refresh(); refreshSends(); refreshActivity(); refreshWaiting();
      }
    } catch (e: any) {
      setReview(null); const savedRecovery=loadPendingTransfer(wallet,live?"mainnet":"testnet");if(savedRecovery)setPendingRecord(savedRecovery);setStage(submitted||savedRecovery?"pending":"failed");
      if (submitted || savedRecovery) {
        setSentKey(draftKey);
        setStageMessage("Submission status is uncertain. Check Activity and your wallet before sending again.");
      } else setStageMessage(plainSendError(e, asset));
    } finally { setBusy(false); }
  }

  async function swapAssets() {
    const issuer = live ? CIRCLE_USDC_ISSUER : (await (await fetch("/api/sends")).json()).issuer;
    const make = (code: string) => code === "XLM" ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", issuer);
    return { issuer, from: make(swapFrom), to: make(swapTo) };
  }

  async function getSwapQuote() {
    if (!wallet || !modeReady || currentMode() !== mode) return null;
    if (uncertainSwap === JSON.stringify([wallet, mode, swapFrom, swapAmount])) { setMessage("Check Activity before repeating this swap."); return null; }
    if (!validTransferAmount(swapAmount)) { setMessage("Enter an amount bigger than zero."); return null; }
    setBusy(true); setMessage(""); setStage("checking"); setStageMessage("Checking the Stellar exchange price.");
    try {
      const { issuer, from, to } = await swapAssets();
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      let records: any[] = [];
      for (let attempt = 0; attempt < 4; attempt++) {
        const result: any = await horizon.strictSendPaths(from, swapAmount, [to]).call();
        records = result.records || [];
        if (records.length) break;
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      if (!records.length) throw new Error(live ? "No price for this swap right now. Try a smaller amount." : "No test price yet. The testnet market is still loading. Wait a few seconds and tap Get quote again.");
      const best = records.reduce((a: any, b: any) => Number(b.destination_amount) > Number(a.destination_amount) ? b : a);
      const quote = { mode, from: swapFrom, to: swapTo, amount: swapAmount, receive: best.destination_amount, path: best.path || [], issuer, at: Date.now() };
      setSwapQuote(quote);
      setStage("idle"); setStageMessage("");
      return quote;
    } catch (e: any) { setSwapQuote(null); setStage("failed"); setStageMessage(e?.message || "Could not get a quote."); return null; }
    finally { setBusy(false); }
  }

  async function doSwap() {
    if (!wallet || !modeReady || currentMode() !== mode) return;
    const quote = swapQuote && swapQuote.mode === mode && swapQuote.from === swapFrom && swapQuote.amount === swapAmount && Date.now() - swapQuote.at < 120000 ? swapQuote : null;
    if (!quote) { setSwapQuote(null); setStage("failed"); setStageMessage("Quote expired. Get a fresh quote."); return; }
    setBusy(true); setMessage(""); setStage("checking"); setStageMessage("Preparing your swap.");
    let submitted = false;
    try {
      await requireEmailBackup(wallet,kind);
      const passphrase = live ? StellarSdk.Networks.PUBLIC : StellarSdk.Networks.TESTNET;
      const horizon = new StellarSdk.Horizon.Server(live ? "https://horizon.stellar.org" : "https://horizon-testnet.stellar.org");
      const make = (code: string) => code === "XLM" ? StellarSdk.Asset.native() : new StellarSdk.Asset("USDC", quote.issuer);
      const path = quote.path.map((item: any) => item.asset_type === "native" ? StellarSdk.Asset.native() : new StellarSdk.Asset(item.asset_code, item.asset_issuer));
      const least = (Number(quote.receive) * (1 - slippage / 100)).toFixed(7);
      const source = await horizon.loadAccount(wallet);
      const latest = await horizon.ledgers().order("desc").limit(1).call();
      const funding=xlmFunding(source,{baseReserveStroops:Number(latest.records[0]?.base_reserve_in_stroops),feeStroops:Number(StellarSdk.BASE_FEE),xlmAmount:quote.from==="XLM"?quote.amount:0});
      if(!funding.ready)throw new Error(fundingMessage(funding));
      const tx = new StellarSdk.TransactionBuilder(source, { fee: StellarSdk.BASE_FEE, networkPassphrase: passphrase })
        .addOperation(StellarSdk.Operation.pathPaymentStrictSend({
          sendAsset: make(quote.from), sendAmount: quote.amount, destination: wallet,
          destAsset: make(quote.to), destMin: least, path,
        }))
        .setTimeout(180).build();
      const signed = await signWithWallet(kind, tx.toXDR(), passphrase, wallet, mode, (next) => { setStage(next === "approved" ? "sending" : next === "returned" ? "waiting" : next); setStageMessage(next === "returned" ? "Checking wallet approval…" : next === "waiting" ? `Approve the swap in ${displayName}, then return here.` : next === "approved" ? "Swapping assets…" : ""); });
      setStage("sending"); setStageMessage("Swapping assets…");
      submitted = true;
      const swapResult: any = await horizon.submitTransaction(StellarSdk.TransactionBuilder.fromXDR(signed, passphrase));
      let actual: string | undefined;
      try {
        const operations: any = await horizon.operations().forTransaction(swapResult.hash).call();
        actual = operations.records?.find((op: any) => op.type === "path_payment_strict_send")?.amount;
      } catch {}
      if (actual) recordActivity({ wallet, kind: "swap", title: "Swapped", detail: `${quote.amount} ${quote.from} to ${actual} ${quote.to}`, amount: actual, asset: quote.to, network: live ? "mainnet" : "testnet", txHash: swapResult.hash });
      setSwapQuote(null);
      openCompletion({ id: `tx-${swapResult.hash}`, wallet, network: live ? "mainnet" : "testnet",
        kind: "swap", status: "done", amount: actual || "", asset: quote.to });
      refreshActivity();
    } catch (e: any) {
      setStage("failed"); setSwapQuote(null);
      if (submitted && !e?.response?.data?.extras?.result_codes) {
        setUncertainSwap(JSON.stringify([wallet, mode, swapFrom, swapAmount]));
        setStageMessage("Submission status is uncertain. Check Activity before swapping again.");
      } else { setStageMessage(e?.message || "Swap failed."); }
    }
    setBusy(false);
  }



  async function revealPrivateKey() {
    if (!revealUnderstood) { setMessage("Tick the warning first so you know what revealing this key means."); return; }
    setBusy(true); setMessage("");
    try {
      const secret = await exportBrowserWalletSecret();
      setRevealedSecret(secret);
      recordActivity({ wallet, kind: "security", title: "Private key revealed", detail: "Revealed in wallet settings on this device", network: live ? "mainnet" : "testnet" });
      toast("Private key revealed. Hide it when you are done.", "info");
      window.setTimeout(() => setRevealedSecret(""), 60000);
    } catch (e: any) { setMessage(e?.message || "Could not reveal the private key."); }
    setBusy(false);
  }

  async function savePin() {
    if (pinNext !== pinAgain) { setMessage("PINs do not match."); return; }
    setBusy(true); setMessage("");
    try {
      await setBrowserWalletPin(pinNext, pinCurrent);
      await updateSavedWallet();
      setPinCurrent(""); setPinNext(""); setPinAgain("");setPinEditing(false);
      await refresh();
      toast(saved?.pinSet ? "PIN changed." : "PIN set. It will approve sends, swaps and private-key reveal.", "ok");
    } catch (e: any) { setMessage(e?.message || "Could not save PIN."); }
    setBusy(false);
  }

  function changeSigninEmail(value: string) {
    if (signinWorking) return;
    if (value.trim().toLowerCase() !== signinEmail.trim().toLowerCase()) {
      setSigninState("idle"); setSigninCode(""); setSigninNote("");
    }
    setSigninEmail(value);
  }
  async function sendSigninCode() {
    const email = signinEmail.trim().toLowerCase();
    if (!email.includes("@")) { setSigninNote("Enter a valid email address."); return; }
    if (signinWorking || !signinCooldown.begin()) return;
    const hadCode = signinHasCode;
    setSigninState(hadCode ? "resending" : "sending"); setSigninNote("");
    let delay = CODE_RESEND_SECONDS;
    try {
      const res = await fetch("/api/wallet-link", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "code-send", email, publicKey: kind === "browser" && saved?.publicKey === wallet ? wallet : "" }),
      });
      const data = await res.json().catch(() => ({}));
      delay = codeRetryDelay(res.headers.get("Retry-After"));
      if (!res.ok) { setSigninState(hadCode ? "sent" : "idle"); setSigninNote(data.error || "Code could not send."); return; }
      setSigninCode(""); setSigninState("sent");
      setSigninNote(data.note || `Code sent to ${email}. It expires in 10 minutes.`);
    } catch {
      setSigninState(hadCode ? "sent" : "idle");
      setSigninNote("Could not reach the verification service. Try again.");
    } finally { signinCooldown.finish(delay); }
  }

  async function verifySigninCode() {
    if (signinState !== "sent" || signinCode.trim().length !== 6) return;
    const email = signinEmail.trim().toLowerCase();
    setSigninState("verifying");
    let profile:any;try{profile=JSON.parse(localStorage.getItem("anyway-pending-profile")||"null");}catch{}
    let res: Response;
    try {
      res = await fetch("/api/wallet-link", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "code-verify", email, code: signinCode, profile }),
      });
    } catch { setSigninState("sent"); setSigninNote("Could not verify the code. Try again."); return; }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setSigninState("sent"); setSigninNote(data.error || "Code not right."); return; }
    setSigninState("verified"); setSigninCode("");
    if(backupPanel==="email"&&(!data.linked||data.publicKey!==wallet)){setSigninState("idle");setSigninNote("This email is not linked to this wallet. Use a different email.");return;}
    if(data.profileSaved&&profile?.email===email&&profile?.publicKey===data.publicKey)localStorage.removeItem("anyway-pending-profile");
    if (data.backup && saved?.publicKey !== data.backup.publicKey) {
      try {
        const strong = String(data.backup.ciphertext).startsWith("v2:");
        const credential = strong ? await askRecoveryCode("restore") : await askWalletPin({ title: "Enter your old backup PIN", detail: "This is a legacy backup. Restore it, then upgrade your backup in Settings.", mode: "enter" });
        const secret = await decryptBackup(data.backup, credential);
        if (StellarSdk.Keypair.fromSecret(secret).publicKey() !== data.backup.publicKey) throw new Error("Backup wallet address does not match.");
        const devicePin = strong ? await askWalletPin({title:"Set your device PIN", detail:"This PIN is separate from your recovery code.",mode:"set"}) : credential;
        const made = await importBrowserWallet(secret, email, Boolean(saved && window.confirm("This restores a different wallet and replaces the wallet saved here. Continue only if you have backed up the existing wallet.")));
        if (!made.passkey) await setBrowserWalletPin(devicePin);
        await setBrowserWalletEmail(email);
        setLinkedEmail(email);
        localStorage.removeItem("anyway-signed-out");
        connect(made.publicKey, "browser");
        recordActivity({ wallet: made.publicKey, kind: "wallet", title: "Wallet restored", detail: "Restored with email verification and recovery credential", network: live ? "mainnet" : "testnet" });
        setSigninNote(`Wallet restored for ${email}. Your money is here.`);
        return;
      } catch (e: any) {
        setSigninNote(e?.message || "Backup did not open. Check your recovery credential and ask for a new email code.");
        return;
      }
    }
    if (data.linked && data.publicKey) {
      if (saved?.publicKey === data.publicKey || wallet === data.publicKey) {setLinkedEmail(email);await setBrowserWalletEmail(email);await updateSavedWallet();}
      if (saved?.publicKey === data.publicKey) {
        localStorage.removeItem("anyway-signed-out");
        connect(data.publicKey, "browser");
        setSigninNote(backupPanel==="email"?"":`Signed in as ${email}. This device wallet is linked to your email.`);
      } else if (wallet === data.publicKey) {
        setSigninNote(backupPanel==="email"?"":`Email linked to this wallet: ${email}.`);
      } else {
        setSigninNote(`This email is linked to wallet ${short(data.publicKey)}. No encrypted backup was found for it, so import your backup key or connect that wallet to use the money.`);
      }
    } else {
      setSigninNote("No wallet is linked to this email yet. Create a wallet here, then link this email in Settings.");
    }
  }

  async function saveOfflineBackup() {
    if(busy || kind!=="browser" || saved?.publicKey!==wallet)return;
    setBusy(true);
    try {
      const secret=await exportBrowserWalletSecret();
      const code=await askRecoveryCode("create","file");
      const backup=await encryptBackup(secret,code);
      await downloadTextFile("anyway-encrypted-wallet.json",JSON.stringify({format:"anyway-encrypted-wallet-v2",publicKey:wallet,backup}));
      localStorage.setItem(`anyway-file-backup:${wallet}`,"yes");
      setFileBackup(true);setBackupReminder(false);setBackupPanel(null);
      toast("Keep the encrypted file and recovery code in separate safe places.","ok");
    }catch{toast("Backup not saved. You can try again.","info");}
    finally{setBusy(false);}
  }

  async function saveEncryptedBackupNow() {
    if(busy||kind!=="browser"||saved?.publicKey!==wallet||signinState!=="verified"||!linkedEmail)return;
    const email = (linkedEmail || saved?.email || signinEmail).trim().toLowerCase();
    if (!email.includes("@") || !wallet) { setSigninNote("Link your email first, then save the encrypted backup."); return; }
    setBusy(true);
    try {
      if (backupStatus?.hasBackup && !window.confirm("Saving a new backup replaces the previous recovery credential. Keep your new recovery code safe. Continue?")) return;
      const secret = await exportBrowserWalletSecret();
      const code = await askRecoveryCode("create");
      const backup = await encryptBackup(secret, code);
      const issuedAt = Date.now();
      const proof = await signBrowserWalletMessage(JSON.stringify(["anyway-backup-v2",email,wallet,issuedAt,backup.ciphertext,backup.salt,backup.iv,backup.iterations]), "Approve saving your encrypted backup. The server stores ciphertext only and cannot open it.");
      const res = await fetch("/api/wallet-link", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "backup-save", email, publicKey: wallet, backup, issuedAt, signature: proof.signature }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Backup could not save.");
      localStorage.removeItem("anyway-pending-backup");
      localStorage.setItem(`anyway-backup-done:${wallet}`, "yes");
      setBackupDone(true);
      setBackupStatus({ hasBackup: true, version: 2, email, updatedAt: new Date().toISOString() });
      setBackupReminder(false);setBackupPanel(null);setSigninNote("");
      toast("Encrypted backup saved. Your email and recovery code restore this wallet.", "ok");
    } catch (e: any) { setSigninNote(e?.message || "Backup could not save."); } finally { setBusy(false); }
  }

  const history = sends.filter((send: any) => wallet && (send.sender === wallet || send.destination === wallet));
  const tabs = [
    { id: "home", name: "Home", icon: House },
    { id: "activity", name: "Activity", icon: ClockCounterClockwise },
    { id: "send", name: "Send", icon: PaperPlaneTilt },
    { id: "swap", name: "Swap", icon: ArrowsLeftRight },
    { id: "receive", name: "Receive", icon: QrCode },
    { id: "claim", name: "Claim", icon: LinkSimple },
    { id: "settings", name: "Settings", icon: Gear },
  ];
  const openClaim = () => {
    const value = claimLink.trim();
    if (!value) return;
    try {
      const url = new URL(value, window.location.origin);
      if (![window.location.origin, "https://anyway.treshtech.dev", "https://sendanyway.treshtech.dev"].includes(url.origin) || !/^\/claim\/[A-Za-z0-9_-]{6,40}$/.test(url.pathname) || !url.hash) throw new Error("Invalid claim link");
      window.location.href = url.pathname + url.hash;
    }
    catch { setMessage("That claim link does not look right. Paste the full link from your email."); }
  };

  function changeAuthView(next:typeof authView){
    if(busy||signinWorking)return;
    setAuthView(next);setSigninState("idle");setSigninCode("");setSigninNote("");setImportSecret("");setRestoreFile(null);setReplaceWallet(false);
  }
  const emailSigninCard = <div className="auth-card auth-step">
    {signinHasCode ? <>
      <p className="muted small">Code sent to {signinEmail}</p>
      <label htmlFor="signin-code">Verification code</label>
      <input id="signin-code" aria-label="Email verification code" className="input" disabled={signinWorking} value={signinCode} onChange={e=>setSigninCode(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="6-digit code" inputMode="numeric" autoComplete="one-time-code"/>
      <button type="button" className="btn wallet-big-btn" onClick={verifySigninCode} disabled={signinWorking||signinCode.trim().length<6}>{signinState==="verifying"?"Checking…":"Sign in"}</button>
      <EmailCodeResend seconds={signinCooldown.seconds} disabled={signinState==="verifying"} sending={signinState==="resending"} onClick={sendSigninCode}/>
      <button type="button" className="btn-link" disabled={signinWorking} onClick={()=>{setSigninState("idle");setSigninCode("");setSigninNote("");}}>Change email</button>
    </>:<>
      <label htmlFor="signin-email">Email address</label>
      <input id="signin-email" className="input" type="email" value={signinEmail} onChange={e=>changeSigninEmail(e.target.value)} disabled={signinWorking} placeholder="you@example.com" autoComplete="email"/>
      <button type="button" className="btn wallet-big-btn" onClick={sendSigninCode} disabled={signinWorking||signinCooldown.seconds>0||!signinEmail.includes("@")}>{signinState==="sending"?"Sending code…":signinCooldown.seconds>0?`Try again in ${signinCooldown.seconds}s`:"Email me a code"}</button>
    </>}
    {signinNote&&!/^Code sent to /.test(signinNote)&&<p className="muted small" role="status">{signinNote}</p>}
    <HelpTip label="About email sign-in">You'll need your recovery code or older backup PIN to restore your wallet on a new device.</HelpTip>
  </div>;

  if (openingCompletion) return <main className="transaction-complete-shell"><PageStatus title="Opening confirmation" /></main>;

  return (
    <div className={wallet ? "wallet-app" : "wallet-app wallet-auth-only"}>
      {wallet && <aside className="wallet-side">
        <Link href="/" className="wallet-brand"><LogoMark /><span>Anyway Wallet</span></Link>
        <nav aria-label="Wallet">
          {tabs.map((item) => { const Icon = item.icon; return <button key={item.id} type="button" aria-current={activeTab === item.id ? "page" : undefined} className={activeTab === item.id ? "on" : ""} onClick={() => goWalletTab(item.id)} aria-description={item.id === "activity" && hasWaitingTransfers ? "Unclaimed transfers" : item.id==="receive"&&incomingClaims.length?"Payments waiting to be claimed":undefined}><span className="wallet-nav-icon"><Icon size={21} weight="duotone" />{((item.id === "activity" && hasWaitingTransfers)||(item.id==="receive"&&incomingClaims.length>0)) && <i className="wallet-nav-pending-dot" aria-hidden="true"/>}</span><span>{item.name}</span></button>; })}
        </nav>
        <div className="wallet-side-foot">
          <Link href="/developers" onClick={() => rememberEntry("developer")}><Code size={19} weight="duotone" /><span>Developers</span></Link>
        </div>
      </aside>}

      <main className="wallet-main">
        <div className="wallet-mini-top">
          <Link href="/" className="wallet-header-brand" aria-label="Anyway home"><LogoMark /><span>Anyway</span></Link>

        </div>

        {!walletReady || (!wallet && !savedChecked && !sessionError) ? (
          <PageStatus title="Opening your wallet" detail="Checking your saved session." />
        ) : !wallet && (sessionError || savedError) ? (
          <PageStatus title="Could not open your wallet" detail="Your saved wallet could not be read. Try again before creating another wallet." onRetry={() => sessionError ? window.location.reload() : setRestoreAttempt(n => n + 1)} />
        ) : !wallet ? (
          <section className="wallet-onboard auth-page">
            {!["signin","create"].includes(authView)&&<button type="button" className="btn-link auth-back" disabled={busy||signinWorking} onClick={()=>changeAuthView(authView==="file"||authView==="key"?"import":authView==="import"||authView==="connect"?"options":"signin")}>{authView==="file"||authView==="key"?"Back to recovery options":authView==="import"||authView==="connect"?"Back to sign-in options":"Back to sign in"}</button>}
            <h1>{authView==="create"?"Create your wallet":authView==="connect"?"Connect your wallet":authView==="options"?"Sign-in options":authView==="import"?"Restore your wallet":authView==="file"?"Restore from file":authView==="key"?"Restore with private key":authView==="email"&&signinHasCode?"Enter verification code":authView==="email"?"Sign in with email":"Sign in"}</h1>
            {(authView==="signin"||authView==="create")&&<div className="seg auth-tabs" role="tablist" aria-label="Sign in or create wallet">
              <button type="button" role="tab" aria-selected={authView==="signin"} className={authView==="signin"?"on":""} onClick={()=>changeAuthView("signin")} disabled={busy}>Sign in</button>
              <button type="button" role="tab" aria-selected={authView==="create"} className={authView==="create"?"on":""} onClick={()=>changeAuthView("create")} disabled={busy}>Create wallet</button>
            </div>}
            {authView==="signin"&&<>
              {savedChecked&&saved?.publicKey?<div className="auth-card"><b>{saved.email||"Anyway wallet"}</b><span className="mono">{short(saved.publicKey)}</span><button type="button" className="btn wallet-big-btn" onClick={openSavedWallet}>Open my wallet</button><button type="button" className="btn-ghost wallet-big-btn" onClick={()=>changeAuthView("email")}>Sign in with email</button></div>:<button type="button" className="btn wallet-big-btn" onClick={()=>changeAuthView("email")}>Sign in with email</button>}
              <button type="button" className="btn-link auth-other" onClick={()=>changeAuthView("options")}>Other ways to sign in</button>
            </>}
            {authView==="email"&&emailSigninCard}
            {authView==="options"&&<div className="auth-alt auth-options">
              <button type="button" onClick={()=>changeAuthView("connect")}>Connect a wallet <CaretRight size={18}/></button>
              <button type="button" onClick={()=>changeAuthView("import")}>Use backup key <CaretRight size={18}/></button>
              {process.env.NEXT_PUBLIC_VERCEL_ENV!=="production"&&<Link href="/wallet/smart">Open passkey wallet</Link>}
            </div>}
            {authView==="create"&&<form className="create-wallet-form" onSubmit={e=>{e.preventDefault();void createWallet();}}><p className="muted small">Use your device security or PIN.</p><button type="submit" className="btn wallet-big-btn" disabled={busy}>{busy?"Creating…":"Create my wallet"}</button>{process.env.NEXT_PUBLIC_VERCEL_ENV!=="production"&&<Link href="/wallet/smart" className="btn-link">Create a passkey wallet</Link>}</form>}
            {authView==="connect"&&<WalletPicker onConnect={connectPrevious} compact/>}
            {authView==="import"&&<div className="auth-alt auth-options"><button type="button" onClick={()=>changeAuthView("file")}>Encrypted backup file <CaretRight size={18}/></button><button type="button" onClick={()=>changeAuthView("key")}>Private key <CaretRight size={18}/></button></div>}
            {(authView==="file"||authView==="key")&&<div className="form auth-step">
                {authView==="file"?<><label htmlFor="restore-file">Encrypted backup file</label><input id="restore-file" className="input" type="file" accept=".json,application/json" onChange={e=>setRestoreFile(e.target.files?.[0]||null)} disabled={busy}/></>:<><label htmlFor="restore-key">Private key</label><input id="restore-key" className="input" type="password" spellCheck={false} value={importSecret} onChange={e=>setImportSecret(e.target.value)} placeholder="Backup key, starts with S" autoComplete="off" disabled={busy}/></>}
                {saved&&<label className="reveal-check"><input type="checkbox" checked={replaceWallet} onChange={e=>setReplaceWallet(e.target.checked)}/> I have backed up the existing wallet and agree to replace it.</label>}
                <button className="btn wallet-big-btn" onClick={importWallet} disabled={busy||(!importSecret&&!restoreFile)||Boolean(saved&&!replaceWallet)}>{busy?"Restoring…":"Import wallet"}</button>
              </div>}

          </section>
        ) : tab === "home" ? (
          <div className="wallet-home">
            <section className="wallet-balance-card">
              <div className="balance-heading"><span>Total balance</span><button type="button" className="icon-action" aria-label={showBalance?"Hide balance":"Show balance"} onClick={()=>{setShowBalance(v=>!v);localStorage.setItem("anyway-hide-balance",showBalance?"yes":"no");}}>{showBalance?<Eye size={20}/>:<EyeSlash size={20}/>}</button></div>
              {!live && <span className="testnet-tag">Test mode</span>}
              <h1 className="num balance-number">{!showBalance?"••••••":balanceError?"Unavailable":!balances||!currencyReady||(valuation.total===null&&rateLoading)?<span className="skeleton balance-skeleton" aria-label="Loading balance"/>:valuation.total===null?"Unavailable":formatFiat(valuation.total,currency)} {currencyReady&&<small>{currency}</small>}</h1>
              {showBalance && balances && currencyReady && <p className="balance-estimate">{valuation.total!==null?"Estimated value":rateLoading?"Checking exchange rates…":"Exchange rates unavailable. Asset balances are shown below."}</p>}
              {balanceError && <button className="btn-link" onClick={refresh}>Retry balance</button>}
              <div className="wallet-actions">
                <button type="button" onClick={() => go("send")}><span><ArrowUpRight size={23} weight="bold" /></span>Send</button>
                <button type="button" onClick={() => go("receive")}><span><ArrowDownLeft size={23} weight="bold" /></span>Receive</button>

                <button type="button" onClick={() => go("swap")}><span><ArrowsLeftRight size={23} weight="bold" /></span>Swap</button>
                <button type="button" onClick={() => go("claim")}><span><LinkSimple size={23} weight="bold" /></span>Claim</button>
              </div>
            </section>

            {balances && !balances.trustline && <section className="wallet-backup-prompt wallet-receive-prompt"><AssetIcon asset="USDC" size={32}/><div><h2>Set up USDC</h2></div><button className="btn" disabled={busy} onClick={()=>go("receive-setup")}>Set up</button></section>}
            {pendingRecord&&<section className="wallet-backup-prompt"><ClockCounterClockwise size={25}/><div><h2>Transfer pending confirmation</h2></div><button className="btn-ghost" onClick={()=>go("send")}>View transfer</button></section>}
            
            {kind==="browser"&&saved?.publicKey===wallet&&(backupStatus?.hasBackup!==true||backupStatus?.version!==2)&&<section className="wallet-backup-prompt"><ShieldCheck size={27} weight="duotone"/><div><h2>{backupStatus?.version===1?"Upgrade your wallet backup":"Back up your wallet"}</h2></div><button className="btn" disabled={busy} onClick={()=>{setSettingsSection("security");go("settings");openBackup();}}>Set up backup</button></section>}

            <section className="wallet-section">
              <div className="wallet-section-head"><h2>Assets</h2></div>
              {(["USDC","XLM"] as const).map(code=><div className="wallet-asset" key={code}><AssetIcon asset={code} size={36}/><div><b>{code}</b><small>{code==="USDC"?"Dollar-linked stablecoin":"Stellar"}</small></div><div className="wallet-asset-values"><strong className="num">{!showBalance?"••••":balances?`${money(Number(code==="USDC"?balances.usdc:balances.xlm))} ${code}`:balanceError?"Unavailable":<span className="skeleton balance-row-skeleton" aria-label={`Loading ${code}`}/>}</strong>{showBalance&&currencyReady&&valuation[code==="USDC"?"usdc":"xlm"]!==null&&<small>{formatFiat(valuation[code==="USDC"?"usdc":"xlm"],currency)}</small>}</div></div>)}
              {live&&<Link href="/blog/cash-out" className="wallet-cashout"><div><b>Cash out</b></div><CaretRight size={20}/></Link>}
            </section>

            <section className="wallet-section">
              <div className="wallet-section-head"><h2>Recent activity</h2><button type="button" onClick={() => {setActivityFilter("all");go("activity");}}>See all</button></div>
              {activityState === "loading" && <div className="skeleton skeleton-row" role="status" aria-label="Loading activity" />}
              {activityState === "error" && <p className="muted small">Activity may be incomplete. <button className="btn-link" onClick={refreshActivity}>Retry</button></p>}
              {allActivity.length === 0 && activityState === "ready" && sendsState === "ready" && <p className="wallet-empty">No activity yet.</p>}
              {allActivity.slice(0, 5).map((item) => (
                <button type="button" key={item.id} className="wallet-activity-row" onClick={() => { setActivityFilter("all"); go("activity"); setSelection(item.id); }}>
                  <span><ActivityIcon kind={item.kind}/></span>
                  <div><b>{item.title}</b><small>{item.detail} · {new Date(item.at).toLocaleDateString()}</small></div>
                  {item.amountText && <strong className="num">{showBalance?item.amountText:"••••"}</strong>}
                </button>
              ))}
            </section>
          </div>
        ) : tab === "send" ? (
          <section className="wallet-panel">
            <div className="product-heading"><h1>Send money</h1>{!review&&<HelpTip label="How to send">Enter an amount and an email or Stellar address, then review and approve. <Link href="/blog/send-money">Send guide</Link></HelpTip>}</div>{!live && <div className="transaction-context">Test mode</div>}
            {busy && isFlowActive(stage) ? <FlowStatus stage={stage} message={stageMessage} exclusive /> : pendingRecord && pendingRecord.record.sender===wallet ? <div className="flow-pending-panel"><FlowStatus stage="pending" message="You can leave and return here. Checking never sends another payment."/><button type="button" className="btn-ghost" disabled={busy} onClick={retryRecord}>Check transfer status</button></div> : <>
            {review ? <TransferReviewCard review={review} busy={busy} onEdit={() => setReview(null)} onConfirm={sendMoney} /> : <>
            <label htmlFor="send-amount">Amount</label>
            <div className="seg wallet-seg" role="group" aria-label="Asset">
              <button type="button" aria-pressed={asset === "USDC"} disabled={busy} className={asset === "USDC" ? "on" : ""} onClick={() => setAsset("USDC")}><AssetIcon asset="USDC" size={19}/>USDC</button>
              <button type="button" aria-pressed={asset === "XLM"} disabled={busy} className={asset === "XLM" ? "on" : ""} onClick={() => setAsset("XLM")}><AssetIcon asset="XLM" size={19}/>XLM</button>
            </div>
            <input id="send-amount" className="input amount-input num" placeholder="0.00" value={amount} disabled={busy} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" />
            <AmountHint balance={balances ? Number(asset === "USDC" ? balances.usdc : balances.xlm) : null} maxValue={busy || !balances ? null : asset === "USDC" ? balances.usdcSpendable ?? Number(balances.usdc) : balances.xlmSpendable ?? 0} asset={asset} value={amount} onMax={setAmount} />
            {live&&currencyReady&&validTransferAmount(amount)&&walletValuation({xlm:asset==="XLM"?amount:0,usdc:asset==="USDC"?amount:0},rates,currency).total!==null&&<span className="muted small">≈ {formatFiat(walletValuation({xlm:asset==="XLM"?amount:0,usdc:asset==="USDC"?amount:0},rates,currency).total,currency)}</span>}
            <label htmlFor="send-recipient">Recipient</label>
            <input id="send-recipient" className="input" value={contact} disabled={busy} onChange={(e) => setContact(e.target.value)} placeholder="Email or wallet address" autoComplete="off" />
<RecipientPicker onRequest={r=>{setContact(r.receiver);setConfirmContact("");setMemoType("none");setMemo("");if(r.asset)setAsset(r.asset);if(r.amount)setAmount(r.amount);}} wallet={wallet} network={live?"mainnet":"testnet"} disabled={Boolean(busy || review)} onSelect={value=>{setContact(value);setConfirmContact("");}}/>
{contact.trim().startsWith("G")&&<PaymentMemo type={memoType} value={memo} setType={setMemoType} setValue={setMemo} disabled={Boolean(busy||review)}/>}

            {contact.includes("@") && <>
              <label htmlFor="send-confirm">Confirm recipient email</label>
              <input id="send-confirm" className="input" type="email" value={confirmContact} disabled={busy} onChange={(e) => setConfirmContact(e.target.value)} placeholder="Re-enter email" autoComplete="off" />
              
            </>}
            {contact.includes("@") && <><div className="field-heading"><label>Claim window</label><HelpTip label="What is a claim window?">After this time you can reclaim unclaimed funds from Activity.</HelpTip></div>
              <div id="send-expiry" className="seg option-seg" role="group" aria-label="Claim window">{[["2880","48 hours"],["10080","7 days"],["43200","30 days"]].map(([id,name])=><button type="button" key={id} disabled={busy} className={expiry===id?"on":""} aria-pressed={expiry===id} onClick={()=>setExpiry(id)}>{name}</button>)}</div></>}

            <button className="btn wallet-big-btn" onClick={reviewMoney} disabled={busy || !modeReady || !validTransferAmount(amount) || !validRecipient(contact, confirmContact) || (sentKey === draftKey || Boolean(pendingRecord))}>{busy ? "Checking transfer…" : sentKey === draftKey ? "Transfer submitted" : "Review transfer"}</button>
            </>}
            <FlowStatus stage={stage} message={stageMessage} />
            <FundingHelp live={live} low={stage==="failed"&&/XLM|network fee|reserve/i.test(stageMessage)}/>
            {!review && !live && asset === "USDC" && balances && Number(balances.usdc) < (Number(amount) || 0) && (
              <button type="button" className="btn-ghost" onClick={getTestUsdc} disabled={busy}>
                {balances.otherUsdc && !balances.trustline ? "Set up test USDC" : "Get 100 test USDC"}
              </button>
            )}
            </>}
          </section>
        ) : tab === "swap" ? (
          <section className="wallet-panel wallet-swap">
            <h1>Swap</h1>{!live && <div className="transaction-context">Test mode</div>}
            {busy && isFlowActive(stage) ? <FlowStatus stage={stage} message={stageMessage} exclusive /> : <>
            <div className="swap-box">
              <label>You pay</label>
              <div className="swap-row">
                <input className="input amount-input num" placeholder="0.00" disabled={busy} value={swapAmount} onChange={(e) => { setSwapAmount(e.target.value); setSwapQuote(null); }} inputMode="decimal" aria-label="Amount you pay" />
                <strong className="asset-label"><AssetIcon asset={swapFrom}/>{swapFrom}</strong>
              </div>
              <AmountHint
                balance={balances ? Number(swapFrom === "USDC" ? balances.usdc : balances.xlm) : null}
                maxValue={balances ? (swapFrom === "USDC" ? balances.usdcSpendable ?? Number(balances.usdc) : balances.xlmSpendable ?? 0) : null}
                asset={swapFrom}
                value={swapAmount}
                onMax={(next) => { setSwapAmount(next); setSwapQuote(null); }}
              />
            </div>
            <button type="button" className="swap-flip" aria-label="Swap direction" disabled={busy} onClick={() => { setSwapFrom(swapTo); setSwapQuote(null); }}><ArrowsLeftRight size={21} weight="bold" /></button>
            <div className="swap-box">
              <label>You receive about</label>
              <div className="swap-row"><strong className="num swap-receive">{swapQuote ? money(Number(swapQuote.receive)) : "—"}</strong><strong className="asset-label"><AssetIcon asset={swapTo}/>{swapTo}</strong></div>
              {swapQuote && <small>Least you can receive {money(Number(swapQuote.receive) * (1 - slippage / 100))} {swapTo}</small>}
            </div>
            <div className="swap-settings"><div className="field-heading"><label>Price tolerance</label><HelpTip label="What is price tolerance?">The swap will fail if the received amount falls below the minimum. A failed submitted swap can still use a network fee.</HelpTip></div>
              <div className="seg wallet-seg" role="group" aria-label="Price tolerance">
                {[0.5, 1, 2].map((value) => <button key={value} type="button" aria-pressed={slippage===value} disabled={busy} className={slippage === value ? "on" : ""} onClick={() => setSlippage(value)}>{value}%</button>)}
              </div>
            </div>
            {balances && !balances.trustline && <button className="btn-ghost" onClick={setupWallet} disabled={busy}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : "Opening wallet..." : "Enable USDC"}</button>}
            <button className="btn wallet-big-btn" onClick={swapQuote ? doSwap : getSwapQuote} disabled={busy || !validTransferAmount(swapAmount)}>{busy ? stage === "waiting" ? `Approve in ${displayName}` : "Checking price..." : swapQuote ? `Swap ${swapFrom} to ${swapTo}` : "Get quote"}</button>
            <FlowStatus stage={stage} message={stageMessage} label={stage === "sending" ? "Swapping on Stellar" : undefined} />
            <FundingHelp live={live} low={stage==="failed"&&/XLM|network fee|reserve/i.test(stageMessage)}/>
            {swapQuote && <button type="button" className="btn-ghost" onClick={getSwapQuote} disabled={busy}>Refresh quote</button>}
            </>}
          </section>
        ) : tab === "receive" ? (
          <section className="wallet-panel">
            <h1>Receive</h1>{!live&&<span className="transaction-context">Test mode</span>}
            <div className="action-list">
              <button type="button" className="action-row" onClick={()=>go("receive-address")}><QrCode size={24}/><b>Wallet address</b><CaretRight size={20}/></button>
              <button type="button" className="action-row" onClick={()=>go("receive-request")}><ArrowDownLeft size={24}/><b>Request payment</b><CaretRight size={20}/></button>
              <button type="button" className="action-row" onClick={()=>go("claim")}><LinkSimple size={24}/><b>Claim a payment link</b><CaretRight size={20}/></button>
              {incomingClaims.length>0&&<button type="button" className="action-row" onClick={()=>go("receive-incoming")}><ClockCounterClockwise size={24}/><b>Waiting payments ({incomingClaims.length})</b><CaretRight size={20}/></button>}
              {balances&&!balances.trustline&&<button type="button" className="action-row" onClick={()=>go("receive-setup")}><AssetIcon asset="USDC" size={24}/><b>Set up USDC</b><CaretRight size={20}/></button>}
            </div>
            {incomingError&&<p className="muted small" role="status">Waiting payments unavailable.</p>}
          </section>
        ) : tab === "receive-address" ? (
          <section className="wallet-panel wallet-receive wallet-receive-panel">
            <button type="button" className="btn-link screen-back" onClick={()=>go("receive")}>‹ Receive</button>
            <h1>Wallet address</h1>
            <div className="receive-qr">{qr?<img src={qr} alt="Wallet address QR code" width={220} height={220}/>:<span className="skeleton qr-skeleton" aria-label="Loading QR code"/>}</div>
            <div className="receive-address"><p className="mono wallet-address">{wallet}</p><button type="button" className="icon-action" aria-label="Copy wallet address" onClick={async()=>{try{await navigator.clipboard.writeText(wallet);toast("Wallet address copied.","ok");}catch{toast("Could not copy the address.","err");}}}><Copy size={22}/></button></div>
            <div className="receive-detail"><span>Network <HelpTip label="About your wallet address">Use this public address on Stellar only.</HelpTip></span><b>{live?"Stellar mainnet":"Stellar testnet"}</b></div>
            {balances&&!balances.trustline&&<button type="button" className="btn-ghost" onClick={()=>go("receive-setup")}>{balances.exists?"Set up USDC":"Activate wallet"} <CaretRight size={16}/></button>}
            <ShareAddress wallet={wallet}/>
          </section>
        ) : tab === "receive-request" ? (
          <section className="wallet-panel">
            <button type="button" className="btn-link screen-back" onClick={()=>go("receive")}>‹ Receive</button>
            <h1>Request payment</h1>{!live&&<span className="transaction-context">Test mode</span>}
            <PaymentRequestForm wallet={wallet} network={live?"mainnet":"testnet"}/>
          </section>
        ) : tab === "receive-setup" ? (
          <section className="wallet-panel">
            <button type="button" className="btn-link screen-back" disabled={busy} onClick={()=>go("receive")}>‹ Receive</button>
            <h1>Set up USDC</h1>{!live&&<span className="transaction-context">Test mode</span>}
            {busy&&isFlowActive(stage)?<FlowStatus stage={stage} message={stageMessage} exclusive/>:<>
            <div className="receive-detail"><span>USDC status</span><b>{balances?balances.trustline?"Ready to receive":"Setup required":balanceError?"Unavailable":"Checking…"}</b></div>
            {balances&&live&&!balances.exists&&<><p className="muted small">Fund your wallet with XLM first.</p><button type="button" className="btn" onClick={()=>go("receive-address")}>View wallet address</button></>}
            {balances&&!balances.trustline&&(balances.exists||!live)&&<button className="btn wallet-big-btn" onClick={setupWallet} disabled={busy}>Enable USDC</button>}
            <FlowStatus stage={stage} message={stageMessage}/>
            <FundingHelp live={live} low={Boolean(balances&&!balances.trustline)}/>
            </>}
          </section>
        ) : tab === "receive-incoming" ? (
          <section className="wallet-panel">
            <button type="button" className="btn-link screen-back" disabled={busy} onClick={()=>go("receive")}>‹ Receive</button>
            <h1>Waiting payments</h1>
            {busy&&isFlowActive(stage)?<FlowStatus stage={stage} message={stageMessage} exclusive/>:<>
            {incomingClaims.length===0&&<p className="muted small">{incomingError?"Waiting payments unavailable.":"No waiting payments."}</p>}
            {incomingClaims.map(claim=><div key={claim.balanceId} className="incoming-claim"><div><b>{money(Number(claim.amount))} {claim.asset}</b><small>Claim before {new Date(claim.expiresAt).toLocaleDateString()}</small></div><button className="btn" disabled={busy} onClick={()=>openIncomingClaim(claim)}>Claim</button></div>)}
            <FlowStatus stage={stage} message={stageMessage}/></>}
          </section>
        ) : tab === "claim" ? (
          <section className="wallet-panel"><h1>Claim a payment</h1>
            <div className="field-heading"><label htmlFor="claim-link">Claim link</label><HelpTip label="About claim links">Keep claim links private.</HelpTip></div>
            <input id="claim-link" className="input" type="url" placeholder="https://anyway.treshtech.dev/claim/…" value={claimLink} onChange={e=>setClaimLink(e.target.value)} autoComplete="off" spellCheck={false}/>
            <button className="btn wallet-big-btn" onClick={openClaim} disabled={!claimLink.trim()}>Open claim</button>
          </section>
        ) : tab === "activity" ? (
          <section className="wallet-panel wallet-activity-panel">
            <h1>Activity</h1>
            <div className="activity-toolbar">
              <button id="activity-filter" className="btn-ghost activity-filter-button" type="button" aria-label="Filter activity" aria-haspopup="dialog" onClick={()=>setFilterOpen(true)}>{activityOptions.find(([id])=>id===activityFilter)?.[1]} <CaretRight size={16}/></button>
              <ChoiceDialog title="Filter activity" open={filterOpen} onClose={()=>setFilterOpen(false)} value={activityFilter} options={activityOptions} onChange={setActivityFilter}/>
              <button className="btn-ghost activity-icon" type="button" aria-label={activitySearchOpen?"Close search":"Search activity"} aria-expanded={activitySearchOpen} aria-controls="activity-search" onClick={()=>{setActivitySearchOpen(v=>!v);setActivityQuery("");}}>{activitySearchOpen?<X size={20}/>:<MagnifyingGlass size={20}/>}</button>
              <button className="btn-ghost activity-icon" type="button" aria-label="Export CSV" title="Export loaded, filtered activity" disabled={!filteredActivity.length} onClick={()=>{const url=URL.createObjectURL(new Blob([activityCsv(filteredActivity)],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="anyway-activity.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}}><DownloadSimple size={20}/></button>
            </div>
            {activitySearchOpen&&<input id="activity-search" className="input activity-search" aria-label="Search loaded activity" placeholder="Search activity" autoFocus value={activityQuery} onChange={e=>setActivityQuery(e.target.value)}/>}
            <SendsTable onRepeat={s=>{if(busy||pendingRecord||!usableRecipient(s.contact))return;setContact(s.contact);setConfirmContact("");setAsset(s.asset==="XLM"?"XLM":"USDC");setAmount(String(s.amount));setSentKey("");go("send");}} rows={history} activity={filteredActivity} initialSelection={selection} state={activityState === "loading" || sendsState === "loading" || (activityFilter === "waiting" && waitingState === "loading") ? "loading" : activityState === "error" || sendsState === "error" || (activityFilter === "waiting" && waitingState === "error") ? "error" : "ready"} onRefresh={() => { refreshSends(); refreshActivity(); refreshWaiting(); }} />
            {(hasMoreActivity||hasMoreSends||(activityFilter==="waiting"&&hasMoreWaiting))&&<button type="button" className="btn-ghost" disabled={activityState==="loading"||sendsState==="loading"||(activityFilter==="waiting"&&waitingState==="loading")} onClick={()=>{if(hasMoreSends)moreSends();if(hasMoreActivity)moreActivity();if(activityFilter==="waiting"&&hasMoreWaiting)moreWaiting();}}>Load more</button>}
          </section>
        ) : (
          <section className="wallet-panel wallet-settings">
            <h1>Settings</h1><div className="settings-layout"><nav className="settings-nav" aria-label="Settings sections">{[["general","General",Gear],["security","Security",ShieldCheck],["advanced","Advanced",Code]].map(([id,name,Icon]:any)=><button key={id} className={settingsSection===id?"on":""} aria-pressed={settingsSection===id} onClick={()=>setSettingsSection(id)}><Icon size={19}/>{name}</button>)}</nav><div className="wallet-options settings-groups">
              {settingsSection==="advanced"&&<section className="settings-section"><h2>Network</h2><div className="settings-group-body"><div><b>Test mode</b><span>{live ? "Off" : "On · test assets only"}</span><ModeToggle disabled={busy}/></div></div></section>}
              {settingsSection==="general"&&<section className="settings-section"><div className="settings-group-body">
              <div><b>Appearance</b><ThemeToggle /></div>
              <div><b>Display currency</b><button type="button" className="settings-action" aria-label="Display currency" aria-haspopup="dialog" disabled={!currencyReady} onClick={()=>setCurrencyOpen(true)}>{currency} · {currencyName(currency)} <CaretRight size={17}/></button><ChoiceDialog title="Display currency" open={currencyOpen} onClose={()=>setCurrencyOpen(false)} value={currency} options={currencies.map(code=>[code,code+" · "+currencyName(code)])} onChange={selectCurrency}/></div>
              <div><b>Balance visibility</b><button type="button" className="settings-action" onClick={()=>{setShowBalance(v=>!v);localStorage.setItem("anyway-hide-balance",showBalance?"yes":"no");}}>{showBalance?"Hide balance":"Show balance"}</button></div>
              {wallet && <div><b>Wallet address</b><span>{displayName} · {short(wallet)}</span><button type="button" className="settings-action" onClick={async () => { try { await navigator.clipboard.writeText(wallet); toast("Wallet address copied.", "ok"); } catch { toast("Could not copy the address.", "err"); } }}><Copy size={17}/> Copy</button></div>}
              {wallet && <div><b>{kind === "browser" ? "Signed in" : "Connected wallet"}</b><button type="button" className="settings-action" onClick={disconnectWallet}>{kind === "browser" ? "Sign out" : "Disconnect"}</button></div>}
              <div><b>Help and privacy</b><div className="settings-help-links"><Link href="/blog">Wallet guides</Link><Link href="/privacy">Privacy policy</Link><Link href="/terms">Terms of service</Link></div></div>
              <div><b>Developer tools</b><Link href="/developers" className="settings-action">Open developer workspace <CaretRight size={17}/></Link></div>
              </div></section>}
              {settingsSection==="security"&&<section className="settings-section"><h2>Security</h2><div className="settings-group-body">
              {wallet&&kind==="browser"&&saved?.publicKey===wallet&&<div className="private-key-box"><b>Wallet backup</b><span>{emailBackedUp?`Saved for ${backupStatus.email||"your email"}`:backupStatus?.version===1?"Upgrade required":"Email backup required"}</span><button type="button" className={emailBackedUp?"btn-ghost reveal-btn":"btn reveal-btn"} disabled={busy} onClick={openBackup}>{emailBackedUp?"Manage backup":"Set up backup"}</button></div>}
              {wallet && kind === "browser" && saved?.publicKey === wallet && (
                <div className="private-key-box">
                  <b>Transaction approval</b>
                  <span>{saved.passkey ? "Passkey" : saved.pinSet ? "PIN" : "Not set"}</span>
                  {!saved.passkey&&<button type="button" className="btn-ghost reveal-btn" disabled={busy} onClick={()=>{setPinEditing(v=>!v);setPinCurrent("");setPinNext("");setPinAgain("");}}>{pinEditing?"Cancel":saved.pinSet?"Change PIN":"Set PIN"}</button>}
                  {!saved.passkey&&pinEditing&&<>{saved.pinSet && <input aria-label="Current PIN" className="input" type="password" inputMode="numeric" maxLength={6} value={pinCurrent} onChange={(e) => setPinCurrent(e.target.value.replace(/\D/g, ""))} placeholder="Current PIN" autoComplete="off" />}
                  <div className="row">
                    <input aria-label="New PIN" className="input" type="password" inputMode="numeric" maxLength={6} value={pinNext} onChange={(e) => setPinNext(e.target.value.replace(/\D/g, ""))} placeholder={saved.pinSet ? "New 6-digit PIN" : "6-digit PIN"} autoComplete="off" />
                    <input aria-label="Confirm new PIN" className="input" type="password" inputMode="numeric" maxLength={6} value={pinAgain} onChange={(e) => setPinAgain(e.target.value.replace(/\D/g, ""))} placeholder="Type PIN again" autoComplete="off" />
                  </div>
                  <button type="button" className="btn-ghost reveal-btn" onClick={savePin} disabled={busy || pinNext.length !== 6 || pinAgain.length !== 6}>{saved.pinSet ? "Save new PIN" : "Save PIN"}</button></>}
                </div>
              )}
              {kind!=="browser"&&wallet ? (
                <div><b>Transaction approval</b><span>Managed by {displayName}.</span><HelpTip label="About connected wallet security">Your connected wallet manages approvals and recovery. Anyway does not need your private key or recovery phrase.</HelpTip></div>
              ) : null}
              </div></section>}
            </div></div>
          </section>
        )}
      </main>

      {kind==="browser" && saved?.publicKey===wallet && backupReminder && !busy && !(backupStatus?.hasBackup && backupStatus?.version===2) && <div ref={backupReminderRef as React.RefObject<HTMLDivElement>} className="approval-scrim" role="dialog" aria-modal="true" aria-label="Back up your wallet" tabIndex={-1}><section className="approval-sheet"><h2>Back up your wallet</h2><p>Confirm your email and save your encrypted backup so you can recover your wallet if you lose this device.</p><div className="row"><button className="btn-ghost" onClick={()=>setBackupReminder(false)}>Not now</button><button className="btn" onClick={()=>{setBackupReminder(false);setSettingsSection("security");go("settings");openBackup();}}>Set up backup</button></div></section></div>}
      {kind==="browser"&&saved?.publicKey===wallet&&backupPanel&&!busy&&<div ref={backupPanelRef as React.RefObject<HTMLDivElement>} className="approval-scrim" role="dialog" aria-modal="true" aria-label={backupPanel==="email"?"Email backup":backupPanel==="key"?"Private key":"Wallet backup"} tabIndex={-1}><section className="approval-sheet backup-sheet">
        <div className="backup-sheet-heading"><h2>{backupPanel==="email"?"Email backup":backupPanel==="key"?"Private key":"Wallet backup"}</h2><button type="button" className="icon-action" aria-label="Close backup" disabled={signinWorking} onClick={closeBackup}>×</button></div>
        {backupPanel==="options"&&<div className="backup-options">{!emailBackedUp&&<p className="muted small">Email backup is still required for new wallets to send or swap.</p>}<button type="button" className="btn-ghost" onClick={openEmailBackup}>{emailBackedUp?"Update email backup":"Set up email backup"} <CaretRight size={18}/></button><button type="button" className="btn-ghost" onClick={saveOfflineBackup}>{fileBackup?"Download another recovery file":"Download encrypted backup"} <CaretRight size={18}/></button><button type="button" className="btn-ghost" onClick={()=>{setRevealedSecret("");setRevealUnderstood(false);setBackupPanel("key");}}>View private key <CaretRight size={18}/></button><Link className="muted small" href="/blog/back-up-wallet">About wallet recovery</Link></div>}
        {backupPanel==="email"&&<div className="form">{signinState!=="verified"||!linkedEmail?<div className="private-key-box">
                <b>Confirm your email</b>
                
                <input aria-label="Recovery email address" className="input" type="email" value={signinEmail} onChange={(e) => changeSigninEmail(e.target.value)} disabled={signinWorking} placeholder="you@example.com" autoComplete="email" />
                {!signinHasCode && (
                  <button type="button" className="btn-ghost reveal-btn" onClick={sendSigninCode} disabled={busy || signinWorking || signinCooldown.seconds > 0 || !signinEmail.includes("@")}>{signinState === "sending" ? "Sending code..." : signinCooldown.seconds > 0 ? `Try again in ${signinCooldown.seconds}s` : "Email me a code"}</button>
                )}
                {signinHasCode && (
                  <><div className="row">
                    <input aria-label="Email verification code" className="input" disabled={signinWorking} value={signinCode} onChange={(e) => setSigninCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" inputMode="numeric" autoComplete="one-time-code" />
                    <button type="button" className="btn" onClick={verifySigninCode} disabled={signinWorking || signinCode.trim().length < 6}>Confirm</button>
                  </div>
                  <EmailCodeResend seconds={signinCooldown.seconds} disabled={busy || signinState === "verifying"} sending={signinState === "resending"} onClick={sendSigninCode}/>
                  </>
                )}
                {signinNote && <span role="status">{signinNote}</span>}
</div>:<><p className="muted small">Email confirmed: {linkedEmail}</p><button type="button" className="btn" onClick={saveEncryptedBackupNow}>Save encrypted backup</button>{signinNote&&<p className="muted small" role="status">{signinNote}</p>}</>}<div className="backup-help"><HelpTip label="About email backup">Your recovery code encrypts the backup. Keep the code somewhere safe; your email alone cannot restore the wallet.</HelpTip><button type="button" className="btn-link" disabled={signinWorking} onClick={()=>setBackupPanel("options")}>{emailBackedUp?"Other backup options":"Can’t use email?"}</button></div></div>}
        {backupPanel==="key"&&<div className="private-key-box">
                  
                  {!revealedSecret ? <>
                    <label className="reveal-check"><input type="checkbox" checked={revealUnderstood} onChange={(e) => setRevealUnderstood(e.target.checked)} /> I understand. Never share this key.</label>
                    <button type="button" className="btn-ghost reveal-btn" onClick={revealPrivateKey} disabled={busy || !revealUnderstood}>{busy ? "Confirming..." : saved.passkey ? "Confirm with passkey and reveal" : saved.pinSet ? "Enter PIN and reveal" : "Set PIN and reveal"}</button>
                  </> : <>
                    <p className="mono backup-key">{revealedSecret}</p>
                    <div className="success-actions">
                      <button type="button" className="btn-ghost" onClick={async () => { await navigator.clipboard?.writeText(revealedSecret); localStorage.setItem(`anyway-backup-done:${wallet}`, "yes"); setBackupDone(true); toast("Private key copied. Save it offline, then clear your clipboard.", "ok"); }}>Copy private key</button>
                      
                      <button type="button" className="btn-ghost" onClick={() => setRevealedSecret("")}>Hide</button>
                    </div>
                    <small>It hides again after 1 minute.</small>
                  </>}
                </div>}
      </section></div>}
      {wallet && <nav className="wallet-bottom-nav" aria-label="Wallet">
        {["home","activity","send","receive","settings"].map(id=>{const item=tabs.find(t=>t.id===id)!;const Icon=item.icon;return <button key={id} type="button" aria-current={activeTab===id?"page":undefined} className={activeTab===id?"on":""} onClick={()=>goWalletTab(id)} aria-description={id==="activity"&&hasWaitingTransfers?"Unclaimed transfers":id==="receive"&&incomingClaims.length?"Payments waiting to be claimed":undefined}><span className="wallet-nav-icon"><Icon size={22} weight={activeTab===id?"fill":"duotone"}/>{((id==="activity"&&hasWaitingTransfers)||(id==="receive"&&incomingClaims.length>0))&&<i className="wallet-nav-pending-dot" aria-hidden="true"/>}</span><span>{item.name}</span></button>;})}
      </nav>}
    </div>
  );
}

