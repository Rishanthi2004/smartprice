import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  CurrentUser,
  Roles,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard, RolesGuard } from '../../common/guards/owner-auth.guard';
import {
  ConfirmPairingDto,
  ConfirmQrPairingDto,
  ExchangePairingCodeDto,
  ExchangeQrPairingDto,
  GenerateOwnerPairingCodeDto,
  ListDisplaysQueryDto,
  QrTokenDto,
  RequestQrPairingDto,
} from './displays.dto';
import { DisplaysService } from './displays.service';

@Controller('displays')
export class DisplaysController {
  constructor(private readonly displaysService: DisplaysService) {}

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STORE_OWNER')
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListDisplaysQueryDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.displaysService.listStoreDisplays(storeId, query);
    return { success: true, data };
  }

  /**
   * Public endpoint for an unpaired Display App to request a temporary QR pairing token.
   */
  @Post('qr/request')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async requestQrPairing(@Body() dto: RequestQrPairingDto) {
    const data = await this.displaysService.requestQrPairing(dto);
    return {
      success: true,
      message: 'QR pairing token generated',
      data,
    };
  }

  /**
   * Public status endpoint checked by the Display App holding the temporary QR token.
   */
  @Post('qr/status')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  async getQrPairingStatus(@Body() dto: QrTokenDto) {
    const data = await this.displaysService.getQrPairingStatus(dto.qr_token);
    return {
      success: true,
      data,
    };
  }

  /**
   * Public Display App endpoint to atomically exchange an approved QR token for device credentials.
   */
  @Post('qr/exchange')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async exchangeQrPairingToken(@Body() dto: ExchangeQrPairingDto) {
    const data = await this.displaysService.exchangeQrPairingToken(
      dto.qr_token,
      dto.app_version,
    );
    return {
      success: true,
      message: 'Display device paired via QR code',
      data,
    };
  }

  /**
   * Store Owner validates a scanned QR token and previews the detected TV device.
   */
  @Post('qr/validate')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STORE_OWNER')
  async validateQrPairingToken(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: QrTokenDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.displaysService.validateQrPairingToken(storeId, dto.qr_token);
    return {
      success: true,
      data,
    };
  }

  /**
   * Store Owner explicitly confirms pairing of a scanned QR TV request into their store.
   */
  @Post('qr/confirm')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STORE_OWNER')
  async confirmQrPairing(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ConfirmQrPairingDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.displaysService.confirmQrPairing(
      storeId,
      user.userId,
      dto.qr_token,
      dto.device_name,
    );
    return {
      success: true,
      message: 'QR display pairing approved',
      data,
    };
  }

  /**
   * Public endpoint for an unpaired Display App to request a short-lived PENDING pairing code.
   */
  @Post('pairing-codes')
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  async createPublicPairingCode() {
    const data = await this.displaysService.createPublicPairingCode();
    return {
      success: true,
      message: 'Pairing code generated',
      data,
    };
  }

  /**
   * Store Owner generates a store-bound CONFIRMED pairing code for a new display.
   */
  @Post('generate-code')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STORE_OWNER')
  async generateOwnerCode(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GenerateOwnerPairingCodeDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.displaysService.generateOwnerPairingCode(
      storeId,
      user.userId,
      dto.device_name,
    );
    return {
      success: true,
      message: 'Store pairing code generated',
      data,
    };
  }

  /**
   * Store Owner confirms a PENDING pairing code shown on a TV screen.
   */
  @Post('pair')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STORE_OWNER')
  async confirmPairing(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ConfirmPairingDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.displaysService.confirmPairingCode(
      storeId,
      user.userId,
      dto.code,
      dto.device_name,
    );
    return {
      success: true,
      message: 'Pairing code confirmed for store',
      data,
    };
  }

  /**
   * Public Display App endpoint to exchange a CONFIRMED one-time code for device credentials.
   */
  @Post('exchange')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  async exchangePairingCode(@Body() dto: ExchangePairingCodeDto) {
    const data = await this.displaysService.exchangePairingCode(
      dto.code,
      dto.app_version,
    );
    return {
      success: true,
      message: 'Display device paired successfully',
      data,
    };
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STORE_OWNER')
  async revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.displaysService.revokeDevice(storeId, user.userId, id);
    return {
      success: true,
      message: 'Display device disconnected',
      data,
    };
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('STORE_OWNER')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.displaysService.deleteDevice(storeId, user.userId, id);
    return {
      success: true,
      message: 'Display device deleted',
      data,
    };
  }

  private requireStoreId(user: AuthenticatedUser): string {
    if (!user.storeId) {
      throw new ForbiddenException({
        error_code: 'STORE_REQUIRED',
        message: 'Store context is required',
      });
    }
    return user.storeId;
  }
}
