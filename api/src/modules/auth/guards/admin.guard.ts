import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../../../prisma/prisma.service';
import { RateLimitService } from '../../rate-limit/rate-limit.service';
import {
  effectivePermissions,
  isAdminRole,
  isSuperAdmin,
  normalizePermissions,
} from '../admin-permissions';
import { ADMIN_PERMISSIONS_KEY } from '../decorators/require-admin-permissions.decorator';

const SENSITIVE_WINDOW_SECONDS = 60;
const SENSITIVE_MAX_PER_MINUTE = 60;

/**
 * Server-side authorization for every administrator API.
 *
 * Order of checks:
 *  1. A valid access token must exist (JwtAuthGuard runs first).
 *  2. The token must be an *administrator* token (`scope: "admin"`). An
 *     advocate token can never be replayed against the admin API even if the
 *     account somehow has a stale client-side role.
 *  3. The account must still be active and hold ADMIN or SUPER_ADMIN in the
 *     database. Roles are re-read on every request, so demotion/suspension
 *     takes effect immediately.
 *  4. Named permissions (set with @RequireAdminPermissions) must be held.
 *     SUPER_ADMIN implicitly holds all permissions; ADMIN holds only what is
 *     explicitly stored on the account.
 *
 * ADMIN_EMAILS is intentionally NOT consulted. It is not an authorization
 * source and must never auto-promote an account.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private prisma: PrismaService,
    private reflector: Reflector,
    private rateLimit: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const tokenUser = req.user;
    if (!tokenUser) throw new UnauthorizedException('Authentication required');

    const userId = tokenUser.userId || tokenUser.id;
    if (!userId) throw new UnauthorizedException('Authentication required');

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        deletedAt: true,
        permissions: true,
        sessionVersion: true,
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      await this.recordDenied(userId, user?.role, req, 'ACCOUNT_INACTIVE', []);
      throw new ForbiddenException('Administrator access is required for this action');
    }

    // Administrator APIs require an administrator-scoped token. This is the
    // hard separation between the advocate and admin portals.
    if (String(tokenUser.scope || '') !== 'admin') {
      await this.recordDenied(user.id, user.role, req, 'NOT_ADMIN_SCOPE', []);
      throw new ForbiddenException('Administrator access is required for this action');
    }

    if (!isAdminRole(user)) {
      await this.recordDenied(user.id, user.role, req, 'NOT_ADMIN_ROLE', []);
      throw new ForbiddenException('Administrator access is required for this action');
    }

    const required =
      this.reflector.getAllAndOverride<string[]>(ADMIN_PERMISSIONS_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) || [];

    const granted = effectivePermissions(user);
    const missing = required.filter((permission) => !granted.includes(permission));
    if (missing.length) {
      await this.recordDenied(user.id, user.role, req, 'MISSING_PERMISSION', missing);
      throw new ForbiddenException(
        'Your administrator account does not have permission to perform this action',
      );
    }

    // Throttle state-changing administrator calls per account. The shared
    // Redis store is used whenever configured; memory is only a fallback.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(String(req.method || '').toUpperCase())) {
      const limit = await this.rateLimit.consume(
        `admin-sensitive:${user.id}`,
        SENSITIVE_MAX_PER_MINUTE,
        SENSITIVE_WINDOW_SECONDS,
      );
      if (!limit.allowed) {
        await this.recordDenied(user.id, user.role, req, 'RATE_LIMITED', [], 'DENIED');
        throw new HttpException(
          'Too many administrator actions. Please wait a minute and try again.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }

    req.admin = {
      id: user.id,
      email: user.email,
      role: user.role,
      isSuperAdmin: isSuperAdmin(user),
      permissions: granted,
      rawPermissions: normalizePermissions(user.permissions),
      sessionVersion: user.sessionVersion,
    };
    req.user.permissions = granted;
    return true;
  }

  private async recordDenied(
    userId: string,
    role: string | undefined,
    req: any,
    reason: string,
    requiredPermissions: string[],
    result = 'DENIED',
  ) {
    if (!userId) return;
    try {
      await this.prisma.auditLog.create({
        data: {
          userId,
          actorRole: String(role || 'UNKNOWN'),
          action: 'ADMIN_ACCESS_DENIED',
          result,
          entity: 'AdminAPI',
          newValues: JSON.stringify({
            reason,
            requiredPermissions,
            method: req.method,
            path: req.originalUrl || req.url,
          }).slice(0, 4000),
          ipAddress: req.ip,
          userAgent: String(req.headers?.['user-agent'] || '').slice(0, 500),
        },
      });
    } catch {
      // Authorization must not fail because audit storage is unavailable.
    }
  }
}
