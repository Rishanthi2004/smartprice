import { Controller, ForbiddenException, Get, UseGuards } from '@nestjs/common';
import {
  CurrentUser,
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/owner-auth.guard';
import { DashboardService } from './dashboard.service';

@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STORE_OWNER')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  async getDashboard(@CurrentUser() user: AuthenticatedUser) {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    const data = await this.dashboardService.getSummary(user.storeId);
    return {
      success: true,
      data,
    };
  }
}
