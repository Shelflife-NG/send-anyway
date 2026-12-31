import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeMarketRates, walletValuation, currencyForLocale, currencyOptions, formatFiat } from "./wallet-valuation.mjs";
const rates=normalizeMarketRates({data:{currency:"USD",rates:{XLM:"10",USDC:"1.01",NGN:"1500",EUR:"0.9",BTC:"0.00001",GBP:"bad"}}});
test("combined balance uses both actual asset prices and selected fiat",()=>{
  const balances={xlm:"100",usdc:"100"};
  const usd=walletValuation(balances,rates,"USD");
  assert.equal(usd.xlm,10);assert.ok(Math.abs(usd.usdc-100/1.01)<1e-10);assert.ok(Math.abs(usd.total-(10+100/1.01))<1e-10);
  const ngn=walletValuation(balances,rates,"NGN");
  assert.equal(ngn.xlm,15000);assert.ok(Math.abs(ngn.total - usd.total*1500)<1e-8);
  assert.match(formatFiat(ngn.total,"NGN","en-NG"),/₦/);
});
test("missing or malformed rates must never show an incomplete total",()=>{
  assert.equal(walletValuation({usdc:"100",xlm:"10"},{...rates,xlmUsd:null},"USD").total,null);
  assert.equal(walletValuation({usdc:"100",xlm:"10"},rates,"GBP").total,null);
  assert.equal(walletValuation({usdc:"0",xlm:"0"},null,"NGN").total,0);
  assert.equal(walletValuation({usdc:"0",xlm:"10"},rates,"USD").total,1);
  assert.equal(walletValuation({usdc:"-1",xlm:"10"},rates,"USD").total,null);
  assert.equal(normalizeMarketRates({data:{currency:"EUR",rates:{}}}),null);
});
test("currency preference starts from device region, excludes crypto and stays selectable",()=>{
  assert.equal(currencyForLocale("en-NG"),"NGN");assert.equal(currencyForLocale("en-GB"),"GBP");
  assert.equal(currencyForLocale("fr-FR"),"EUR");assert.equal(currencyForLocale("invalid"),"USD");
  assert(!currencyOptions(rates).includes("BTC"));assert(currencyOptions(rates).includes("NGN"));
});
