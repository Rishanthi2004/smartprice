import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';

export interface AuthenticatedDevice {
  deviceId: string;
  storeId: string;
  deviceCode: string;
  deviceName: string;
  storeName: string;
}

export const CurrentDevice = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedDevice => {
    const request = ctx
      .switchToHttp()
      .getRequest<{ device: AuthenticatedDevice }>();
    return request.device;
  },
);

interface DeviceJwtPayload {
  sub: string;
  store_id: string;
  device_code: string;
  token_type: 'display_device';
}

@Injectable()
export class DeviceAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { device?: AuthenticatedDevice }>();

    const token = this.extractToken(request);
    if (!token) {
      throw new UnauthorizedException({
        error_code: 'DEVICE_AUTH_REQUIRED',
        message: 'Device authentication token is required',
      });
    }

    let payload: DeviceJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<DeviceJwtPayload>(token, {
        secret: this.configService.getOrThrow<string>('DEVICE_TOKEN_SECRET'),
      });
    } catch {
      throw new UnauthorizedException({
        error_code: 'INVALID_DEVICE_TOKEN',
        message: 'Invalid or expired device token',
      });
    }

    if (
      payload.token_type !== 'display_device' ||
      !payload.sub ||
      !payload.store_id
    ) {
      throw new UnauthorizedException({
        error_code: 'INVALID_DEVICE_TOKEN',
        message: 'Invalid device token payload',
      });
    }

    const device = await this.prisma.displayDevice.findFirst({
      where: {
        id: payload.sub,
        store_id: payload.store_id,
      },
      include: {
        store: { select: { id: true, store_name: true, status: true } },
      },
    });

    if (!device) {
      throw new UnauthorizedException({
        error_code: 'DEVICE_NOT_FOUND',
        message: 'Display device is not registered',
      });
    }

    if (device.status === 'REVOKED' || device.revoked_at !== null) {
      throw new UnauthorizedException({
        error_code: 'DEVICE_REVOKED',
        message: 'This display device has been revoked',
      });
    }

    if (device.store.status !== 'ACTIVE') {
      throw new ForbiddenException({
        error_code: 'STORE_INACTIVE',
        message: 'Assigned store is suspended or inactive',
      });
    }

    request.device = {
      deviceId: device.id,
      storeId: device.store_id,
      deviceCode: device.device_code,
      deviceName: device.device_name,
      storeName: device.store.store_name,
    };

    return true;
  }

  private extractToken(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.slice(7).trim();
    }
    const headerToken = request.headers['x-device-token'];
    if (typeof headerToken === 'string' && headerToken.trim()) {
      return headerToken.trim();
    }
    return null;
  }
}
