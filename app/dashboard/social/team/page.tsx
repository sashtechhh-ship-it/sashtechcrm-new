import { prisma } from "@/social/lib/db";
import { requirePageUser } from "@/social/lib/session";
import { assignableRoles, canAssignBrand, canManageUser, canSeeUser, canViewTeam } from "@/social/lib/permissions";
import { EmptyState, PageHeader } from "@/social/components/ui/card";
import { TeamManager } from "@/social/components/team/team-manager";

export const metadata = { title: "Team" };

export default async function TeamPage() {
  const actor = await requirePageUser();
  if (!canViewTeam(actor)) return (<><PageHeader title="Team" /><EmptyState title="No access">Only Admins and Managers manage the team.</EmptyState></>);
  const [users, brands] = await Promise.all([
    prisma.user.findMany({ include: { brands: true }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    prisma.brand.findMany({ where: { archived: false }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  const visible = users
    .map((u) => ({ ...u, brandIds: u.brands.map((b) => b.brandId) }))
    .filter((u) => canSeeUser(actor, u));
  return (
    <>
      <PageHeader title="Team" description={actor.role === "ADMIN" ? "Everyone who can use the tool." : "People in the brands you manage. You can add and manage Editors and Viewers."} />
      <TeamManager
        roles={assignableRoles(actor)}
        assignableBrands={brands.filter((b) => canAssignBrand(actor, b.id))}
        allBrands={brands}
        users={visible.map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          active: u.active,
          brandIds: u.brandIds,
          lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
          isMe: u.id === actor.id,
          canManage: canManageUser(actor, u),
        }))}
      />
    </>
  );
}
