import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Server, Socket } from 'socket.io';
import { REALTIME_EVENTS, type RealtimeStoreEvent } from '@smartprice/shared';
import { isAllowedCorsOrigin } from '../common/utils/cors';
import { PrismaService } from '../prisma/prisma.service';

interface DeviceSocketJwtPayload {
  sub: string;
  store_id: string;
  device_code: string;
  token_type: 'display_device';
}

@WebSocketGateway({
  cors: {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (isAllowedCorsOrigin(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error('Origin not allowed by WebSocket CORS policy'), false);
    },
    credentials: true,
  },
  namespace: '/realtime',
})
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    const originHeader = client.handshake.headers.origin;
    const origin = Array.isArray(originHeader) ? originHeader[0] : originHeader;
    if (!isAllowedCorsOrigin(origin)) {
      this.logger.warn(`Rejected socket ${client.id} from disallowed origin: ${origin}`);
      client.disconnect(true);
      return;
    }

    const token = this.extractSocketToken(client);
    if (!token) {
      this.logger.warn(`Rejected unauthenticated socket ${client.id}`);
      client.disconnect(true);
      return;
    }

    let payload: DeviceSocketJwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<DeviceSocketJwtPayload>(token, {
        secret: this.configService.getOrThrow<string>('DEVICE_TOKEN_SECRET'),
      });
    } catch {
      this.logger.warn(`Rejected invalid device socket token ${client.id}`);
      client.disconnect(true);
      return;
    }

    if (
      payload.token_type !== 'display_device' ||
      !payload.sub ||
      !payload.store_id
    ) {
      client.disconnect(true);
      return;
    }

    const device = await this.prisma.displayDevice.findFirst({
      where: {
        id: payload.sub,
        store_id: payload.store_id,
      },
      include: {
        store: { select: { status: true } },
      },
    });

    if (
      !device ||
      device.status === 'REVOKED' ||
      device.revoked_at !== null ||
      device.store.status !== 'ACTIVE'
    ) {
      if (device?.status === 'REVOKED' || device?.revoked_at !== null) {
        client.emit(REALTIME_EVENTS.DEVICE_REVOKED, {
          event: REALTIME_EVENTS.DEVICE_REVOKED,
          store_id: payload.store_id,
          device_id: payload.sub,
          dataset_version: 0,
          occurred_at: new Date().toISOString(),
        });
      }
      client.disconnect(true);
      return;
    }

    client.data.deviceId = device.id;
    client.data.storeId = device.store_id;
    client.data.deviceCode = device.device_code;

    await client.join(`store:${device.store_id}`);
    await client.join(`device:${device.id}`);

    this.logger.log(
      `Display socket ${client.id} joined store:${device.store_id} (${device.device_code})`,
    );
  }

  handleDisconnect(client: Socket): void {
    this.logger.log(`Socket disconnected: ${client.id}`);
  }

  emitStoreEvent(storeId: string, payload: RealtimeStoreEvent): void {
    if (!this.server) return;

    if (payload.event === REALTIME_EVENTS.DEVICE_REVOKED && payload.device_id) {
      const targetRoom = `device:${payload.device_id}`;
      this.server.to(targetRoom).emit(payload.event, payload);
      this.server.in(targetRoom).disconnectSockets(true);
      return;
    }

    this.server.to(`store:${storeId}`).emit(payload.event, payload);
  }

  private extractSocketToken(client: Socket): string | null {
    const authToken = client.handshake.auth?.token;
    if (typeof authToken === 'string' && authToken.trim()) {
      return authToken.trim();
    }
    const headerAuth = client.handshake.headers?.authorization;
    if (typeof headerAuth === 'string' && headerAuth.startsWith('Bearer ')) {
      return headerAuth.slice(7).trim();
    }
    return null;
  }
}
