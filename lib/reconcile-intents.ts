import { NextRequest } from "next/server";
import { pendingJournals, journalPayload, markJournal, confirmedNotSubmitted } from "./transfer-journal";
import { findSend } from "./stellar";
export async function reconcileIntents(record:(r:NextRequest)=>Promise<Response>){
  let count=0;
  for(const entry of await pendingJournals()){
    try{
      const existing=await findSend(entry.id,entry.network,entry.tx_hash);
      if(existing?.id===entry.id){await markJournal(entry,true);count++;continue;}
      if(await confirmedNotSubmitted(entry)){await markJournal(entry,true);continue;}
      const response=await record(new NextRequest("http://localhost/api/sends",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(journalPayload(entry))}));
      await markJournal(entry,response.ok);if(response.ok)count++;
    }catch{await markJournal(entry,false).catch(()=>{});}
  }
  return count;
}
