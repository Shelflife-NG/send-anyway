import test from "node:test";
import assert from "node:assert/strict";
import * as S from "@stellar/stellar-sdk";
import {MAINNET_USDC_ISSUER} from "../services/email-authority/networks.mjs";
import {mainnetTrustlinePlan,buildMainnetTrustline} from "../services/email-authority/operator-setup.mjs";
const address=S.Keypair.random().publicKey();
function account(balance,trust=false){
 const a=new S.Account(address,"1");
 a.balances=[{asset_type:"native",balance,selling_liabilities:"0"}];
 if(trust)a.balances.push({asset_code:"USDC",asset_issuer:MAINNET_USDC_ISSUER,is_authorized:true});
 a.subentry_count=trust?1:0;
 return a;
}
test("fixed operator trustline uses public network and official asset; no payment operation",()=>{
 const a=account("5"),p=mainnetTrustlinePlan(a,5000000,address);assert.equal(p.minimum,1.5);assert.equal(p.canAdd,true);
 const tx=buildMainnetTrustline(a,address,5000000);assert.equal(tx.operations.length,1);assert.equal(tx.operations[0].type,"changeTrust");assert.equal(tx.operations[0].line.getIssuer(),MAINNET_USDC_ISSUER);
 const publicTx=S.TransactionBuilder.fromXDR(tx.toXDR(),S.Networks.PUBLIC),testTx=S.TransactionBuilder.fromXDR(tx.toXDR(),S.Networks.TESTNET);
 assert.deepEqual(tx.hash(),publicTx.hash());assert.notDeepEqual(tx.hash(),testTx.hash());
});
test("reject wrong wallet, insufficient reserve, missing reserve and duplicate trustline",()=>{
 assert.throws(()=>mainnetTrustlinePlan(account("5"),5000000,S.Keypair.random().publicKey()));
 assert.throws(()=>buildMainnetTrustline(account("1.5"),address,5000000));
 assert.throws(()=>buildMainnetTrustline(account("5"),address,undefined));
 assert.throws(()=>buildMainnetTrustline(account("5",true),address,5000000));
 assert.equal(mainnetTrustlinePlan(account("5",true),5000000,address).authorized,true);
});
