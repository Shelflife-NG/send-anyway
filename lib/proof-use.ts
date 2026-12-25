import { createHash } from "crypto";
import { database } from "./database";
const used=new Map<string,number>();
/** Consume a short-lived signed approval at most once across instances. */
export async function consumeProof(scope:string,proof:string){
  const key=createHash("sha256").update(scope+":"+proof).digest("hex");
  const sql=database();
  if(sql){
    const rows=await sql`insert into proof_uses (key,expires_at) values (${key},now()+interval '10 minutes') on conflict do nothing returning key`;
    return rows.length===1;
  }
  const now=Date.now();for(const [id,expires] of used)if(expires<=now)used.delete(id);
  if(used.has(key))return false;used.set(key,now+600000);return true;
}
