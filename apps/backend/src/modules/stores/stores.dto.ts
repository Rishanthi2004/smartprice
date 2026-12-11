import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import {
  LANGUAGE_MODES,
  MAX_DISPLAY_IMAGE_DURATION_SECONDS,
  MAX_DISPLAY_IMAGES,
  MAX_IMAGE_TRANSITION_MS,
  MAX_PAGE_DURATION_SECONDS,
  MIN_DISPLAY_IMAGE_DURATION_SECONDS,
  MIN_IMAGE_TRANSITION_MS,
  MIN_PAGE_DURATION_SECONDS,
  type DisplayThemeId,
  type LanguageMode,
} from '@smartprice/shared';

export class DisplayImageItemDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  id!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(500000)
  image_url!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_DISPLAY_IMAGE_DURATION_SECONDS)
  @Max(MAX_DISPLAY_IMAGE_DURATION_SECONDS)
  duration_seconds?: number;

  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  sort_order?: number;
}

export class UpdateDisplaySettingsDto {
  @IsOptional()
  @IsIn(LANGUAGE_MODES)
  language_mode?: LanguageMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_PAGE_DURATION_SECONDS)
  @Max(MAX_PAGE_DURATION_SECONDS)
  page_duration_seconds?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  scroll_speed?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(4)
  @Max(25)
  rows_per_page?: number;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  footer_text?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500000)
  promo_image_url?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_DISPLAY_IMAGES)
  @ValidateNested({ each: true })
  @Type(() => DisplayImageItemDto)
  promo_images?: DisplayImageItemDto[];

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_DISPLAY_IMAGE_DURATION_SECONDS)
  @Max(MAX_DISPLAY_IMAGE_DURATION_SECONDS)
  image_display_duration_seconds?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_IMAGE_TRANSITION_MS)
  @Max(MAX_IMAGE_TRANSITION_MS)
  image_transition_ms?: number;

  @IsOptional()
  @IsString()
  @Matches(
    /^(green|emerald|teal|cyan|sky|blue|navy|indigo|purple|magenta|pink|rose|red|maroon|orange|amber|brown|black|#[0-9A-Fa-f]{6})$/i,
    { message: 'display_theme must be a supported preset or #RRGGBB hex colour' },
  )
  display_theme?: DisplayThemeId;
}

export class UpdateStoreProfileDto {
  @IsString()
  @MinLength(2)
  @MaxLength(180)
  store_name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  address?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32000)
  logo_url?: string | null;

  @IsOptional()
  @IsIn(LANGUAGE_MODES)
  preferred_language?: LanguageMode;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  timezone?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateDisplaySettingsDto)
  display_settings?: UpdateDisplaySettingsDto;
}
