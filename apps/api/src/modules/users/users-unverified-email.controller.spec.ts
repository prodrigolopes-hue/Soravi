import { GUARDS_METADATA } from "@nestjs/common/constants";
import { ThrottlerGuard } from "@nestjs/throttler";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import { UpdateUnverifiedEmailDto } from "./dto/update-unverified-email.dto";
import { UsersUnverifiedEmailController } from "./users-unverified-email.controller";

describe("correção de e-mail pendente", () => {
  it("exige sessão autenticada e limita tentativas", () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, UsersUnverifiedEmailController.prototype.update) as unknown[];
    expect(guards).toEqual(expect.arrayContaining([AccessTokenGuard, ThrottlerGuard]));
  });
  it("valida endereço e exige senha", async () => {
    const invalid = plainToInstance(UpdateUnverifiedEmailDto, { email: "inválido", currentPassword: "" });
    expect((await validate(invalid)).map((error) => error.property)).toEqual(expect.arrayContaining(["email", "currentPassword"]));
    const valid = plainToInstance(UpdateUnverifiedEmailDto, { email: " teste@example.com ", currentPassword: "senha" });
    expect(await validate(valid)).toHaveLength(0);
    expect(valid.email).toBe("teste@example.com");
  });
});
