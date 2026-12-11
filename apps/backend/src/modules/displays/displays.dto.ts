import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { DEVICE_STATUSES, type DeviceStatus } from '@smartprice/shared';

export class ListDisplaysQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['ALL', ...DEVICE_STATUSES])
  status?: 'ALL' | DeviceStatus;
}

export class GenerateOwnerPairingCodeDto {
  @IsString()
  @MinLength(2, { message: 'Display name must be at least 2 characters' })
  @MaxLength(160)
  device_name!: string;
}

export class ConfirmPairingDto {
  @IsString()
  @MinLength(4)
  @MaxLength(16)
  code!: string;

  @IsString()
  @MinLength(2, { message: 'Display name must be at least 2 characters' })
  @MaxLength(160)
  device_name!: string;
}

export class ExchangePairingCodeDto {
  @IsString()
  @MinLength(4)
  @MaxLength(16)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  app_version?: string;
}

export class DeviceHeartbeatDto {
  @IsOptional()
  @IsString()
  @MaxLength(32)
  app_version?: string;
}

export class ReportSyncStatusDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sync_version!: number;

  @IsIn(['PENDING', 'SUCCESS', 'FAILED'])
  sync_status!: 'PENDING' | 'SUCCESS' | 'FAILED';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  error_code?: string | null;
}

export class RequestQrPairingDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  device_label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  app_version?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  screen_resolution?: string;
}

export class QrTokenDto {
  @IsString()
  @MinLength(16, { message: 'Invalid QR pairing payload' })
  @MaxLength(512)
  qr_token!: string;
}

export class ConfirmQrPairingDto {
  @IsString()
  @MinLength(16, { message: 'Invalid QR pairing payload' })
  @MaxLength(512)
  qr_token!: string;

  @IsString()
  @MinLength(2, { message: 'Display name must be at least 2 characters' })
  @MaxLength(160)
  device_name!: string;
}

export class ExchangeQrPairingDto {
  @IsString()
  @MinLength(16, { message: 'Invalid QR pairing token' })
  @MaxLength(512)
  qr_token!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  app_version?: string;
}
