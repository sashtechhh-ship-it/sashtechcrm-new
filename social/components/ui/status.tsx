import { cn } from "@/social/lib/utils";

// One place for status names and colours, used on cards, lists and calendar.
export const POST_STATUS: Record<string, { label: string; className: string; dot: string }> = {
  DRAFT: { label: "Draft", className: "bg-slate-100 text-slate-700 border-slate-200", dot: "bg-slate-400" },
  PENDING_APPROVAL: { label: "Pending approval", className: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500" },
  REJECTED: { label: "Rejected", className: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500" },
  SCHEDULED: { label: "Scheduled", className: "bg-blue-50 text-blue-700 border-blue-200", dot: "bg-blue-500" },
  PUBLISHING: { label: "Publishing", className: "bg-violet-50 text-violet-700 border-violet-200", dot: "bg-violet-500" },
  PUBLISHED: { label: "Published", className: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  PARTIALLY_PUBLISHED: { label: "Partly published", className: "bg-orange-50 text-orange-800 border-orange-200", dot: "bg-orange-500" },
  FAILED: { label: "Failed", className: "bg-red-50 text-red-700 border-red-200", dot: "bg-red-500" },
};

export const TARGET_STATUS: Record<string, { label: string; className: string }> = {
  WAITING: { label: "Waiting", className: "text-slate-600" },
  QUEUED: { label: "Queued", className: "text-blue-700" },
  PUBLISHING: { label: "Publishing…", className: "text-violet-700" },
  RETRY_WAIT: { label: "Retrying soon", className: "text-amber-700" },
  PUBLISHED: { label: "Published", className: "text-emerald-700" },
  FAILED: { label: "Failed", className: "text-red-700" },
};

export function StatusBadge({ status, simulated }: { status: string; simulated?: boolean }) {
  const s = POST_STATUS[status] ?? POST_STATUS.DRAFT;
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium", s.className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", s.dot)} aria-hidden />
      {s.label}
      {simulated && status === "PUBLISHED" ? " (simulated)" : ""}
    </span>
  );
}
