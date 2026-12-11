import { Module } from '@nestjs/common';
import { RealtimeModule } from '../../realtime/realtime.module';
import { PriceHistoryController } from './price-history.controller';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  imports: [RealtimeModule],
  controllers: [ProductsController, PriceHistoryController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}
