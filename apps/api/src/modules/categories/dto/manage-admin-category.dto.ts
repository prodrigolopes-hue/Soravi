import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsString, IsUUID, Length, MaxLength } from "class-validator";

export class SetCategoryDescriptionDto {
  @IsString()
  @MaxLength(500)
  description!: string;
}

export class CreateAdminCategoryDto {
  @IsString()
  @Length(1, 120)
  name!: string;
}

export class SetAdminCategoryActiveDto {
  @IsBoolean()
  isActive!: boolean;

  @IsBoolean()
  expectedActive!: boolean;
}

export class EditAdminCategoryDto {
  @IsString()
  @Length(1, 120)
  expectedName!: string;

  @IsString()
  @Length(1, 120)
  name!: string;
}

export class SplitAdminCategoryDto {
  @IsString()
  @Length(1, 120)
  expectedName!: string;

  @IsString()
  @Length(1, 120)
  originalName!: string;

  @IsString()
  @Length(1, 120)
  newName!: string;

  @IsArray()
  @ArrayMaxSize(1000)
  @ArrayUnique()
  @IsUUID("4", { each: true })
  professionalProfileIds!: string[];
}
