import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ListCategoriesQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['ALL', 'ACTIVE', 'INACTIVE'])
  status?: 'ALL' | 'ACTIVE' | 'INACTIVE';
}

export class CreateCategoryDto {
  @IsString()
  @MinLength(1, { message: 'Category name is mandatory' })
  @MaxLength(160)
  category_name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort_order?: number;
}

export class UpdateCategoryDto {
  @IsString()
  @MinLength(1, { message: 'Category name is mandatory' })
  @MaxLength(160)
  category_name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sort_order?: number;
}

export class UpdateCategoryStatusDto {
  @IsBoolean()
  is_active!: boolean;
}
