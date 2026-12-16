/**
 * Canonical administrator permission catalogue.
 *
 * Roles remain the existing strings on `User.role` (SUPER_ADMIN, ADMIN,
 * ADVOCATE). SUPER_ADMIN implicitly holds every permission; an ADMIN only
 * receives the permissions explicitly stored on their account. This avoids a
 * second, parallel role system while still supporting fine-grained grants.
 */
export const ADMIN_PERMISSIONS = [
  { key: 'dashboard.view', label: 'View dashboard', group: 'Overview' },
  { key: 'templates.view', label: 'View templates', group: 'Templates' },
  { key: 'templates.manage', label: 'Create / edit templates', group: 'Templates' },
  { key: 'templates.moderate', label: 'Approve / reject uploaded templates', group: 'Templates' },
  { key: 'payments.view', label: 'View payments', group: 'Finance' },
  { key: 'payments.manage', label: 'Reconcile payments', group: 'Finance' },
  { key: 'revenue.view', label: 'View revenue reports', group: 'Finance' },
  { key: 'refunds.view', label: 'View refund requests', group: 'Finance' },
  { key: 'refunds.review', label: 'Review refund requests', group: 'Finance' },
  { key: 'refunds.approve', label: 'Approve and issue refunds', group: 'Finance' },
  { key: 'advocates.view', label: 'View advocate accounts', group: 'People' },
  { key: 'advocates.manage', label: 'Suspend / reactivate advocates', group: 'People' },
  { key: 'admins.manage', label: 'Manage administrator accounts', group: 'People' },
  { key: 'settings.view', label: 'View platform settings', group: 'Administration' },
  { key: 'settings.manage', label: 'Change platform pricing / settings', group: 'Administration' },
  { key: 'system.view', label: 'View system health', group: 'Administration' },
  { key: 'security.view', label: 'View security summary', group: 'Administration' },
  { key: 'audit.view', label: 'View audit logs', group: 'Administration' },
  { key: 'documents.view', label: 'View administrative document metadata', group: 'Documents' },
  { key: 'documents.manage', label: 'Archive document working copies', group: 'Documents' },
] as const;

export type AdminPermissionKey = (typeof ADMIN_PERMISSIONS)[number]['key'];

export const ALL_ADMIN_PERMISSION_KEYS: string[] = ADMIN_PERMISSIONS.map((p) => p.key);

/** Permissions that must never be delegated to a non-SUPER_ADMIN. */
export const SUPER_ADMIN_ONLY_PERMISSIONS = new Set<string>([
  'refunds.approve',
  'settings.manage',
  'admins.manage',
]);

export function isSuperAdmin(user: any): boolean {
  return String(user?.role || '').toUpperCase() === 'SUPER_ADMIN';
}

export function isAdminRole(user: any): boolean {
  const role = String(user?.role || '').toUpperCase();
  return role === 'SUPER_ADMIN' || role === 'ADMIN';
}

export function normalizePermissions(raw: unknown): string[] {
  let source: any = raw;
  if (typeof raw === 'string') {
    try {
      source = JSON.parse(raw || '[]');
    } catch {
      source = [];
    }
  }
  if (!Array.isArray(source)) return [];
  const valid = new Set<string>(ALL_ADMIN_PERMISSION_KEYS);
  return [...new Set(source.map((value) => String(value)).filter((value) => valid.has(value)))];
}

export function effectivePermissions(user: any): string[] {
  if (!user) return [];
  if (isSuperAdmin(user)) return [...ALL_ADMIN_PERMISSION_KEYS];
  if (String(user.role || '').toUpperCase() !== 'ADMIN') return [];
  return normalizePermissions(user.permissions);
}

export function userHasPermission(user: any, permission: string): boolean {
  return effectivePermissions(user).includes(permission);
}
