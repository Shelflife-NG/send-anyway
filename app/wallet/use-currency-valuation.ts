"use client";
import { useEffect, useState } from "react";
import { currencyForLocale, currencyOptions, isFiat, walletValuation } from "../../lib/wallet-valuation.mjs";
type Rates = { xlmUsd: number | null; usdcUsd: number | null; fx: Record<string,number> };
const key = "anyway-display-currency";
export function useCurrencyValuation(enabled: boolean, balances: any) {
  const [currency, setCurrency] = useState("USD");
  const [ready, setReady] = useState(false);
  const [rates, setRates] = useState<Rates | null>(null);
  const [rateLoading, setRateLoading] = useState(true);
  useEffect(()=>{
    let saved = "";
    try { saved = localStorage.getItem(key) || ""; } catch {}
    setCurrency(isFiat(saved) ? saved : currencyForLocale(navigator.language));
    setReady(true);
  },[]);
  useEffect(()=>{
    if (!enabled) return;
    let active = true, inFlight = false;
    const read = async()=>{
      if (!active || inFlight || document.visibilityState === "hidden") return;
      inFlight=true;
      try{
        const response=await fetch("/api/market-rates",{signal:AbortSignal.timeout(10000)});
        if(!response.ok)throw Error("Rates unavailable");
        const data=await response.json();
        if(!data.rates?.fx)throw Error("Rates unavailable");
        if(active)setRates(data.rates);
      }catch{if(active)setRates(null);}
      finally{if(active)setRateLoading(false);inFlight=false;}
    };
    void read();
    const timer=setInterval(read,120000);
    window.addEventListener("focus",read);
    document.addEventListener("visibilitychange",read);
    return()=>{active=false;clearInterval(timer);window.removeEventListener("focus",read);document.removeEventListener("visibilitychange",read);};
  },[enabled]);
  const selectCurrency=(value:string)=>{
    if(!isFiat(value))return;
    setCurrency(value);
    try{localStorage.setItem(key,value);}catch{}
  };
  return { rates, currency, selectCurrency, ready, rateLoading, options:currencyOptions(rates,currency), valuation:walletValuation(balances,rates,currency) };
}
