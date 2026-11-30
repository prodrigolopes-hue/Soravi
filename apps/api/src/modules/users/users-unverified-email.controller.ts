import { Body, Controller, HttpCode, HttpStatus, Patch, UseGuards } from "@nestjs/common";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import { AuthenticatedUser } from "../auth/interfaces/authenticated-user.interface";
import { UpdateUnverifiedEmailDto } from "./dto/update-unverified-email.dto";
import { UsersUnverifiedEmailService } from "./users-unverified-email.service";

@Controller("users")
export class UsersUnverifiedEmailController {
  constructor(private readonly service: UsersUnverifiedEmailService) {}
  @Patch("me/unverified-email")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(AccessTokenGuard, ThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  update(@CurrentUser() user: AuthenticatedUser, @Body() input: UpdateUnverifiedEmailDto): Promise<void> {
    return this.service.update(user.id, user.sessionId, input);
  }
}
