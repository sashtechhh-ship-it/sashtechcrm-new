"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, UserPlus, Users } from "lucide-react";
import { Button } from "@/social/components/ui/button";
import { Badge, EmptyState, Alert } from "@/social/components/ui/card";
import { Dialog, DialogContent } from "@/social/components/ui/dialog";
import { Field, Input, Select } from "@/social/components/ui/input";
import { createUser, setUserActive, updateUser } from "@/social/actions/users";
import { useAction } from "@/social/components/app/use-action";

type Role = "ADMIN" | "MANAGER" | "EDITOR" | "VIEWER";
type U = { id: string; name: string; email: string; role: Role; active: boolean; brandIds: string[]; lastLoginAt: string | null; isMe: boolean; canManage: boolean };
type B = { id: string; name: string };
const ROLE: Record<Role, { label: string; help: string }> = {
  ADMIN: { label: "Admin", help: "Everything, all brands." },
  MANAGER: { label: "Manager", help: "Runs assigned brands: accounts, approvals, Editors/Viewers." },
  EDITOR: { label: "Editor", help: "Writes posts and submits them for approval." },
  VIEWER: { label: "Viewer", help: "Read-only calendar and posts." },
};

export function TeamManager({ users, roles, assignableBrands, allBrands }: { users: U[]; roles: Role[]; assignableBrands: B[]; allBrands: B[] }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [editing, setEditing] = useState<U | "new" | null>(null);
  const brandName = (id: string) => allBrands.find((b) => b.id === id)?.name ?? "archived brand";

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button onClick={() => setEditing("new")}><UserPlus /> Add person</Button>
      </div>
      {users.length === 0 ? (
        <EmptyState icon={<Users />} title="No team members yet" />
      ) : (
        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="border-b bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className="p-3 font-medium">Person</th><th className="p-3 font-medium">Role</th><th className="p-3 font-medium">Brands</th><th className="p-3 font-medium">Status</th><th className="p-3 font-medium"><span className="sr-only">Actions</span></th></tr>
            </thead>
            <tbody className="divide-y">
              {users.map((u) => (
                <tr key={u.id} className={u.active ? "" : "opacity-60"}>
                  <td className="p-3"><p className="font-medium">{u.name}{u.isMe && " (you)"}</p><p className="text-xs text-muted-foreground">{u.email}</p></td>
                  <td className="p-3">{ROLE[u.role].label}</td>
                  <td className="p-3 text-xs">{u.role === "ADMIN" ? "All brands" : u.brandIds.map(brandName).join(", ") || "—"}</td>
                  <td className="p-3">
                    {u.active ? <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">Active</Badge> : <Badge className="text-muted-foreground">Deactivated</Badge>}
                    <p className="mt-1 text-xs text-muted-foreground">{u.lastLoginAt ? `Last login ${new Date(u.lastLoginAt).toLocaleDateString()}` : "Never logged in"}</p>
                  </td>
                  <td className="p-3">
                    {u.canManage && (
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button size="sm" variant="ghost" onClick={() => setEditing(u)}><Pencil /> Edit</Button>
                        <Button size="sm" variant="ghost" disabled={pending} className={u.active ? "text-red-700" : ""} onClick={() => (u.active ? confirm(`Deactivate ${u.email}? They won't be able to log in.`) : true) && run(() => setUserActive({ userId: u.id, active: !u.active }), { success: u.active ? "User deactivated." : "User reactivated.", onSuccess: () => router.refresh() })}>
                          {u.active ? "Deactivate" : "Reactivate"}
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && (
          <UserForm
            key={editing === "new" ? "new" : editing.id}
            user={editing === "new" ? null : editing}
            roles={editing !== "new" && !roles.includes(editing.role) ? [editing.role, ...roles] : roles}
            brands={assignableBrands}
            onDone={() => {
              setEditing(null);
              router.refresh();
            }}
          />
        )}
      </Dialog>

    </div>
  );
}

function UserForm({ user, roles, brands, onDone }: { user: U | null; roles: Role[]; brands: B[]; onDone: () => void }) {
  const { run, pending } = useAction();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [role, setRole] = useState<Role>(user?.role ?? (roles.includes("EDITOR") ? "EDITOR" : roles[0]));
  const [brandIds, setBrandIds] = useState<string[]>(user?.brandIds ?? []);
  const [error, setError] = useState("");

  function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (user) run(() => updateUser({ userId: user.id, name, role, brandIds }), { success: "Saved.", onSuccess: () => onDone(), onError: setError });
    else run(() => createUser({ name, email, role, brandIds }), { success: "Added. They can now open Social Posting from the CRM.", onSuccess: () => onDone(), onError: setError });
  }

  return (
    <DialogContent title={user ? `Edit ${user.name}` : "Add a person"} description={user ? undefined : "They open Social Posting from the CRM menu with their normal CRM login. Use the same email address as their CRM account (create it on the CRM Users page first if needed)."}>
      <form onSubmit={save} className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Name" htmlFor="u-name"><Input id="u-name" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        {!user && <Field label="CRM login email" htmlFor="u-email"><Input id="u-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>}
        <Field label="Role" htmlFor="u-role" hint={ROLE[role].help}>
          <Select id="u-role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {roles.map((r) => <option key={r} value={r}>{ROLE[r].label}</option>)}
          </Select>
        </Field>
        {role !== "ADMIN" && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Brands</legend>
            {brands.length === 0 ? <p className="text-xs text-muted-foreground">No brands you can assign.</p> : (
              <div className="grid max-h-48 gap-1.5 overflow-y-auto sm:grid-cols-2">
                {brands.map((b) => (
                  <label key={b.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={brandIds.includes(b.id)} onChange={(e) => setBrandIds((s) => (e.target.checked ? [...s, b.id] : s.filter((x) => x !== b.id)))} />
                    {b.name}
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}
        <div className="flex justify-end gap-2"><Button type="submit" loading={pending}>{user ? "Save" : "Create person"}</Button></div>
      </form>
    </DialogContent>
  );
}
