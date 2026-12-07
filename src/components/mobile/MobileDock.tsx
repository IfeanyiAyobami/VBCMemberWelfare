"use client";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

export type DockItem = { key: string; label: string; icon?: string; onSelect: () => void; active?: boolean; badge?: number; disabled?: boolean };
const paths: Record<string,string> = {
 home:"M3 10 12 3l9 7v11h-6v-7H9v7H3z", people:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M20 8v6m-3-3h6",
 history:"M6 3h9l4 4v14H6zM9 11h7M9 15h7", help:"M9 8a3 3 0 1 1 4 3c-1 0-1 1-1 3M12 17h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
 plus:"M12 4v16M4 12h16", book:"M12 5c-4-3-9-2-9-2v17s5-1 9 2c4-3 9-2 9-2V3s-5-1-9 2v17", cells:"M3 10 12 3l9 7M5 9v12h14V9M10 21v-7h4v7", more:"M4 6h16M4 12h16M4 18h16", phone:"M5 3H2v4c0 8 7 15 15 15h4v-5l-5-2-2 3a15 15 0 0 1-8-8l3-2z"
};
export function CareIcon({name}:{name:string}){return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]||paths.history}/></svg>}
export function ActionSheet({open,onClose,title="What would you like to do?",children}:{open:boolean;onClose:()=>void;title?:string;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;if(!d)return;if(open&&!d.open)d.showModal();if(!open&&d.open)d.close()},[open]);
 return <dialog ref={ref} className="care-action-sheet" aria-label={title} onClose={onClose} onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose()}}><div className="care-sheet-head"><h2>{title}</h2><button type="button" aria-label="Close actions" onClick={onClose}>×</button></div><div className="care-sheet-body">{open&&children}</div></dialog>
}
/** Four labelled destinations and a centred Actions button. No role or API decisions here. */
export default function MobileDock({items,actions,label="Main navigation",className="",disabled=false}:{items:DockItem[];actions:DockItem[];label?:string;className?:string;disabled?:boolean}){
 const [open,setOpen]=useState(false);
 const tab=(item:DockItem)=><button type="button" key={item.key} disabled={disabled||item.disabled} onClick={item.onSelect} aria-current={item.active?"page":undefined}><CareIcon name={item.icon||item.key}/><span>{item.label}</span>{!!item.badge&&<b className="care-dock-badge" aria-label={`${item.badge} waiting`}>{item.badge}</b>}</button>;
 return <><nav className={`care-dock ${className}`} aria-label={label}><div className="care-dock-pill">{items.slice(0,2).map(tab)}<button type="button" className="care-dock-add" aria-label="Open quick actions" disabled={disabled} onClick={()=>setOpen(true)}><CareIcon name="plus"/><span>Actions</span></button>{items.slice(2).map(tab)}</div></nav><ActionSheet open={open} onClose={()=>setOpen(false)}><div className="care-action-list">{actions.map(a=><button type="button" key={a.key} disabled={disabled||a.disabled} onClick={()=>{setOpen(false);a.onSelect()}}><CareIcon name={a.icon||a.key}/><span>{a.label}</span></button>)}</div></ActionSheet></>;
}
