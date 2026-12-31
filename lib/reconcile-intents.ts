import { NextRequest } from "next/server";
import { pendingJournals, markJournal, confirmedNotSubmitted } from "./transfer-journal";
import { findSend } from "./stellar";
import { recordTransfer } from "./record-transfer";
import { journalMatches, journalAttributionMatches } from "./transfer-journal";
export async function reconcileIntents(network?:string){
  const results=await Promise.all((await pendingJournals(network)).map(async entry=>{
    try{
      const existing=await findSend(entry.id,entry.network,entry.tx_hash);
      if(existing&&journalMatches(entry,existing)&&journalAttributionMatches(entry,existing)){await markJournal(entry,true);return 1;}
      if(await confirmedNotSubmitted(entry)){await markJournal(entry,true);return 0;}
      const response=await recordTransfer(new NextRequest("http://localhost/api/sends",{method:"POST"}),entry);
      await markJournal(entry,response.ok);return response.ok?1:0;
    }catch{await markJournal(entry,false).catch(()=>{});return 0;}
  }));
  return results.reduce<number>((count,next)=>count+next,0);
}

