import { GUARDS_METADATA } from "@nestjs/common/constants";
import { ThrottlerGuard } from "@nestjs/throttler";
import { CommunicationChannel, NotificationType, Role } from "../../generated/prisma/client";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import { CommunicationChannelPreferencesController } from "./communication-channel-preferences.controller";

describe("preferências gerais por canal", () => {
  const preference = { findMany: jest.fn(), findUnique: jest.fn(), upsert: jest.fn() };
  const prisma = { communicationPreference: preference, $transaction: jest.fn() };
  const controller = new CommunicationChannelPreferencesController(prisma as never);
  const user = { id: "user", sessionId: "session", roles: [Role.CUSTOMER], phoneVerifiedAt: null };
  beforeEach(() => { jest.resetAllMocks(); prisma.$transaction.mockImplementation(async (fn) => fn({ communicationPreference: preference })); });
  it("exige autenticação e limita requisições", () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, CommunicationChannelPreferencesController) as unknown[];
    expect(guards).toEqual(expect.arrayContaining([AccessTokenGuard, ThrottlerGuard]));
  });
  it("indica preferências diferentes sem sobrescrevê-las", async () => {
    preference.findMany.mockResolvedValue([{ channel: CommunicationChannel.WHATSAPP, eventType: NotificationType.OPPORTUNITY_CREATED, enabled: true }]);
    await expect(controller.get(user)).resolves.toEqual({ whatsapp: "mixed", email: "disabled" });
    expect(preference.upsert).not.toHaveBeenCalled();
  });
  it("desativa todos os tipos somente do canal escolhido", async () => {
    preference.findUnique.mockResolvedValue({ enabled: true });
    await controller.update(user, { channel: CommunicationChannel.WHATSAPP, enabled: false });
    expect(preference.upsert).toHaveBeenCalledTimes(3);
    for (const [input] of preference.upsert.mock.calls) expect(input).toEqual(expect.objectContaining({ where: expect.objectContaining({ userId_channel_eventType: expect.objectContaining({ userId: "user", channel: CommunicationChannel.WHATSAPP }) }), update: expect.objectContaining({ enabled: false, optedOutAt: expect.any(Date) }) }));
  });
});
