import { Module } from '@nestjs/common';
import { RealtimeModule } from '../../realtime/realtime.module';
import { StoresController } from './stores.controller';
import { StoresService } from './stores.service';

@Module({
  imports: [RealtimeModule],
  controllers: [StoresController],
  providers: [StoresService],
  exports: [StoresService],
})
export class StoresModule {}
