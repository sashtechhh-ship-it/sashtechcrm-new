import { cn } from "@/social/lib/utils";

// Simple brand-coloured platform marks (letters, not official logos).
const P: Record<string, { bg: string; text: string; label: string }> = {
  FACEBOOK: { bg: "#1877F2", text: "f", label: "Facebook" },
  INSTAGRAM: { bg: "linear-gradient(45deg,#F58529,#DD2A7B,#8134AF)", text: "IG", label: "Instagram" },
  LINKEDIN: { bg: "#0A66C2", text: "in", label: "LinkedIn" },
  PINTEREST: { bg: "#E60023", text: "P", label: "Pinterest" },
};

export function PlatformIcon({ platform, size = 18, className }: { platform: string; size?: number; className?: string }) {
  const p = P[platform] ?? { bg: "#666", text: "?", label: platform };
  return (
    <span
      role="img"
      aria-label={p.label}
      title={p.label}
      className={cn("inline-flex shrink-0 items-center justify-center rounded font-bold leading-none text-white", className)}
      style={{ background: p.bg, width: size, height: size, fontSize: size * 0.5 }}
    >
      {p.text}
    </span>
  );
}

export function platformLabel(platform: string) {
  return P[platform]?.label ?? platform;
}

/** Account avatar with a small platform badge in the corner. */
export function AccountAvatar({ name, avatarUrl, platform, size = 32 }: { name: string; avatarUrl?: string | null; platform: string; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt="" className="h-full w-full rounded-full object-cover" referrerPolicy="no-referrer" />
      ) : (
        <span className="flex h-full w-full items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
          {name.replace(/^@/, "").slice(0, 2).toUpperCase()}
        </span>
      )}
      <PlatformIcon platform={platform} size={Math.max(12, size * 0.42)} className="absolute -bottom-0.5 -right-0.5 ring-2 ring-white" />
    </span>
  );
}
