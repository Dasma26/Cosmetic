import { Module } from '@nestjs/common';
import { AdminCatalogController, CatalogController, CustomerCatalogController } from './catalog.controller';
import { CategoriesService, ReviewsService } from './categories-reviews.service';
import { ProductsService } from './products.service';

@Module({
  controllers: [CatalogController, CustomerCatalogController, AdminCatalogController],
  providers: [ProductsService, CategoriesService, ReviewsService],
  exports: [ProductsService],
})
export class CatalogModule {}
