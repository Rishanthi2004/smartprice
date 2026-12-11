import { Body, Controller, ForbiddenException, Get, Put, UseGuards } from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/owner-auth.guard';
import { UpdateStoreProfileDto } from './stores.dto';
import { StoresService } from './stores.service';

@Controller('store')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STORE_OWNER')
export class StoresController {
  constructor(private readonly storesService: StoresService) {}

  @Get()
  async getStore(@CurrentUser() user: AuthenticatedUser) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const data = await this.storesService.getStoreProfile(user.storeId);
    return {
      success: true,
      data,
    };
  }

  @Put()
  async updateStore(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateStoreProfileDto,
  ) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const data = await this.storesService.updateStoreProfile(
      user.storeId,
      user.userId,
      dto,
    );
    return {
      success: true,
      message: 'Store profile and display settings updated',
      data,
    };
  }
}
