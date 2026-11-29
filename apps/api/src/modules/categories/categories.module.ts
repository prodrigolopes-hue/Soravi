import { Module } from "@nestjs/common";

import { PrismaModule } from "../../database/prisma.module";
import { AccessTokenModule } from "../auth/access-token.module";
import { StorageModule } from "../../storage/storage.module";
import { CategoriesController } from "./categories.controller";
import { CategoriesService } from "./categories.service";
import { CategoryCardImageService } from "./category-card-image.service";

@Module({
  imports: [PrismaModule, AccessTokenModule, StorageModule],
  controllers: [CategoriesController],
  providers: [CategoriesService, CategoryCardImageService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
