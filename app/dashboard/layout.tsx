'use client';
import {useEffect,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {useAuth} from '@/lib/auth-context';
import {DashboardNav} from '@/components/dashboard/nav';
import {DashboardProvider} from '@/components/dashboard/dashboard-context';
import './dashboard.css';
import {supabase} from '@/lib/supabase';
import {useState} from 'react';
export default function DashboardLayout({children}:{children:ReactNode}){
 const [verified,setVerified]=useState(false);
 const [mfaError,setMfaError]=useState('');
 const {user,loading}=useAuth();const router=useRouter();
 useEffect(()=>{if(!loading&&!user)router.replace('/login');},[user,loading,router]);
 useEffect(()=>{let active=true;setVerified(false);setMfaError('');if(user){supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({data,error})=>{if(!active)return;if(error){setMfaError('Unable to verify your security session. Reload to retry.');return;}if(data.currentLevel!=='aal2')router.replace('/mfa');else setVerified(true);});}return()=>{active=false;};},[user,router]);
 if(mfaError)return <p role="alert">{mfaError}</p>;
 if(loading||!!user&&!verified)return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground" role="status">Loading your workspace...</div>;
 if(!user)return null;
 return <DashboardProvider><DashboardNav>{children}</DashboardNav></DashboardProvider>;
}
