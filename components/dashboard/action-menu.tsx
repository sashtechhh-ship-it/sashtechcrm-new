'use client';
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {MoreHorizontal} from 'lucide-react';
import {placeMenu} from '@/lib/menu-position';

/** A "more actions" button whose menu floats above every container, so tables never clip it. */
export function ActionMenu({label,children,width=208}:{label:string;width?:number;children:(close:()=>void)=>ReactNode}){
 const [open,setOpen]=useState(false),[pos,setPos]=useState<{top:number;left:number;up:boolean;maxHeight:number}|null>(null);
 const button=useRef<HTMLButtonElement>(null),menu=useRef<HTMLDivElement>(null);
 const close=useCallback((focus=false)=>{setOpen(false);setPos(null);if(focus)button.current?.focus();},[]);
 const place=useCallback(()=>{
  const b=button.current?.getBoundingClientRect(),m=menu.current;
  if(!b||!m)return;
  setPos(placeMenu(b,{width:m.offsetWidth||width,height:m.scrollHeight},{width:window.innerWidth,height:window.innerHeight}));
 },[width]);
 useLayoutEffect(()=>{if(open)place();},[open,place]);
 useEffect(()=>{
  if(!open)return;
  const outside=(e:MouseEvent|TouchEvent)=>{const t=e.target as Node;if(!menu.current?.contains(t)&&!button.current?.contains(t))close();};
  const keys=(e:KeyboardEvent)=>{
   if(e.key==='Escape'){e.preventDefault();close(true);return;}
   if(e.key==='Tab'){close();return;}
   if(e.key==='ArrowDown'||e.key==='ArrowUp'||e.key==='Home'||e.key==='End'){
    const items=Array.from(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])')||[]);if(!items.length)return;
    e.preventDefault();const i=items.indexOf(document.activeElement as HTMLElement);
    const next=e.key==='Home'?0:e.key==='End'?items.length-1:e.key==='ArrowDown'?(i+1)%items.length:(i-1+items.length)%items.length;
    items[next].focus();
   }
  };
  document.addEventListener('mousedown',outside);document.addEventListener('touchstart',outside);document.addEventListener('keydown',keys);
  window.addEventListener('resize',place);window.addEventListener('scroll',place,true);
  return()=>{document.removeEventListener('mousedown',outside);document.removeEventListener('touchstart',outside);document.removeEventListener('keydown',keys);window.removeEventListener('resize',place);window.removeEventListener('scroll',place,true);};
 },[open,close,place]);
 const placed=!!pos;
 useEffect(()=>{if(open&&placed)menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus();},[open,placed]);
 return <>
  <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} className="rounded-lg p-2 hover:bg-gray-100 dark:hover:bg-zinc-800" onClick={()=>open?close():setOpen(true)}><MoreHorizontal size={17}/></button>
  {open&&typeof document!=='undefined'&&createPortal(
   <div ref={menu} role="menu" aria-label={label} style={{position:'fixed',top:pos?.top??-9999,left:pos?.left??-9999,width,maxHeight:pos?.maxHeight,visibility:pos?'visible':'hidden'}}
    className={'z-[60] overflow-y-auto rounded-xl border bg-white p-1.5 text-left text-sm shadow-lg dark:border-zinc-800 dark:bg-zinc-950 '+(pos?.up?'origin-bottom-right':'origin-top-right')}>
    {children(()=>close())}
   </div>,document.body)}
 </>;
}
