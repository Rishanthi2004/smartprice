import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentDevice,
  DeviceAuthGuard,
  type AuthenticatedDevice,
} from '../../common/guards/device-auth.guard';
import { DeviceHeartbeatDto, ReportSyncStatusDto } from './displays.dto';
import { DisplaysService } from './displays.service';

@Controller('display')
@UseGuards(DeviceAuthGuard)
export class DisplayDeviceController {
  constructor(private readonly displaysService: DisplaysService) {}

  @Get('data')
  async getData(@CurrentDevice() device: AuthenticatedDevice) {
    const data = await this.displaysService.getDisplayData(device.storeId);
    return { success: true, data };
  }

  @Get('settings')
  async getSettings(@CurrentDevice() device: AuthenticatedDevice) {
    const data = await this.displaysService.getDisplaySettings(device.storeId);
    return { success: true, data };
  }

  @Get('status')
  async status(@CurrentDevice() device: AuthenticatedDevice) {
    const data = await this.displaysService.getDeviceStatus(
      device.deviceId,
      device.storeId,
    );
    return { success: true, data };
  }

  @Post('heartbeat')
  @HttpCode(HttpStatus.OK)
  async heartbeat(
    @CurrentDevice() device: AuthenticatedDevice,
    @Body() dto: DeviceHeartbeatDto,
  ) {
    const data = await this.displaysService.recordHeartbeat(
      device.deviceId,
      device.storeId,
      dto.app_version,
    );
    return { success: true, data };
  }

  @Post('sync-status')
  @HttpCode(HttpStatus.OK)
  async syncStatus(
    @CurrentDevice() device: AuthenticatedDevice,
    @Body() dto: ReportSyncStatusDto,
  ) {
    const data = await this.displaysService.reportSyncStatus(
      device.deviceId,
      device.storeId,
      dto,
    );
    return { success: true, data };
  }
}
