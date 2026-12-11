import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  LANGUAGE_MODES,
  MAX_PAGE_DURATION_SECONDS,
  MIN_PAGE_DURATION_SECONDS,
  STORE_STATUSES,
  USER_STATUSES,
  type LanguageMode,
  type StoreStatus,
  type UserStatus,
} from '@smartprice/shared';

export class CreateStoreDto {
  @IsString()
  @MinLength(2, { message: 'Store name must be at least 2 characters' })
  @MaxLength(180)
  store_name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @IsOptional()
  @IsIn(LANGUAGE_MODES)
  preferred_language?: LanguageMode;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @IsString()
  @MinLength(2, { message: 'Owner name must be at least 2 characters' })
  @MaxLength(160)
  owner_name!: string;

  @IsEmail({}, { message: 'Please enter a valid owner email address' })
  owner_email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  owner_phone?: string | null;

  @IsString()
  @MinLength(8, { message: 'Temporary password must be at least 8 characters' })
  @MaxLength(128)
  temporary_password!: string;
}

export class UpdateStoreAdminDto {
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  store_name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @IsOptional()
  @IsIn(LANGUAGE_MODES)
  preferred_language?: LanguageMode;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;
}

export class UpdateStoreStatusDto {
  @IsIn(STORE_STATUSES)
  status!: StoreStatus;
}

export class CreateOwnerDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  full_name!: string;

  @IsEmail()
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string | null;

  @IsUUID()
  store_id!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

export class AssignOwnerStoreDto {
  @IsUUID()
  store_id!: string;
}

export class UpdateOwnerDto {
  @IsString()
  @MinLength(2, { message: 'Owner name must be at least 2 characters' })
  @MaxLength(160)
  full_name!: string;

  @IsEmail({}, { message: 'Please enter a valid owner email address' })
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  phone?: string | null;

  @IsOptional()
  @IsUUID()
  store_id?: string;
}

export class UpdateUserStatusDto {
  @IsIn(USER_STATUSES)
  status!: UserStatus;
}

export class ResetOwnerPasswordDto {
  @IsString()
  @MinLength(8, { message: 'Temporary password must be at least 8 characters' })
  @MaxLength(128)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, {
    message: 'Temporary password must include both letters and numbers',
  })
  temporary_password!: string;
}

export class CreateSuperAdminDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  full_name!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
}

export class UpdatePlatformSettingsDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  platform_name!: string;

  @IsEmail()
  support_email!: string;

  @IsIn(LANGUAGE_MODES)
  default_language!: LanguageMode;

  @IsString()
  @MaxLength(64)
  default_timezone!: string;

  @IsInt()
  @Min(MIN_PAGE_DURATION_SECONDS)
  @Max(MAX_PAGE_DURATION_SECONDS)
  default_page_duration_seconds!: number;

  @IsInt()
  @Min(4)
  @Max(25)
  default_rows_per_page!: number;
}
