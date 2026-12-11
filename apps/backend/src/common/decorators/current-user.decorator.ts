import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { UserRole } from '@smartprice/shared';

export const ROLES_KEY = 'smartprice_roles';
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

export const ALLOW_PASSWORD_RESET_PENDING_KEY = 'smartprice_allow_password_reset_pending';
export const AllowPasswordResetPending = () =>
  SetMetadata(ALLOW_PASSWORD_RESET_PENDING_KEY, true);

export interface AuthenticatedUser {
  userId: string;
  storeId: string | null;
  role: UserRole;
  email: string;
  fullName: string;
  passwordResetRequired: boolean;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx.switchToHttp().getRequest<{ user: AuthenticatedUser }>();
    return request.user;
  },
);
