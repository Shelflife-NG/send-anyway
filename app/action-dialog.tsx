"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "@phosphor-icons/react";

/** Secondary tasks stay off the primary form. Native dialog makes the rest inert. */
export function ActionDialog({title,open,onClose,children}:{title:string;open:boolean;onClose:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const dialog=ref.current;if(!open||!dialog)return;const previous=document.activeElement as HTMLElement|null;dialog.showModal();return()=>{if(dialog.open)dialog.close();if(previous?.isConnected)previous.focus();};},[open]);
  if(!open||typeof document==="undefined")return null;
  return createPortal(<dialog ref={ref} className="action-dialog" aria-label={title} onCancel={e=>{e.preventDefault();onClose();}}>
    <header className="action-dialog-heading"><h2>{title}</h2><button type="button" className="icon-action" aria-label="Close" onClick={onClose}><X size={22}/></button></header>
    <div className="action-dialog-body">{children}</div>
  </dialog>,document.body);
}
export function ChoiceDialog({title,open,onClose,value,options,onChange}:{title:string;open:boolean;onClose:()=>void;value:string;options:readonly (readonly [string,string])[];onChange:(value:string)=>void}){
 return <ActionDialog title={title} open={open} onClose={onClose}><div className="choice-list">{options.map(([id,label])=><button className="choice-row" type="button" key={id} aria-pressed={value===id} onClick={()=>{onChange(id);onClose();}}><span>{label}</span>{value===id&&<span aria-hidden="true">✓</span>}</button>)}</div></ActionDialog>;
}
