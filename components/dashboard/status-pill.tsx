'use client';
import {statusLabel} from '@/lib/permissions';

export function StatusPill({status}:{status:string}){
 const tone:Record<string,string>={new:'!bg-blue-50 !text-blue-700',contacted:'!bg-sky-50 !text-sky-700',qualified:'!bg-violet-50 !text-violet-700',proposal:'!bg-amber-50 !text-amber-800',negotiation:'!bg-orange-50 !text-orange-700',won:'!bg-emerald-50 !text-emerald-700',lost:'!bg-gray-100 !text-gray-500',archived:'!bg-gray-100 !text-gray-400'};
 return <span className={'crm-chip '+(tone[status]||'')}>{statusLabel(status)}</span>;
}
