import { Transform } from "class-transformer";
import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

export class UpdateUnverifiedEmailDto {
  @Transform(({ value }: { value: unknown }) => typeof value === "string" ? value.trim() : value)
  @IsEmail({}, { message: "Informe um e-mail válido." })
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(1, { message: "Informe sua senha atual." })
  @MaxLength(128)
  currentPassword!: string;
}
