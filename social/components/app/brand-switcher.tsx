"use client";

import { useRouter } from "next/navigation";
import { Check, ChevronsUpDown, Layers } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/social/components/ui/dropdown";
import { setActiveBrand } from "@/social/actions/brands";
import { useAction } from "./use-action";

export type BrandOption = { id: string; name: string; logoUrl: string | null; timezone: string };

export function BrandLogo({ brand, size = 24 }: { brand: { name: string; logoUrl: string | null }; size?: number }) {
  return brand.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={brand.logoUrl} alt="" className="shrink-0 rounded object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded bg-rose-100 text-[11px] font-bold text-rose-700" style={{ width: size, height: size }}>
      {brand.name.slice(0, 2).toUpperCase()}
    </span>
  );
}

export function BrandSwitcher({ brands, activeBrandId, isAdmin }: { brands: BrandOption[]; activeBrandId: string | null; isAdmin: boolean }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const active = brands.find((b) => b.id === activeBrandId);
  const pick = (id: string) => run(() => setActiveBrand(id), { onSuccess: () => router.refresh() });

  if (brands.length === 0) return <span className="text-sm text-muted-foreground">No brands yet</span>;
  return (
    <Menu>
      <MenuTrigger
        className="flex max-w-[60vw] items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        disabled={pending}
        aria-label="Switch brand"
      >
        {activeBrandId === "all" ? <Layers className="h-4 w-4" /> : active && <BrandLogo brand={active} size={20} />}
        <span className="truncate">{activeBrandId === "all" ? "All brands" : active?.name ?? "Choose brand"}</span>
        <ChevronsUpDown className="h-3.5 w-3.5 opacity-60" />
      </MenuTrigger>
      <MenuContent align="start" className="max-h-[70vh] overflow-y-auto">
        <MenuLabel>Switch brand</MenuLabel>
        {isAdmin && (
          <>
            <MenuItem onSelect={() => pick("all")}>
              <Layers className="h-4 w-4" /> All brands {activeBrandId === "all" && <Check className="ml-auto h-4 w-4" />}
            </MenuItem>
            <MenuSeparator />
          </>
        )}
        {brands.map((b) => (
          <MenuItem key={b.id} onSelect={() => pick(b.id)}>
            <BrandLogo brand={b} size={20} />
            <span className="truncate">{b.name}</span>
            {b.id === activeBrandId && <Check className="ml-auto h-4 w-4" />}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
