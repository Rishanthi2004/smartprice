import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
  CreateOfferDto,
  ListOffersQueryDto,
  UpdateOfferDto,
  UpdateOfferStatusDto,
} from './offers.dto';
import { OffersService } from './offers.service';

@Controller('offers')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STORE_OWNER')
export class OffersController {
  constructor(private readonly offersService: OffersService) {}

  private assertStore(user: AuthenticatedUser): string {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store owner account must belong to a store',
      });
    }
    return user.storeId;
  }

  @Get()
  async listOffers(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListOffersQueryDto,
  ) {
    const storeId = this.assertStore(user);
    const data = await this.offersService.listOffers(storeId, query);
    return { success: true, data };
  }

  @Post()
  async createOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOfferDto,
  ) {
    const storeId = this.assertStore(user);
    const data = await this.offersService.createOffer(storeId, user.userId, dto);
    return {
      success: true,
      message: 'Offer created',
      data,
    };
  }

  @Put(':id')
  async updateOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOfferDto,
  ) {
    const storeId = this.assertStore(user);
    const data = await this.offersService.updateOffer(storeId, user.userId, id, dto);
    return {
      success: true,
      message: 'Offer updated',
      data,
    };
  }

  @Patch(':id/status')
  async updateOfferStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOfferStatusDto,
  ) {
    const storeId = this.assertStore(user);
    const data = await this.offersService.updateOfferStatus(
      storeId,
      user.userId,
      id,
      dto,
    );
    return {
      success: true,
      message: 'Offer status updated',
      data,
    };
  }

  @Delete(':id')
  async deleteOffer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const storeId = this.assertStore(user);
    const data = await this.offersService.deleteOffer(storeId, user.userId, id);
    return {
      success: true,
      message: 'Offer deleted',
      data,
    };
  }
}
