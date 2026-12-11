import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/owner-auth.guard';
import {
  DeletePriceHistoryRangeDto,
  ListPriceHistoryQueryDto,
} from './products.dto';
import { ProductsService } from './products.service';

/**
 * Store-scoped price history endpoint.
 * Supports reading and time-period cleanup by the store owner.
 */
@Controller('price-history')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STORE_OWNER')
export class PriceHistoryController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListPriceHistoryQueryDto,
  ) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const data = await this.productsService.listStorePriceHistory(user.storeId, query);
    return { success: true, data };
  }

  @Delete()
  async deleteByPeriod(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: DeletePriceHistoryRangeDto,
  ) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const data = await this.productsService.deleteStorePriceHistoryByPeriod(
      user.storeId,
      user.userId,
      query,
    );
    return {
      success: true,
      message: `Deleted ${data.deleted_count} price history record(s)`,
      data,
    };
  }
}
