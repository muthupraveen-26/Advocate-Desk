import { SetMetadata } from '@nestjs/common';

export const ADMIN_PERMISSIONS_KEY = 'admin:required-permissions';

/**
 * Marks an admin route as requiring one or more explicit permissions.
 * SUPER_ADMIN always passes; ADMIN must hold every listed permission.
 * The check is enforced server-side by AdminGuard — never by the UI.
 */
export const RequireAdminPermissions = (...permissions: string[]) =>
  SetMetadata(ADMIN_PERMISSIONS_KEY, permissions);
