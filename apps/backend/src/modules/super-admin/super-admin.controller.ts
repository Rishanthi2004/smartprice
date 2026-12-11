import {
  Body,
  Controller,
  Delete,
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
import { IstDateRangeDto } from '../../common/utils/date-range';
import {
  AssignOwnerStoreDto,
  CreateOwnerDto,
  CreateStoreDto,
  CreateSuperAdminDto,
  ResetOwnerPasswordDto,
  UpdateOwnerDto,
  UpdatePlatformSettingsDto,
  UpdateStoreAdminDto,
  UpdateStoreStatusDto,
  UpdateUserStatusDto,
} from './super-admin.dto';
import { SuperAdminService } from './super-admin.service';

@Controller('super-admin')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SUPER_ADMIN')
export class SuperAdminController {
  constructor(private readonly superAdminService: SuperAdminService) {}

  @Get('dashboard')
  async getDashboard() {
    const data = await this.superAdminService.getDashboard();
    return { success: true, data };
  }

  @Get('stores')
  async listStores() {
    const data = await this.superAdminService.listStores();
    return { success: true, data };
  }

  @Get('stores/:id')
  async getStore(@Param('id', ParseUUIDPipe) id: string) {
    const data = await this.superAdminService.getStoreById(id);
    return { success: true, data };
  }

  @Post('stores')
  async createStore(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateStoreDto,
  ) {
    const data = await this.superAdminService.createStore(actor.userId, dto);
    return {
      success: true,
      message: 'Store and owner account created successfully',
      data,
    };
  }

  @Put('stores/:id')
  async updateStore(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStoreAdminDto,
  ) {
    const data = await this.superAdminService.updateStore(actor.userId, id, dto);
    return { success: true, message: 'Store updated successfully', data };
  }

  @Patch('stores/:id/status')
  async updateStoreStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateStoreStatusDto,
  ) {
    const data = await this.superAdminService.updateStoreStatus(
      actor.userId,
      id,
      dto.status,
    );
    return { success: true, message: 'Store status updated', data };
  }

  @Delete('stores/:id')
  async deleteStore(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const data = await this.superAdminService.deleteStore(actor.userId, id);
    return { success: true, message: 'Store deleted successfully', data };
  }

  @Get('owners')
  async listOwners() {
    const data = await this.superAdminService.listOwners();
    return { success: true, data };
  }

  @Post('owners')
  async createOwner(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateOwnerDto,
  ) {
    const data = await this.superAdminService.createOwner(actor.userId, dto);
    return { success: true, message: 'Store owner account created', data };
  }

  @Put('owners/:id')
  async updateOwner(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateOwnerDto,
  ) {
    const data = await this.superAdminService.updateOwner(actor.userId, id, dto);
    return { success: true, message: 'Store owner details updated', data };
  }

  @Patch('owners/:id/assign-store')
  async assignOwnerStore(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignOwnerStoreDto,
  ) {
    const data = await this.superAdminService.assignOwnerStore(
      actor.userId,
      id,
      dto.store_id,
    );
    return { success: true, message: 'Store assigned to owner', data };
  }

  @Patch('owners/:id/status')
  async updateOwnerStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    const data = await this.superAdminService.updateOwnerStatus(
      actor.userId,
      id,
      dto.status,
    );
    return { success: true, message: 'Owner account status updated', data };
  }

  @Post('owners/:id/reset-password')
  async resetOwnerPassword(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetOwnerPasswordDto,
  ) {
    await this.superAdminService.resetOwnerPassword(
      actor.userId,
      id,
      dto.temporary_password,
    );
    return {
      success: true,
      message: 'Password reset completed and active sessions revoked',
      data: null,
    };
  }

  @Get('admins')
  async listAdmins() {
    const data = await this.superAdminService.listSuperAdmins();
    return { success: true, data };
  }

  @Post('admins')
  async createAdmin(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateSuperAdminDto,
  ) {
    const data = await this.superAdminService.createSuperAdmin(actor.userId, dto);
    return { success: true, message: 'Super Admin account created', data };
  }

  @Patch('admins/:id/status')
  async updateAdminStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserStatusDto,
  ) {
    const data = await this.superAdminService.updateSuperAdminStatus(
      actor.userId,
      id,
      dto.status,
    );
    return { success: true, message: 'Super Admin account status updated', data };
  }

  @Get('devices')
  async listDevices() {
    const data = await this.superAdminService.listGlobalDevices();
    return { success: true, data };
  }

  @Post('devices/:id/revoke')
  async revokeDevice(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.superAdminService.revokeDevice(actor.userId, id);
    return { success: true, message: 'Device revoked successfully', data: null };
  }

  @Get('monitoring')
  async getMonitoring() {
    const data = await this.superAdminService.getMonitoring();
    return { success: true, data };
  }

  @Get('audit-logs')
  async getAuditLogs(@Query('limit') limit?: string) {
    const parsed = limit ? Number.parseInt(limit, 10) : 50;
    const data = await this.superAdminService.getAuditLogs(
      Number.isFinite(parsed) ? parsed : 50,
    );
    return { success: true, data };
  }

  @Delete('audit-logs')
  async deleteAuditLogsByPeriod(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: IstDateRangeDto,
  ) {
    const data = await this.superAdminService.deleteAuditLogsByPeriod(
      actor.userId,
      query,
    );
    return {
      success: true,
      message: `Deleted ${data.deleted_count} audit log record(s)`,
      data,
    };
  }

  @Get('settings')
  async getSettings() {
    const data = await this.superAdminService.getPlatformSettings();
    return { success: true, data };
  }

  @Put('settings')
  async updateSettings(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: UpdatePlatformSettingsDto,
  ) {
    const data = await this.superAdminService.updatePlatformSettings(
      actor.userId,
      dto,
    );
    return { success: true, message: 'Platform settings updated', data };
  }
}
