import { Body, Controller, Get, Patch, UseGuards } from "@nestjs/common";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { IsBoolean } from "class-validator";
import { PrismaService } from "../../database/prisma.service";
import { CommunicationChannel, NotificationType } from "../../generated/prisma/client";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import { AuthenticatedUser } from "../auth/interfaces/authenticated-user.interface";

class ReminderPreferencesDto {
  @IsBoolean() whatsapp!: boolean;
  @IsBoolean() email!: boolean;
}

@Controller("users/me/professional-registration-reminder-preferences")
@UseGuards(AccessTokenGuard, ThrottlerGuard)
@Throttle({ default: { limit: 20, ttl: 60_000 } })
export class ProfessionalRegistrationReminderPreferencesController {
  constructor(private readonly prisma: PrismaService) {}
  @Get()
  async get(@CurrentUser() user: AuthenticatedUser) {
    const rows = await this.prisma.communicationPreference.findMany({ where: { userId: user.id, eventType: NotificationType.PROFESSIONAL_REGISTRATION_REMINDER }, select: { channel: true, enabled: true } });
    return { whatsapp: rows.find((p) => p.channel === CommunicationChannel.WHATSAPP)?.enabled ?? false, email: rows.find((p) => p.channel === CommunicationChannel.EMAIL)?.enabled ?? false };
  }
  @Patch()
  async update(@CurrentUser() user: AuthenticatedUser, @Body() input: ReminderPreferencesDto) {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const [channel, enabled] of [[CommunicationChannel.WHATSAPP, input.whatsapp], [CommunicationChannel.EMAIL, input.email]] as const) {
        const identity = { userId: user.id, channel, eventType: NotificationType.PROFESSIONAL_REGISTRATION_REMINDER };
        const current = await tx.communicationPreference.findUnique({ where: { userId_channel_eventType: identity }, select: { enabled: true } });
        await tx.communicationPreference.upsert({ where: { userId_channel_eventType: identity }, create: { ...identity, enabled, consentVersion: "registration-reminders-v1", consentPurpose: "Lembretes para concluir cadastro profissional", consentSource: "account-settings", optedInAt: enabled ? now : null, optedOutAt: enabled ? null : now }, update: { enabled, consentVersion: "registration-reminders-v1", consentPurpose: "Lembretes para concluir cadastro profissional", consentSource: "account-settings", ...(current?.enabled !== enabled ? enabled ? { optedInAt: now, optedOutAt: null } : { optedOutAt: now } : {}) } });
      }
    });
    return { whatsapp: input.whatsapp, email: input.email };
  }
}
