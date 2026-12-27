// Testnet experimental only. All operations settle together or none do.
// Does not merge any account that existed before the transaction.
import * as Stellar from "@stellar/stellar-sdk";
import { validTransferAmount } from "./transfer-rules.mjs";
export function transientEscrowClaim(input:{
  sponsorAccount: Stellar.Account; sponsor: string; escrow: string; destination: string;
  asset: Stellar.Asset; amount: string; balanceId: string; expiresAt: string; network?: string;
}){
  const {sponsorAccount,sponsor,escrow,destination,asset,amount,balanceId,expiresAt,network}=input;
  const seconds=Math.floor((Date.parse(expiresAt)-Date.now())/1000);
  if(network!=="testnet"||sponsorAccount.accountId()!==sponsor||new Set([sponsor,escrow,destination]).size!==3||
     ![sponsor,escrow,destination].every(Stellar.StrKey.isValidEd25519PublicKey)||
     !validTransferAmount(amount)||!/^00000000[0-9a-f]{64}$/i.test(balanceId)||!Number.isFinite(seconds)||seconds<2)
    throw Error("Invalid transient escrow claim.");
  const builder=new Stellar.TransactionBuilder(sponsorAccount,{fee:Stellar.BASE_FEE,networkPassphrase:Stellar.Networks.TESTNET})
    .addOperation(Stellar.Operation.beginSponsoringFutureReserves({sponsoredId:escrow}))
    .addOperation(Stellar.Operation.createAccount({destination:escrow,startingBalance:"0"}));
  if(!asset.isNative())builder.addOperation(Stellar.Operation.changeTrust({asset,source:escrow,limit:amount}));
  builder.addOperation(Stellar.Operation.endSponsoringFutureReserves({source:escrow}))
    .addOperation(Stellar.Operation.claimClaimableBalance({balanceId,source:escrow}))
    .addOperation(Stellar.Operation.payment({asset,amount,destination,source:escrow}));
  if(!asset.isNative())builder.addOperation(Stellar.Operation.changeTrust({asset,source:escrow,limit:"0"}));
  return builder.addOperation(Stellar.Operation.accountMerge({destination:sponsor,source:escrow}))
    .setTimeout(Math.min(120,seconds)).build();
}
