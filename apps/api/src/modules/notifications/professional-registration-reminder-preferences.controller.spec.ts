import { GUARDS_METADATA } from "@nestjs/common/constants";
import { ThrottlerGuard } from "@nestjs/throttler";
import { CommunicationChannel, NotificationType, Role } from "../../generated/prisma/client";
import { AccessTokenGuard } from "../auth/guards/access-token.guard";
import { ProfessionalRegistrationReminderPreferencesController } from "./professional-registration-reminder-preferences.controller";

describe("preferências de lembretes profissionais", () => {
  const preference = { findMany: jest.fn(), findUnique: jest.fn(), upsert: jest.fn() };
  const prisma = { communicationPreference: preference, $transaction: jest.fn() };
  const controller = new ProfessionalRegistrationReminderPreferencesController(prisma as never);
  const user = { id: "user", sessionId: "session", roles: [Role.PROFESSIONAL], phoneVerifiedAt: null };
  beforeEach(() => { jest.resetAllMocks(); prisma.$transaction.mockImplementation(async (fn) => fn({ communicationPreference: preference })); });
  it("exige autenticação e limita requisições", () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, ProfessionalRegistrationReminderPreferencesController) as unknown[];
    expect(guards).toEqual(expect.arrayContaining([AccessTokenGuard, ThrottlerGuard]));
  });
  it("não habilita WhatsApp sem escolha explícita", async () => {
    preference.findMany.mockResolvedValue([]);
    await expect(controller.get(user)).resolves.toEqual({ whatsapp: false, email: false });
  });
  it("salva opções separadas para o usuário autenticado", async () => {
    preference.findUnique.mockResolvedValue(null);
    await controller.update(user, { whatsapp: true, email: false });
    expect(preference.upsert).toHaveBeenCalledTimes(2);
    expect(preference.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ userId: "user", channel: CommunicationChannel.WHATSAPP, eventType: NotificationType.PROFESSIONAL_REGISTRATION_REMINDER, enabled: true, optedInAt: expect.any(Date) }) }));
    expect(preference.upsert).toHaveBeenCalledWith(expect.objectContaining({ create: expect.objectContaining({ userId: "user", channel: CommunicationChannel.EMAIL, enabled: false, optedOutAt: expect.any(Date) }) }));
  });
});
