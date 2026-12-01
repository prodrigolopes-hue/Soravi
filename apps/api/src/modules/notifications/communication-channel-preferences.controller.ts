import { Body, Controller, Get, Patch, UseGuards } from "@nestjs/common";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { IsBoolean, IsIn } from "class-validator";
import { PrismaService } from "../../database/prisma.service";
import { CommunicationChannel, NotificationType } from "../../generated/prisma/client";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import { AuthenticatedUser } from "../auth/interfaces/authenticated-user.interface";

const EVENTS = [NotificationType.OPPORTUNITY_CREATED, NotificationType.PROPOSAL_CREATED, NotificationType.PROFESSIONAL_REGISTRATION_REMINDER] as const;
class ChannelPreferenceDto {
  @IsIn([CommunicationChannel.WHATSAPP, CommunicationChannel.EMAIL]) channel!: CommunicationChannel;
  @IsBoolean() enabled!: boolean;
}
@Controller("users/me/communication-channel-preferences")
@UseGuards(AccessTokenGuard, ThrottlerGuard)
@Throttle({ default: { limit: 20, ttl: 60_000 } })
export class CommunicationChannelPreferencesController {
  constructor(private readonly prisma: PrismaService) {}
  @Get()
  async get(@CurrentUser() user: AuthenticatedUser) {
    const rows = await this.prisma.communicationPreference.findMany({ where: { userId: user.id, eventType: { in: [...EVENTS] } }, select: { channel: true, eventType: true, enabled: true } });
    const getChannel = (channel: CommunicationChannel) => {
      const values = EVENTS.map((eventType) => rows.find((p) => p.channel === channel && p.eventType === eventType)?.enabled ?? (channel === CommunicationChannel.EMAIL && eventType === NotificationType.PROFESSIONAL_REGISTRATION_REMINDER));
      return values.every(Boolean) ? "enabled" : values.every((value) => !value) ? "disabled" : "mixed";
    };
    return { whatsapp: getChannel(CommunicationChannel.WHATSAPP), email: getChannel(CommunicationChannel.EMAIL) };
  }
  @Patch()
  async update(@CurrentUser() user: AuthenticatedUser, @Body() input: ChannelPreferenceDto) {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      for (const eventType of EVENTS) {
        const identity = { userId: user.id, channel: input.channel, eventType };
        const current = await tx.communicationPreference.findUnique({ where: { userId_channel_eventType: identity }, select: { enabled: true } });
        await tx.communicationPreference.upsert({ where: { userId_channel_eventType: identity }, create: { ...identity, enabled: input.enabled, consentVersion: "communications-account-v1", consentPurpose: "Comunicações sobre conta, solicitações, oportunidades e propostas", consentSource: "account-settings", optedInAt: input.enabled ? now : null, optedOutAt: input.enabled ? null : now }, update: { enabled: input.enabled, consentVersion: "communications-account-v1", consentPurpose: "Comunicações sobre conta, solicitações, oportunidades e propostas", consentSource: "account-settings", ...(current?.enabled !== input.enabled ? input.enabled ? { optedInAt: now, optedOutAt: null } : { optedOutAt: now } : {}) } });
      }
    });
    return { channel: input.channel, enabled: input.enabled };
  }
}
