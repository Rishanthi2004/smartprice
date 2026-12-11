import { Module } from '@nestjs/common';
import { RealtimeModule } from '../../realtime/realtime.module';
import { OffersController } from './offers.controller';
import { OffersService } from './offers.service';

@Module({
  imports: [RealtimeModule],
  controllers: [OffersController],
  providers: [OffersService],
  exports: [OffersService],
})
export class OffersModule {}
