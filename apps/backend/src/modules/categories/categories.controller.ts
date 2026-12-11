import {
  Body,
  Controller,
  ForbiddenException,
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
import {
  CreateCategoryDto,
  ListCategoriesQueryDto,
  UpdateCategoryDto,
  UpdateCategoryStatusDto,
} from './categories.dto';
import { CategoriesService } from './categories.service';

@Controller('categories')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STORE_OWNER')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListCategoriesQueryDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.categoriesService.listCategories(storeId, query);
    return { success: true, data };
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateCategoryDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.categoriesService.createCategory(storeId, user.userId, dto);
    return {
      success: true,
      message: 'Category created successfully',
      data,
    };
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.categoriesService.updateCategory(
      storeId,
      user.userId,
      id,
      dto,
    );
    return {
      success: true,
      message: 'Category updated successfully',
      data,
    };
  }

  @Patch(':id/status')
  async updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCategoryStatusDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.categoriesService.updateCategoryStatus(
      storeId,
      user.userId,
      id,
      dto,
    );
    return {
      success: true,
      message: 'Category status updated',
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
