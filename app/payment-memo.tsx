"use client";
import {HelpTip} from "./help-tip";
export function PaymentMemo({type,value,setType,setValue,disabled}:{type:string;value:string;setType:(v:string)=>void;setValue:(v:string)=>void;disabled:boolean}){
 return <details className="recipient-tools" open={type!=="none"?true:undefined}><summary>Memo (optional)</summary><div className="form"><label>Memo type <HelpTip label="About memos">Some exchanges require a memo to credit your account. Use the exact code they provide.</HelpTip></label><select className="input" aria-label="Memo type" disabled={disabled} value={type} onChange={e=>{setType(e.target.value);setValue("");}}><option value="none">None</option><option value="text">Text</option><option value="id">ID</option></select>{type!=="none"&&<input className="input" aria-label="Transaction memo" disabled={disabled} value={value} onChange={e=>setValue(e.target.value)} inputMode={type==="id"?"numeric":"text"} placeholder="Memo"/>}</div></details>;
}
