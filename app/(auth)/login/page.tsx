'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import Image from 'next/image';
import Link from 'next/link';
import { AlertCircle, ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { signIn } = useAuth();
  const router = useRouter();

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signIn(email, password);
      router.push('/mfa');
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to sign in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-12" style={{ background: 'linear-gradient(135deg, #050816 0%, #100d25 55%, #2a1b60 100%)' }}>
      <div className="pointer-events-none absolute -left-40 -top-64 h-[600px] w-[600px] rounded-full bg-white/[0.035]" />
      <div className="pointer-events-none absolute -bottom-80 -right-48 h-[650px] w-[650px] rounded-full bg-white/[0.035]" />
      <div className="relative z-10 w-full max-w-[520px]">
        <div className="mb-9 flex flex-col items-center text-center">
          <Image src="/images/sash-tech-dark-logo.png" alt="Sash Technologies" width={1372} height={365} priority className="mb-5 h-auto w-full max-w-[420px] object-contain" />
          <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">Sash Technologies CRM</h1>
          <p className="mt-2 text-sm text-white/75 sm:text-base">Manage Leads. Track Growth. Drive Results.</p>
        </div>
        <div className="rounded-[22px] border border-white/20 bg-white px-6 py-9 shadow-2xl sm:px-11 sm:py-11">
          <div className="mb-8 text-center">
            <h2 className="text-3xl font-semibold text-slate-900">Sign In</h2>
            <p className="mt-2 text-sm text-slate-500">Welcome back! Please sign in to your account.</p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-6">
            {error && <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /><span>{error}</span></div>}
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-semibold text-slate-800">Email Address</label>
              <div className="relative"><Mail className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" /><input id="email" type="email" autoComplete="email" placeholder="Enter your email" value={email} onChange={e => setEmail(e.target.value)} required disabled={loading} className="h-14 w-full rounded-xl border border-slate-200 bg-white pl-12 pr-4 text-sm text-slate-900 outline-none transition focus:border-[#7954f7] focus:ring-2 focus:ring-[#7954f7]/15 disabled:opacity-60" /></div>
            </div>
            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-semibold text-slate-800">Password</label>
              <div className="relative"><LockKeyhole className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" /><input id="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Enter your password" value={password} onChange={e => setPassword(e.target.value)} required disabled={loading} className="h-14 w-full rounded-xl border border-slate-200 bg-white pl-12 pr-12 text-sm text-slate-900 outline-none transition focus:border-[#7954f7] focus:ring-2 focus:ring-[#7954f7]/15 disabled:opacity-60" /><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-[#7954f7]">{showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button></div>
              <div className="mt-3 text-right"><Link href="/forgot-password" className="text-sm font-medium text-[#7954f7] hover:underline">Forgot password?</Link></div>
            </div>
            <button type="submit" disabled={loading} className="flex h-14 w-full items-center justify-center gap-3 rounded-xl bg-[#7954f7] text-base font-semibold text-white shadow-md transition hover:bg-[#6940e8] disabled:cursor-not-allowed disabled:opacity-60">{loading ? 'Signing In...' : <>Sign In <ArrowRight className="h-5 w-5" /></>}</button>
            {/* <div className="flex items-center gap-4"><div className="h-px flex-1 bg-slate-200" /><span className="text-sm text-slate-400">or</span><div className="h-px flex-1 bg-slate-200" /></div> */}
            {/* <p className="text-center text-sm text-slate-500">Don&apos;t have an account? <Link href="/register" className="font-semibold text-[#7954f7] hover:underline">Create an account</Link></p> */}
          </form>
        </div>
        <p className="mt-7 text-center text-xs text-white/60">© {new Date().getFullYear()} Sash Technologies. All rights reserved.</p>
      </div>
    </main>
  );
}
