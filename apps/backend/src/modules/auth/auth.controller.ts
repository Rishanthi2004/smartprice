import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import {
  ACCESS_COOKIE_NAME,
  getAuthCookieOptions,
  parseCookies,
  REFRESH_COOKIE_NAME,
} from '../../common/utils/cookies';
import {
  AllowPasswordResetPending,
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/owner-auth.guard';
import { ChangePasswordDto, LoginDto, RefreshTokenDto } from './auth.dto';
import { AuthService } from './auth.service';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, refreshToken } = await this.authService.login(dto.email, dto.password);
    this.setSessionCookies(res, session.access_token, refreshToken);

    return {
      success: true,
      message: 'Login successful',
      data: session,
    };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = parseCookies(req);
    const rawRefresh = dto.refresh_token || cookies[REFRESH_COOKIE_NAME];
    const { session, refreshToken } = await this.authService.refresh(rawRefresh);
    this.setSessionCookies(res, session.access_token, refreshToken);

    return {
      success: true,
      message: 'Session refreshed',
      data: session,
    };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @AllowPasswordResetPending()
  async logout(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const cookies = parseCookies(req);
    const rawRefresh = dto.refresh_token || cookies[REFRESH_COOKIE_NAME];
    await this.authService.logout(rawRefresh);

    res.clearCookie(ACCESS_COOKIE_NAME, { path: '/' });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/v1/auth' });

    return {
      success: true,
      message: 'Logged out successfully',
      data: null,
    };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @AllowPasswordResetPending()
  async me(@CurrentUser() user: AuthenticatedUser) {
    const data = await this.authService.getMe(user.userId);
    return {
      success: true,
      data,
    };
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard)
  @AllowPasswordResetPending()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  async changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ChangePasswordDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { session, refreshToken } = await this.authService.changePassword(
      user.userId,
      dto.current_password,
      dto.new_password,
    );
    this.setSessionCookies(res, session.access_token, refreshToken);

    return {
      success: true,
      message: 'Password updated successfully',
      data: session,
    };
  }

  private setSessionCookies(res: Response, accessToken: string, refreshToken: string): void {
    const { accessMs, refreshMs } = this.authService.getCookieMaxAges();
    res.cookie(ACCESS_COOKIE_NAME, accessToken, getAuthCookieOptions(accessMs, '/'));
    res.cookie(
      REFRESH_COOKIE_NAME,
      refreshToken,
      getAuthCookieOptions(refreshMs, '/api/v1/auth'),
    );
  }
}
