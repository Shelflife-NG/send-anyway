"use client";
import { useId, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Info } from "@phosphor-icons/react";

export function HelpTip({ label, children }: { label: string; children: React.ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLSpanElement>(null);
  const [open,setOpen] = useState(false);
  const [position,setPosition]=useState<{left:number;top:number;visibility:"hidden"|"visible"}>({left:12,top:12,visibility:"hidden"});
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{
      const trigger=ref.current?.getBoundingClientRect(), tip=panel.current?.getBoundingClientRect();
      if(!trigger||!tip)return;
      const view=window.visualViewport;
      const x=view?.offsetLeft||0,y=view?.offsetTop||0,w=view?.width||window.innerWidth,h=view?.height||window.innerHeight;
      if(trigger.bottom<y||trigger.top>y+h){setOpen(false);return;}
      const left=Math.max(x+12,Math.min(trigger.left+(trigger.width-tip.width)/2,x+w-tip.width-12));
      const top=Math.max(y+12,Math.min(trigger.bottom+6+tip.height>y+h-12?trigger.top-tip.height-6:trigger.bottom+6,y+h-tip.height-12));
      setPosition({left,top,visibility:"visible"});
    };
    place();
    window.addEventListener("resize",place);window.addEventListener("scroll",place,true);
    window.visualViewport?.addEventListener("resize",place);window.visualViewport?.addEventListener("scroll",place);
    return ()=>{window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true);window.visualViewport?.removeEventListener("resize",place);window.visualViewport?.removeEventListener("scroll",place);};
  },[open]);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!ref.current?.contains(event.target as Node)&&!panel.current?.contains(event.target as Node)) setOpen(false); };
    const key = (event: KeyboardEvent) => { if (event.key === "Escape") {setOpen(false);ref.current?.focus();} };
    document.addEventListener("pointerdown",close); document.addEventListener("keydown",key);
    return () => { document.removeEventListener("pointerdown",close); document.removeEventListener("keydown",key); };
  },[open]);
  return <span className="help-tip"><button ref={ref} type="button" aria-label={label} aria-expanded={open} aria-controls={open?id:undefined} onClick={()=>{setPosition({left:12,top:12,visibility:"hidden"});setOpen(v=>!v);}}><Info size={18} weight="regular"/></button>{open && createPortal(<span ref={panel} className="help-popover help-popover-portal" style={position} id={id} role="note">{children}</span>,document.body)}</span>;
}
