import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Patch, Post, Put, Query, Redirect, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";

import { Role } from "../../generated/prisma/client";
import { Roles } from "../auth/decorators/roles.decorator";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import { RolesGuard } from "../auth/guards/roles.guard";

import { CreateAdminCategoryDto, EditAdminCategoryDto, SetAdminCategoryActiveDto, SetCategoryDescriptionDto, SplitAdminCategoryDto } from "./dto/manage-admin-category.dto";
import { CategoriesService } from "./categories.service";
import { CATEGORY_CARD_IMAGE_LIMIT, CategoryCardImageService } from "./category-card-image.service";
import { CategoriesAdminListResponseDto } from "./dto/categories-admin-list-response.dto";
import { CategoriesAdminQueryDto } from "./dto/categories-admin-query.dto";
import { CategoryResponseDto } from "./dto/category-response.dto";
import { SetCategoryFeaturedDto } from "./dto/set-category-featured.dto";

@Controller("categories")
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService, private readonly cardImageService: CategoryCardImageService) {}

  @Get()
  findAll(): Promise<CategoryResponseDto[]> {
    return this.categoriesService.findActiveCategories();
  }

  @Get(":id/card-image")
  @Header("Cache-Control", "no-store")
  @Header("Cross-Origin-Resource-Policy", "cross-origin")
  @Redirect(undefined, 302)
  async cardImage(@Param("id", ParseUUIDPipe) id: string) {
    return { url: await this.cardImageService.readUrl(id) };
  }

  @Get("admin")
  @Roles(Role.ADMIN)
  @UseGuards(
    AccessTokenGuard,
    RolesGuard,
  )
  findAdminCategories(
    @Query() query: CategoriesAdminQueryDto,
  ): Promise<CategoriesAdminListResponseDto> {
    return this.categoriesService.findAllAdminCategories(query);
  }

  @Post("admin")
  @Roles(Role.ADMIN)
  @UseGuards(AccessTokenGuard, RolesGuard)
  createAdminCategory(@Body() input: CreateAdminCategoryDto) {
    return this.categoriesService.createAdminCategory(input.name);
  }

  @Patch("admin/:id/active")
  @Roles(Role.ADMIN)
  @UseGuards(AccessTokenGuard, RolesGuard)
  setActive(@Param("id", ParseUUIDPipe) id: string, @Body() input: SetAdminCategoryActiveDto) {
    return this.categoriesService.setActive(id, input.isActive, input.expectedActive);
  }

  @Patch("admin/:id/description")
  @Roles(Role.ADMIN)
  @UseGuards(AccessTokenGuard, RolesGuard)
  setDescription(@Param("id", ParseUUIDPipe) id: string, @Body() input: SetCategoryDescriptionDto) {
    return this.categoriesService.setDescription(id, input.description);
  }

  @Put("admin/:id/card-image")
  @Roles(Role.ADMIN)
  @UseGuards(AccessTokenGuard, RolesGuard)
  @UseInterceptors(FileInterceptor("image", { storage: memoryStorage(), limits: { files: 1, fields: 0, fileSize: CATEGORY_CARD_IMAGE_LIMIT } }))
  setCardImage(@Param("id", ParseUUIDPipe) id: string, @UploadedFile() file: { buffer: Buffer; mimetype: string } | undefined) {
    return this.cardImageService.replace(id, file);
  }
  @Get("admin/:id/split-preview")
  @Roles(Role.ADMIN)
  @UseGuards(AccessTokenGuard, RolesGuard)
  splitPreview(@Param("id", ParseUUIDPipe) id: string) {
    return this.categoriesService.splitPreview(id);
  }

  @Patch("admin/:id")
  @Roles(Role.ADMIN)
  @UseGuards(AccessTokenGuard, RolesGuard)
  editName(@Param("id", ParseUUIDPipe) id: string, @Body() input: EditAdminCategoryDto) {
    return this.categoriesService.editName(id, input.name, input.expectedName);
  }

  @Patch("admin/:id/featured")
  @Roles(Role.ADMIN)
  @UseGuards(AccessTokenGuard, RolesGuard)
  setFeatured(@Param("id", ParseUUIDPipe) id: string, @Body() input: SetCategoryFeaturedDto) {
    return this.categoriesService.setFeatured(id, input.isFeatured);
  }

  @Post("admin/:id/split")
  @Roles(Role.ADMIN)
  @UseGuards(AccessTokenGuard, RolesGuard)
  split(@Param("id", ParseUUIDPipe) id: string, @Body() input: SplitAdminCategoryDto) {
    return this.categoriesService.split(id, input);
  }

}
