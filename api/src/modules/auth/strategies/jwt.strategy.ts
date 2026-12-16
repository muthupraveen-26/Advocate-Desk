import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(config: ConfigService, private prisma: PrismaService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_SECRET'),
    });
  }

  async validate(payload: any) {
    // payload.sub = userId
    // The account is re-read so suspension, deletion and session revocation
    // take effect immediately, even while an unexpired access token exists.
    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        deletedAt: true,
        sessionVersion: true,
        advocateProfile: { select: { id: true } },
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    // Tokens issued before Phase 3 have no sessionVersion and are treated as
    // version 0. Any privilege change or explicit revocation increments the
    // database value, invalidating every previously issued token.
    const tokenVersion = Number(payload.sessionVersion ?? 0);
    if (tokenVersion !== Number(user.sessionVersion ?? 0)) {
      throw new UnauthorizedException('Session is no longer valid');
    }

    return {
      id: user.advocateProfile?.id || payload.sub, // advocateId for ADVOCATE role, or userId for STAFF
      userId: payload.sub, // always the real User.id
      email: user.email,
      role: user.role, // fresh database role, never a stale client claim
      scope: payload.scope || null,
    };
  }
}
