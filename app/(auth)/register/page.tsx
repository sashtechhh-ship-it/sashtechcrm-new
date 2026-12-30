import Link from 'next/link';
// Public sign-up is closed: the Super Admin (or someone they allow) adds team
// members under Settings → Users and sends them an invitation.
export default function RegisterPage(){
 return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-zinc-950">
  <div className="w-full max-w-md rounded-2xl border bg-white p-8 text-center shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
   <h1 className="text-xl font-semibold">Accounts are created by invitation</h1>
   <p className="mt-3 text-sm text-slate-500">Ask your CRM administrator to add you. You&apos;ll receive an email to set your password.</p>
   <Link href="/login" className="mt-6 inline-flex rounded-lg bg-[#7954f7] px-4 py-2 text-sm font-semibold text-white">Go to sign in</Link>
  </div>
 </main>;
}
