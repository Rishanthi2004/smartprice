import {
  Body,
  Controller,
  Delete,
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
  CreateProductDto,
  ListProductsQueryDto,
  UpdateProductDto,
  UpdateProductPriceDto,
  UpdateProductStatusDto,
} from './products.dto';
import { ProductsService } from './products.service';

@Controller('products')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('STORE_OWNER')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ListProductsQueryDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.productsService.listProducts(storeId, query);
    return { success: true, data };
  }

  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.productsService.createProduct(storeId, user.userId, dto);
    return {
      success: true,
      message: 'Product created successfully',
      data,
    };
  }

  @Get(':id')
  async getOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.productsService.getProductById(storeId, id);
    return { success: true, data };
  }

  @Put(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.productsService.updateProduct(storeId, user.userId, id, dto);
    return {
      success: true,
      message: 'Product updated successfully',
      data,
    };
  }

  @Patch(':id/status')
  async updateStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductStatusDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.productsService.updateProductStatus(
      storeId,
      user.userId,
      id,
      dto,
    );
    return {
      success: true,
      message: 'Product status updated',
      data,
    };
  }

  @Put(':id/price')
  async updatePrice(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductPriceDto,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.productsService.updateProductPrice(
      storeId,
      user.userId,
      id,
      dto,
    );
    return {
      success: true,
      message: 'Price updated successfully',
      data,
    };
  }

  @Get(':id/price-history')
  async priceHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.productsService.getProductPriceHistory(storeId, id);
    return { success: true, data };
  }

  @Delete(':id')
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const storeId = this.requireStoreId(user);
    const data = await this.productsService.softDeleteProduct(storeId, user.userId, id);
    return {
      success: true,
      message: 'Product deleted successfully (price history preserved)',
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
