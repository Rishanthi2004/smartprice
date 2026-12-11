import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { UserRole } from '@smartprice/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ACCESS_COOKIE_NAME, parseCookies } from '../utils/cookies';
import {
  ALLOW_PASSWORD_RESET_PENDING_KEY,
  ROLES_KEY,
  type AuthenticatedUser,
} from '../decorators/current-user.decorator';

interface AccessJwtPayload {
  sub: string;
  store_id: string | null;
  role: UserRole;
  type: 'access';
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractToken(request);

    if (!token) {
      throw new UnauthorizedException({
        error_code: 'AUTH_REQUIRED',
        message: 'Authentication required',
      });
    }

    let payload: AccessJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessJwtPayload>(token, {
        secret: this.configService.getOrThrow<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        error_code: 'INVALID_ACCESS_TOKEN',
        message: 'Session expired or invalid',
      });
    }

    if (payload.type !== 'access' || !payload.sub) {
      throw new UnauthorizedException({
        error_code: 'INVALID_ACCESS_TOKEN',
        message: 'Session expired or invalid',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        store: {
          select: { id: true, status: true },
        },
      },
    });

    if (!user || !user.email || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        error_code: 'ACCOUNT_INACTIVE',
        message: 'Account is inactive or unavailable',
      });
    }

    if (user.role === 'STORE_OWNER') {
      if (!user.store_id || !user.store || user.store.status !== 'ACTIVE') {
        throw new ForbiddenException({
          error_code: 'STORE_INACTIVE',
          message: 'Assigned store is suspended or inactive',
        });
      }
    }

    const allowPendingReset = this.reflector.getAllAndOverride<boolean | undefined>(
      ALLOW_PASSWORD_RESET_PENDING_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (user.password_reset_required && !allowPendingReset) {
      throw new ForbiddenException({
        error_code: 'PASSWORD_CHANGE_REQUIRED',
        message: 'You must change your temporary password before continuing',
      });
    }

    request.user = {
      userId: user.id,
      storeId: user.role === 'STORE_OWNER' ? user.store_id : null,
      role: user.role as UserRole,
      email: user.email,
      fullName: user.full_name,
      passwordResetRequired: user.password_reset_required,
    };

    return true;
  }

  private extractToken(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    const cookies = parseCookies(request);
    return cookies[ACCESS_COOKIE_NAME] || null;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user || !requiredRoles.includes(user.role)) {
      throw new ForbiddenException({
        error_code: 'FORBIDDEN_ROLE',
        message: 'You do not have permission to access this resource',
      });
    }

    return true;
  }
}
