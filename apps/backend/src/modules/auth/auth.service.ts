import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomUUID } from 'crypto';
import type {
  AuthSessionPayload,
  AuthUser,
  LanguageMode,
  UserRole,
} from '@smartprice/shared';
import { PrismaService } from '../../prisma/prisma.service';

const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface RefreshJwtPayload {
  sub: string;
  store_id: string | null;
  role: UserRole;
  jti: string;
  type: 'refresh';
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async login(
    email: string,
    password: string,
  ): Promise<{ session: AuthSessionPayload; refreshToken: string }> {
    const normalizedEmail = email.trim().toLowerCase();

    const user = await this.prisma.user.findFirst({
      where: {
        email: { equals: normalizedEmail, mode: 'insensitive' },
      },
      include: {
        store: true,
      },
    });

    if (!user || !user.email || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        error_code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      throw new UnauthorizedException({
        error_code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    if (user.role === 'STORE_OWNER') {
      if (!user.store || user.store.status !== 'ACTIVE') {
        throw new ForbiddenException({
          error_code: 'STORE_INACTIVE',
          message: 'Your store account is suspended or inactive. Contact Durozen support.',
        });
      }
    }

    const now = new Date();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { last_login_at: now },
    });

    await this.prisma.auditLog.create({
      data: {
        store_id: user.role === 'STORE_OWNER' ? user.store_id : null,
        actor_user_id: user.id,
        action: user.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN_LOGIN' : 'OWNER_LOGIN',
        entity_type: 'user',
        entity_id: user.id,
      },
    });

    const authUser = this.toAuthUser({ ...user, last_login_at: now });
    const { accessToken, refreshToken } = await this.issueTokenPair(authUser);

    return {
      session: {
        access_token: accessToken,
        user: authUser,
      },
      refreshToken,
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
  ): Promise<{ session: AuthSessionPayload; refreshToken: string }> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        error_code: 'REFRESH_TOKEN_MISSING',
        message: 'Refresh token is required',
      });
    }

    let payload: RefreshJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<RefreshJwtPayload>(rawRefreshToken, {
        secret: this.configService.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        error_code: 'INVALID_REFRESH_TOKEN',
        message: 'Session expired. Please log in again.',
      });
    }

    if (payload.type !== 'refresh' || !payload.sub) {
      throw new UnauthorizedException({
        error_code: 'INVALID_REFRESH_TOKEN',
        message: 'Session expired. Please log in again.',
      });
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const storedToken = await this.prisma.refreshToken.findUnique({
      where: { token_hash: tokenHash },
      include: {
        user: {
          include: { store: true },
        },
      },
    });

    if (
      !storedToken ||
      storedToken.revoked_at !== null ||
      storedToken.expires_at <= new Date() ||
      storedToken.user.status !== 'ACTIVE' ||
      !storedToken.user.email
    ) {
      throw new UnauthorizedException({
        error_code: 'REFRESH_TOKEN_REVOKED',
        message: 'Session has been revoked or expired',
      });
    }

    if (
      storedToken.user.role === 'STORE_OWNER' &&
      (!storedToken.user.store || storedToken.user.store.status !== 'ACTIVE')
    ) {
      throw new ForbiddenException({
        error_code: 'STORE_INACTIVE',
        message: 'Assigned store is suspended or inactive',
      });
    }

    await this.prisma.refreshToken.update({
      where: { id: storedToken.id },
      data: { revoked_at: new Date() },
    });

    const authUser = this.toAuthUser(storedToken.user);
    const { accessToken, refreshToken } = await this.issueTokenPair(authUser);

    return {
      session: {
        access_token: accessToken,
        user: authUser,
      },
      refreshToken,
    };
  }

  async logout(rawRefreshToken: string | undefined, userId?: string): Promise<void> {
    if (rawRefreshToken) {
      const tokenHash = this.hashToken(rawRefreshToken);
      await this.prisma.refreshToken.updateMany({
        where: { token_hash: tokenHash, revoked_at: null },
        data: { revoked_at: new Date() },
      });
    } else if (userId) {
      await this.prisma.refreshToken.updateMany({
        where: { user_id: userId, revoked_at: null },
        data: { revoked_at: new Date() },
      });
    }
  }

  async getMe(userId: string): Promise<AuthUser> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { store: true },
    });

    if (!user || !user.email || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        error_code: 'ACCOUNT_INACTIVE',
        message: 'Account not found or inactive',
      });
    }

    if (user.role === 'STORE_OWNER' && (!user.store || user.store.status !== 'ACTIVE')) {
      throw new ForbiddenException({
        error_code: 'STORE_INACTIVE',
        message: 'Assigned store is suspended or inactive',
      });
    }

    return this.toAuthUser(user);
  }

  async changePassword(
    userId: string,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ session: AuthSessionPayload; refreshToken: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { store: true },
    });

    if (!user || !user.email || user.status !== 'ACTIVE') {
      throw new UnauthorizedException({
        error_code: 'ACCOUNT_INACTIVE',
        message: 'Account not found or inactive',
      });
    }

    const currentValid = await bcrypt.compare(currentPassword, user.password_hash);
    if (!currentValid) {
      throw new UnauthorizedException({
        error_code: 'INVALID_CURRENT_PASSWORD',
        message: 'Current password is incorrect',
      });
    }

    if (currentPassword === newPassword) {
      throw new BadRequestException({
        error_code: 'PASSWORD_REUSE_NOT_ALLOWED',
        message: 'New password must be different from your temporary password',
      });
    }

    if (!/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      throw new BadRequestException({
        error_code: 'WEAK_PASSWORD',
        message: 'New password must be at least 8 characters and include letters and numbers',
      });
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    const now = new Date();

    const updatedUser = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: user.id },
        data: {
          password_hash: newHash,
          password_reset_required: false,
          password_reset_at: null,
        },
        include: { store: true },
      });

      await tx.refreshToken.updateMany({
        where: { user_id: user.id, revoked_at: null },
        data: { revoked_at: now },
      });

      await tx.auditLog.create({
        data: {
          store_id: user.role === 'STORE_OWNER' ? user.store_id : null,
          actor_user_id: user.id,
          action: 'PASSWORD_CHANGED',
          entity_type: 'user',
          entity_id: user.id,
        },
      });

      return updated;
    });

    const authUser = this.toAuthUser(updatedUser);
    const { accessToken, refreshToken } = await this.issueTokenPair(authUser);

    return {
      session: {
        access_token: accessToken,
        user: authUser,
      },
      refreshToken,
    };
  }

  private toAuthUser(user: {
    id: string;
    store_id: string | null;
    full_name: string;
    email: string | null;
    role: string;
    password_reset_required: boolean;
    last_login_at: Date | null;
    store: {
      id: string;
      store_name: string;
      logo_url: string | null;
      preferred_language: string;
      timezone: string;
    } | null;
  }): AuthUser {
    const role = user.role as UserRole;
    return {
      id: user.id,
      store_id: role === 'STORE_OWNER' ? user.store_id : null,
      full_name: user.full_name,
      email: user.email || '',
      role,
      password_reset_required: user.password_reset_required,
      last_login_at: user.last_login_at ? user.last_login_at.toISOString() : null,
      store:
        role === 'STORE_OWNER' && user.store
          ? {
              id: user.store.id,
              store_name: user.store.store_name,
              logo_url: user.store.logo_url,
              preferred_language: user.store.preferred_language as LanguageMode,
              timezone: user.store.timezone,
            }
          : null,
    };
  }

  private async issueTokenPair(
    user: AuthUser,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const accessSecret = this.configService.getOrThrow<string>('JWT_ACCESS_SECRET');
    const refreshSecret = this.configService.getOrThrow<string>('JWT_REFRESH_SECRET');
    const accessExpiresIn = this.configService.get<string>('JWT_ACCESS_EXPIRES_IN') || '15m';
    const refreshExpiresIn = this.configService.get<string>('JWT_REFRESH_EXPIRES_IN') || '7d';

    const accessToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        store_id: user.store_id,
        role: user.role,
        type: 'access',
      },
      {
        secret: accessSecret,
        expiresIn: accessExpiresIn as never,
      },
    );

    const refreshToken = await this.jwtService.signAsync(
      {
        sub: user.id,
        store_id: user.store_id,
        role: user.role,
        jti: randomUUID(),
        type: 'refresh',
      },
      {
        secret: refreshSecret,
        expiresIn: refreshExpiresIn as never,
      },
    );

    await this.prisma.refreshToken.create({
      data: {
        user_id: user.id,
        token_hash: this.hashToken(refreshToken),
        expires_at: new Date(Date.now() + REFRESH_TTL_MS),
      },
    });

    return { accessToken, refreshToken };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  getCookieMaxAges(): { accessMs: number; refreshMs: number } {
    return {
      accessMs: ACCESS_TTL_MS,
      refreshMs: REFRESH_TTL_MS,
    };
  }
}
