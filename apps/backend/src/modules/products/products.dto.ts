import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class ListProductsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsUUID()
  category_id?: string;

  @IsOptional()
  @IsIn(['ALL', 'ACTIVE', 'INACTIVE'])
  status?: 'ALL' | 'ACTIVE' | 'INACTIVE';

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

export class CreateProductDto {
  @IsString()
  @MinLength(1, { message: 'Product name is mandatory' })
  @MaxLength(255)
  product_name!: string;

  @IsUUID('4', { message: 'Valid category is required' })
  category_id!: string;

  @IsString()
  @MinLength(1, { message: 'Unit is mandatory' })
  @MaxLength(32)
  unit!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'Selling price must be a non-negative monetary value' })
  selling_price!: number;

  @IsOptional()
  @ValidateIf((o: CreateProductDto) => o.offer_price !== null && o.offer_price !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Offer price must be greater than zero' })
  offer_price?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sku?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500000)
  image_url?: string | null;

  @IsOptional()
  @IsBoolean()
  display_enabled?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  display_order?: number;
}

export class UpdateProductDto {
  @IsString()
  @MinLength(1, { message: 'Product name is mandatory' })
  @MaxLength(255)
  product_name!: string;

  @IsUUID('4', { message: 'Valid category is required' })
  category_id!: string;

  @IsString()
  @MinLength(1, { message: 'Unit is mandatory' })
  @MaxLength(32)
  unit!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sku?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500000)
  image_url?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'Selling price must be a non-negative monetary value' })
  selling_price?: number;

  @IsOptional()
  @ValidateIf((o: UpdateProductDto) => o.offer_price !== null && o.offer_price !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Offer price must be greater than zero' })
  offer_price?: number | null;

  @IsOptional()
  @IsBoolean()
  display_enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  display_order?: number;
}

export class UpdateProductStatusDto {
  @IsBoolean()
  is_active!: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'Selling price must be a non-negative monetary value' })
  selling_price?: number;

  @IsOptional()
  @ValidateIf((o: UpdateProductDto) => o.offer_price !== null && o.offer_price !== undefined)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Offer price must be greater than zero' })
  offer_price?: number | null;

  @IsOptional()
  @IsBoolean()
  display_enabled?: boolean;
}

export class UpdateProductPriceDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0, { message: 'Selling price must be a non-negative monetary value' })
  selling_price!: number;

  @IsOptional()
  @ValidateIf(
    (o: UpdateProductPriceDto) => o.offer_price !== null && o.offer_price !== undefined,
  )
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01, { message: 'Offer price must be greater than zero' })
  offer_price?: number | null;

  @IsBoolean({ message: 'confirm_change confirmation is required' })
  confirm_change!: boolean;
}

export class ListPriceHistoryQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsUUID()
  product_id?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  from_date?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  to_date?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class DeletePriceHistoryRangeDto {
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'from_date is required in YYYY-MM-DD format',
  })
  from_date!: string;

  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'to_date is required in YYYY-MM-DD format',
  })
  to_date!: string;
}
