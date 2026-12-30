'use client';
import {Moon,Sun} from 'lucide-react';
import {useTheme} from 'next-themes';
import {useEffect,useState} from 'react';
export function ThemeToggle(){
 const {resolvedTheme,setTheme}=useTheme();
 const [mounted,setMounted]=useState(false);
 useEffect(()=>setMounted(true),[]);
 const dark=mounted&&resolvedTheme==='dark';
 return <button type="button" onClick={()=>setTheme(dark?'light':'dark')} className="rounded-lg p-2 text-gray-700 transition-colors hover:bg-gray-100 dark:text-zinc-100 dark:hover:bg-zinc-800" aria-label={dark?'Switch to light mode':'Switch to dark mode'} title={dark?'Switch to light mode':'Switch to dark mode'}>{dark?<Sun className="h-5 w-5"/>:<Moon className="h-5 w-5"/>}</button>;
}
