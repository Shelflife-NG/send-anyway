"use client";
import {useState} from "react";
import {ActionDialog} from "./action-dialog";
export function PaymentMemo({type,value,setType,setValue,disabled}:{type:string;value:string;setType:(v:string)=>void;setValue:(v:string)=>void;disabled:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className="btn-ghost compact-action" disabled={disabled} onClick={()=>setOpen(true)}>{type==="none"?"Add memo (optional)":"Edit memo"}</button>
 <ActionDialog title="Transaction memo" open={open&&!disabled} onClose={()=>setOpen(false)}>
 <div className="field-heading"><label>Memo type</label></div>
 <div className="seg" role="group" aria-label="Memo type">{[["none","None"],["text","Text"],["id","ID"]].map(([id,name])=><button type="button" key={id} aria-pressed={type===id} className={type===id?"on":""} onClick={()=>{setType(id);setValue("");}}>{name}</button>)}</div>
 {type!=="none"&&<input className="input" aria-label="Transaction memo" value={value} onChange={e=>setValue(e.target.value)} inputMode={type==="id"?"numeric":"text"} placeholder="Memo"/>}
 <button type="button" className="btn" onClick={()=>setOpen(false)}>Done</button>
 </ActionDialog></>;
}
