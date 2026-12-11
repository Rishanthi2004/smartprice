import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  MAX_OFFER_DISPLAY_DURATION_SECONDS,
  MAX_REPEAT_AFTER_SECONDS,
  MIN_OFFER_DISPLAY_DURATION_SECONDS,
  MIN_REPEAT_AFTER_SECONDS,
  OFFER_EFFECTIVE_STATUSES,
  OFFER_KINDS,
  OFFER_STATUSES,
  PROMOTION_TYPES,
  type OfferEffectiveStatus,
  type OfferKind,
  type OfferStatus,
  type PromotionType,
} from '@smartprice/shared';

export class ListOffersQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['ALL', ...OFFER_EFFECTIVE_STATUSES])
  status?: 'ALL' | OfferEffectiveStatus;

  @IsOptional()
  @IsIn(['ALL', ...PROMOTION_TYPES])
  type?: 'ALL' | PromotionType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class CreateOfferDto {
  @IsOptional()
  @IsIn(PROMOTION_TYPES)
  promotion_type?: PromotionType;

  @IsOptional()
  @IsIn(OFFER_KINDS)
  offer_kind?: OfferKind;

  @IsOptional()
  @IsObject()
  offer_config?: Record<string, unknown> | null;

  @IsOptional()
  @ValidateIf((o: CreateOfferDto) => o.promotion_type !== 'POSTER')
  @IsString()
  @MinLength(1, { message: 'Offer title is required' })
  @MaxLength(180)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsOptional()
  @ValidateIf(
    (o: CreateOfferDto) =>
      o.promotion_type !== 'POSTER' && (!o.offer_kind || o.offer_kind === 'DAILY'),
  )
  @IsString()
  @MinLength(1, { message: 'Product name is required' })
  @MaxLength(255)
  product_name?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500000)
  image_url?: string | null;

  @IsOptional()
  @ValidateIf(
    (o: CreateOfferDto) =>
      o.promotion_type !== 'POSTER' && (!o.offer_kind || o.offer_kind === 'DAILY'),
  )
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Original price must be greater than zero' })
  original_price?: number | null;

  @IsOptional()
  @ValidateIf(
    (o: CreateOfferDto) =>
      o.promotion_type !== 'POSTER' && o.offer_kind !== 'BOGO',
  )
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Offer price must be greater than zero' })
  offer_price?: number | null;

  @IsOptional()
  @ValidateIf(
    (o: CreateOfferDto) =>
      o.discount_percentage !== null && o.discount_percentage !== undefined,
  )
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Discount percentage must be greater than 0' })
  @Max(99.99, { message: 'Discount percentage must be less than 100' })
  discount_percentage?: number | null;

  @IsOptional()
  @ValidateIf(
    (o: CreateOfferDto) =>
      o.promotion_type !== 'POSTER' ||
      (o.starts_at !== null && o.starts_at !== undefined && o.starts_at !== ''),
  )
  @IsISO8601({}, { message: 'Start date and time must be a valid ISO timestamp' })
  starts_at?: string | null;

  @IsOptional()
  @ValidateIf(
    (o: CreateOfferDto) =>
      o.promotion_type !== 'POSTER' ||
      (o.ends_at !== null && o.ends_at !== undefined && o.ends_at !== ''),
  )
  @IsISO8601({}, { message: 'End date and time must be a valid ISO timestamp' })
  ends_at?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_OFFER_DISPLAY_DURATION_SECONDS)
  @Max(MAX_OFFER_DISPLAY_DURATION_SECONDS)
  display_duration_seconds?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(MIN_REPEAT_AFTER_SECONDS)
  @Max(MAX_REPEAT_AFTER_SECONDS)
  repeat_after_seconds?: number;

  @IsOptional()
  @ValidateIf(
    (o: CreateOfferDto) =>
      o.background_color !== null &&
      o.background_color !== undefined &&
      o.background_color !== '',
  )
  @IsString()
  @Matches(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, {
    message: 'Background color must be a valid hex color (e.g. #065F46)',
  })
  background_color?: string | null;

  @IsOptional()
  @IsIn(OFFER_STATUSES)
  status?: OfferStatus;
}

export class UpdateOfferDto extends CreateOfferDto {}

export class UpdateOfferStatusDto {
  @IsIn(OFFER_STATUSES)
  status!: OfferStatus;
}
