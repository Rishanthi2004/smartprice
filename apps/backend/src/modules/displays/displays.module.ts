import { Module } from '@nestjs/common';
import { DeviceAuthGuard } from '../../common/guards/device-auth.guard';
import { RealtimeModule } from '../../realtime/realtime.module';
import { DisplayDeviceController } from './display-device.controller';
import { DisplaysController } from './displays.controller';
import { DisplaysService } from './displays.service';

@Module({
  imports: [RealtimeModule],
  controllers: [DisplaysController, DisplayDeviceController],
  providers: [DisplaysService, DeviceAuthGuard],
  exports: [DisplaysService, DeviceAuthGuard],
})
export class DisplaysModule {}
