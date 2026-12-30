'use client';

import React, { useState } from 'react';
import { 
  Lock, 
  ShieldCheck, 
  AlertCircle, 
  CheckCircle2, 
  Key, 
  Eye, 
  EyeOff,
  ArrowLeft
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import Link from 'next/link';

const Card = ({ children, className = "" }: { children?: React.ReactNode, className?: string }) => (
  <div
    className={`
      bg-white dark:bg-zinc-950
      rounded-2xl
      shadow-sm dark:shadow-black/20
      border border-slate-200 dark:border-slate-700
      overflow-hidden
      transition-colors duration-300
      ${className}
    `}
  >
    {children}
  </div>
);


export default function ResetPassword() {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | null }>({ text: '', type: null });

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage({ text: '', type: null });

    if (newPassword !== confirmPassword) {
      setMessage({ text: 'Passwords do not match.', type: 'error' });
      return;
    }

    if (newPassword.length < 6) {
      setMessage({ text: 'Password must be at least 6 characters.', type: 'error' });
      return;
    }

    setLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword
      });

      if (error) throw error;

      setMessage({ text: 'Your password has been updated successfully.', type: 'success' });
      setNewPassword('');
      setConfirmPassword('');
    } catch (err: any) {
      setMessage({ text: err.message || 'Failed to update password.', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
  <header className="space-y-2">
    <Link
      href="/"
      className="inline-flex items-center text-sm font-semibold text-slate-500 hover:text-[#7954f7] dark:text-slate-400 dark:hover:text-[#7954f7] transition-colors mb-2"
    >
      <ArrowLeft className="h-4 w-4 mr-1" />
      Back to Dashboard
    </Link>

    <div className="flex items-center space-x-3">
      <div className="p-3 bg-[#7954f7] dark:bg-[#7954f7] rounded-2xl text-white shadow-lg shadow-indigo-100 dark:shadow-black/30">
        <Lock className="h-6 w-6" />
      </div>
      <div>
        <h1 className="text-3xl font-semibold text-slate-900 dark:text-white tracking-tight">
          Account Security
        </h1>
        <p className="text-slate-500 dark:text-slate-400 font-medium">
          Update your login credentials securely
        </p>
      </div>
    </div>
  </header>

  <Card className="shadow-xl shadow-slate-200/50 dark:shadow-black/20">
    <div className="p-8">
      <div className="flex items-center space-x-2 mb-8 p-4 bg-amber-50 dark:bg-amber-900/20 rounded-2xl border border-amber-100 dark:border-amber-700">
        <ShieldCheck className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
        <p className="text-sm text-amber-800 dark:text-amber-300 font-medium">
          You are currently logged in. You can change your password directly without entering your old one.
        </p>
      </div>

      <form onSubmit={handleUpdatePassword} className="space-y-6">
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-widest block ml-1">
              New Password
            </label>
            <div className="relative">
              <Key className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 dark:text-slate-500" />
              <input
                type={showPassword ? "text" : "password"}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                placeholder="Enter at least 6 characters"
                className="w-full pl-12 pr-12 py-3.5 bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-2xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#7954f7] focus:bg-white dark:focus:bg-zinc-800 outline-none transition-all font-medium"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-300 hover:text-[#7954f7] dark:hover:text-[#7954f7] transition-colors"
              >
                {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-widest block ml-1">
              Confirm New Password
            </label>
            <div className="relative">
              <ShieldCheck className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-400 dark:text-slate-500" />
              <input
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                placeholder="Verify your new password"
                className="w-full pl-12 pr-4 py-3.5 bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-2xl text-sm text-slate-900 dark:text-white focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#7954f7] focus:bg-white dark:focus:bg-zinc-800 outline-none transition-all font-medium"
              />
            </div>
          </div>
        </div>

        {message.text && (
          <div
            className={`p-4 rounded-2xl flex items-center space-x-3 border animate-in slide-in-from-top-2 duration-300 ${
              message.type === "success"
                ? "bg-emerald-50 text-emerald-700 border-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-700"
                : "bg-red-50 text-red-700 border-red-100 dark:bg-red-900/20 dark:text-red-400 dark:border-red-700"
            }`}
          >
            {message.type === "success" ? (
              <CheckCircle2 className="h-5 w-5 shrink-0" />
            ) : (
              <AlertCircle className="h-5 w-5 shrink-0" />
            )}
            <span className="font-semibold text-sm">{message.text}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-4 bg-[#7954f7] dark:bg-[#7954f7] hover:bg-transparent hover:text-black dark:hover:bg-[#7954f7]/90 text-white rounded-2xl font-semibold transition-all shadow-lg shadow-indigo-100 dark:shadow-black/30 disabled:opacity-50 flex items-center justify-center space-x-2"
        >
          {loading ? (
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
          ) : (
            <>
              <Lock className="h-5 w-5" />
              <span>Update Credentials</span>
            </>
          )}
        </button>
      </form>
    </div>
  </Card>

  {/* <div className="text-center">
    <p className="text-slate-400 dark:text-slate-400 text-sm font-medium">
      Need help? Contact system administration or{" "}
      <Link
        href="/forgot-password"
        title="Use recovery flow"
        className="text-[#7954f7] dark:text-violet-300 hover:underline"
      >
        request a recovery link
      </Link>
    </p>
  </div> */}
</div>

  );
}
