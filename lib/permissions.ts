// One definition of CRM access, shared by the screens and the server.
// The database enforces the same rules (see the Phase 1 migration); these
// helpers decide what to show and validate changes before they are saved.

export const MODULES = {
  overview: { label: 'Overview dashboard', help: 'Daily numbers for the websites they can see.', actions: ['view'] },
  leads: { label: 'Leads', help: 'Website form and call leads.', actions: ['view', 'create', 'edit', 'delete', 'assign', 'export'] },
  customers: { label: 'Customers', help: 'Existing clients, their projects and work notes. Who they see follows their lead access.', actions: ['view', 'create', 'edit', 'delete'] },
  meetings: { label: 'Meetings', help: 'Meeting bookings and booking pages.', actions: ['view', 'manage'] },
  websites: { label: 'Websites', help: 'Settings: websites, integrations and API keys.', actions: ['view', 'manage'] },
  users: { label: 'Users & access', help: 'Settings: team members and their access.', actions: ['view', 'manage'] },
  social: { label: 'Social Posting', help: 'Open Social Posting (its own Team page decides the rest).', actions: ['access'] },
  activity: { label: 'Activity log', help: 'History of lead and website events.', actions: ['view'] },
  attendance: { label: 'Attendance', help: 'Clock in/out and review staff attendance.', actions: ['view', 'manage'] },
} as const;

export type ModuleKey = keyof typeof MODULES;
export type Action = 'view' | 'create' | 'edit' | 'delete' | 'assign' | 'export' | 'manage' | 'access';
export const ACTION_LABELS: Record<Action, string> = {
  view: 'View', create: 'Create', edit: 'Edit', delete: 'Delete', assign: 'Assign', export: 'Export', manage: 'Manage', access: 'Open',
};

export type LeadScope = { scope: 'all' | 'team' | 'own'; unassigned: boolean; tags: string[] };
/** How wide each lead scope is: own < team (own + the teams they manage) < all. */
export const SCOPE_RANK: Record<LeadScope['scope'], number> = { own: 0, team: 1, all: 2 };
export type Permissions = {
  sites: 'all' | 'selected';
  leads: LeadScope;
  modules: Partial<Record<ModuleKey, Action[]>>;
};

export const ROLES = {
  admin: 'Admin',
  manager: 'Sales Manager',
  sales: 'Sales Executive',
  support: 'Support Agent',
  custom: 'Custom',
  user: 'Former client (no access)',
} as const;
export type Role = keyof typeof ROLES;
export const STAFF_ROLES: Exclude<Role, 'user'>[] = ['admin', 'manager', 'sales', 'support', 'custom'];

export type Profile = {
  id: string;
  email: string;
  full_name?: string | null;
  role: Role;
  status: 'active' | 'suspended';
  is_super_admin: boolean;
  permissions: Permissions;
  phone?: string | null;
  job_title?: string | null;
  created_at?: string;
};

export function emptyPermissions(): Permissions {
  return { sites: 'selected', leads: { scope: 'own', unassigned: false, tags: [] }, modules: {} };
}

export function fullPermissions(): Permissions {
  const modules: Permissions['modules'] = {};
  for (const key of Object.keys(MODULES) as ModuleKey[]) modules[key] = [...MODULES[key].actions] as Action[];
  return { sites: 'all', leads: { scope: 'all', unassigned: true, tags: [] }, modules };
}

/** Starting points. Every switch can still be changed one by one. */
export const TEMPLATES: { key: string; role: Exclude<Role, 'user'>; label: string; description: string; permissions: () => Permissions }[] = [
  { key: 'admin', role: 'admin', label: 'Admin', description: 'Everything, all websites. Only the Super Admin can create Admins.', permissions: fullPermissions },
  {
    key: 'manager', role: 'manager', label: 'Sales Manager', description: 'All leads on chosen websites; can assign leads to the team.',
    permissions: () => ({ sites: 'selected', leads: { scope: 'all', unassigned: true, tags: [] }, modules: { overview: ['view'], leads: ['view', 'create', 'edit', 'assign', 'export'], customers: ['view', 'create', 'edit'], meetings: ['view'], activity: ['view'], attendance: ['view', 'manage'] } }),
  },
  {
    key: 'sales', role: 'sales', label: 'Sales Executive', description: 'Only leads assigned to them, on chosen websites.',
    permissions: () => ({ sites: 'selected', leads: { scope: 'own', unassigned: false, tags: [] }, modules: { overview: ['view'], leads: ['view', 'create', 'edit'], customers: ['view', 'edit'], attendance: ['view'] } }),
  },
  {
    key: 'support', role: 'support', label: 'Support Agent', description: 'Their own and unassigned leads; can see meetings.',
    permissions: () => ({ sites: 'selected', leads: { scope: 'own', unassigned: true, tags: [] }, modules: { overview: ['view'], leads: ['view', 'edit'], meetings: ['view'] } }),
  },
  {
    key: 'reporting', role: 'custom', label: 'Reporting Manager', description: 'Views numbers and leads; cannot change anything.',
    permissions: () => ({ sites: 'selected', leads: { scope: 'all', unassigned: true, tags: [] }, modules: { overview: ['view'], leads: ['view'], customers: ['view'], activity: ['view'] } }),
  },
  { key: 'custom', role: 'custom', label: 'Custom', description: 'Start from nothing and switch on what they need.', permissions: emptyPermissions },
];

/** Cleans permissions from any source (database or request body). */
export function normalizePermissions(input: unknown): Permissions {
  const raw = (input && typeof input === 'object' && !Array.isArray(input) ? input : {}) as Record<string, any>;
  const modules: Permissions['modules'] = {};
  const rawModules = raw.modules && typeof raw.modules === 'object' ? raw.modules : {};
  for (const key of Object.keys(MODULES) as ModuleKey[]) {
    const allowed = MODULES[key].actions as readonly string[];
    const list = Array.isArray(rawModules[key]) ? rawModules[key] : [];
    const actions = allowed.filter(a => list.includes(a)) as Action[];
    if (actions.length) {
      // Any action in a module implies seeing it.
      if (!actions.includes('view') && allowed.includes('view')) actions.unshift('view');
      modules[key] = actions;
    }
  }
  const leads = raw.leads && typeof raw.leads === 'object' ? raw.leads : {};
  const tags: string[] = Array.isArray(leads.tags) ? leads.tags : [];
  return {
    sites: raw.sites === 'all' ? 'all' : 'selected',
    leads: {
      scope: leads.scope === 'all' ? 'all' : leads.scope === 'team' ? 'team' : 'own',
      unassigned: leads.unassigned === true,
      tags: Array.from(new Set(tags.filter(t => typeof t === 'string').map(t => t.trim()).filter(Boolean).map(t => t.slice(0, 40)))).slice(0, 20),
    },
    modules,
  };
}

type Who = Pick<Profile, 'is_super_admin' | 'status' | 'role' | 'permissions'> | null | undefined;

export function can(who: Who, module: ModuleKey, action: Action = 'view'): boolean {
  if (!who || who.status !== 'active') return false;
  if (who.is_super_admin) return true;
  if (who.role === 'user') return false;
  return !!who.permissions?.modules?.[module]?.includes(action);
}

export function roleLabel(p: Pick<Profile, 'role' | 'is_super_admin'>) {
  return p.is_super_admin ? 'Super Admin' : ROLES[p.role] || 'Custom';
}

/**
 * Can `actor` give `next` (with these websites) to someone? Non-Super-Admins can
 * only hand out access they have themselves. Returns a problem or null.
 */
export function grantProblem(
  actor: { profile: Profile; siteIds: string[] },
  next: { permissions: Permissions; siteIds: string[] },
): string | null {
  if (actor.profile.is_super_admin) return null;
  const mine = actor.profile.permissions;
  for (const [module, actions] of Object.entries(next.permissions.modules) as [ModuleKey, Action[]][]) {
    for (const action of actions) {
      if (!mine.modules?.[module]?.includes(action)) return `You can't give "${MODULES[module].label}: ${ACTION_LABELS[action]}" because you don't have it yourself.`;
    }
  }
  if (mine.sites !== 'all') {
    if (next.permissions.sites === 'all') return "You can't give access to all websites because you don't have it yourself.";
    const outside = next.siteIds.filter(id => !actor.siteIds.includes(id));
    if (outside.length) return "You can only give access to websites you can see yourself.";
  }
  if (mine.leads.scope !== 'all') {
    if (next.permissions.leads.scope === 'all') return "You can't give access to all leads because you don't have it yourself.";
    if (SCOPE_RANK[next.permissions.leads.scope] > SCOPE_RANK[mine.leads.scope]) return "You can't give access to team leads because you don't have it yourself.";
    if (next.permissions.leads.unassigned && !mine.leads.unassigned) return "You can't give access to unassigned leads because you don't have it yourself.";
    const myTags = mine.leads.tags.map(t => t.toLowerCase());
    if (next.permissions.leads.tags.some(t => !myTags.includes(t.toLowerCase()))) return 'You can only give lead tags you have yourself.';
  }
  return null;
}

/** Plain-language summary of what someone can do, for the review step. */
export function describeAccess(p: Permissions, siteNames: string[], superAdmin = false): string[] {
  if (superAdmin) return ['Everything, on every website. Cannot be restricted.'];
  const lines: string[] = [];
  lines.push(p.sites === 'all' ? 'Websites: all websites (including new ones)' : siteNames.length ? `Websites: ${siteNames.join(', ')}` : 'Websites: none yet');
  for (const key of Object.keys(MODULES) as ModuleKey[]) {
    const actions = p.modules[key];
    if (actions?.length) lines.push(`${MODULES[key].label}: ${actions.map(a => ACTION_LABELS[a]).join(', ')}`);
  }
  if (p.modules.leads?.length) {
    if (p.leads.scope === 'all') lines.push('Lead visibility: all leads on their websites');
    else {
      const parts = [p.leads.scope === 'team' ? 'leads assigned to them or to the teams they manage' : 'leads assigned to them'];
      if (p.leads.unassigned) parts.push('unassigned leads');
      if (p.leads.tags.length) parts.push(`leads tagged ${p.leads.tags.join(', ')}`);
      lines.push(`Lead visibility: ${parts.join(' + ')}`);
    }
  }
  if (lines.length === 1) lines.push('No modules switched on: they can sign in but see nothing.');
  return lines;
}

export const LEAD_STATUSES = [
  { key: 'new', label: 'New' },
  { key: 'contacted', label: 'Contacted' },
  { key: 'qualified', label: 'Qualified' },
  { key: 'proposal', label: 'Proposal sent' },
  { key: 'negotiation', label: 'Negotiation' },
  { key: 'won', label: 'Converted' },
  { key: 'lost', label: 'Lost' },
  { key: 'archived', label: 'Archived' },
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number]['key'];
export const statusLabel = (s: string) => LEAD_STATUSES.find(x => x.key === s)?.label || 'New';
export const CLOSED_STATUSES: LeadStatus[] = ['won', 'lost', 'archived'];

/** Builds a Profile from a database row (missing fields mean no access). */
export function toProfile(row: any): Profile | null {
  if (!row) return null;
  return { ...row, is_super_admin: row.is_super_admin === true, status: row.status === 'active' ? 'active' : 'suspended', permissions: normalizePermissions(row.permissions) } as Profile;
}
export const PROFILE_FIELDS = 'id,email,full_name,role,status,is_super_admin,permissions';
