import {
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/owner-auth.guard';
import { IstDateRangeDto } from '../../common/utils/date-range';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STORE_OWNER')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('limit') limit?: string,
  ) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 50;
    const data = await this.notificationsService.listForOwner(
      user.storeId,
      user.userId,
      parsedLimit,
    );
    return {
      success: true,
      data,
    };
  }

  @Patch(':id/read')
  async markRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const data = await this.notificationsService.markAsRead(
      user.storeId,
      user.userId,
      id,
    );
    return {
      success: true,
      data,
    };
  }

  @Post('read-all')
  async markAllRead(@CurrentUser() user: AuthenticatedUser) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const data = await this.notificationsService.markAllAsRead(
      user.storeId,
      user.userId,
    );
    return {
      success: true,
      data,
    };
  }

  @Delete()
  async deleteByPeriod(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: IstDateRangeDto,
  ) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const data = await this.notificationsService.deleteForOwnerByPeriod(
      user.storeId,
      user.userId,
      query,
    );
    return {
      success: true,
      message: `Deleted ${data.deleted_count} notification(s)`,
      data,
    };
  }
}
