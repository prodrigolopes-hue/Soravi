import { CommunicationChannel, Role, UserStatus } from "../../generated/prisma/client";
import { Logger } from "@nestjs/common";
import { ProfessionalRegistrationReminderProcessor } from "./professional-registration-reminder.processor";

const sendEmail = jest.fn();
jest.mock("resend", () => ({ Resend: jest.fn().mockImplementation(() => ({ emails: { send: (...args: unknown[]) => sendEmail(...args) } })) }));

describe("envio de lembretes de cadastro", () => {
  const user = { id: "user", createdAt: new Date("2020-01-01"), status: UserStatus.ACTIVE, deletedAt: null, email: "test@example.com", emailNormalized: "test@example.com", emailVerifiedAt: null, phoneNormalized: "+5521999999999", phoneVerifiedAt: new Date(), personalIdentity: null, roles: [{ role: Role.PROFESSIONAL }], legalAcceptances: [{ id: "terms" }], communicationPreferences: [{ channel: CommunicationChannel.WHATSAPP, enabled: true }, { channel: CommunicationChannel.EMAIL, enabled: true }], professionalProfile: { deletedAt: null, verificationStatus: "NOT_STARTED", identityVerificationAttempts: [] } };
  const db = { user: { findMany: jest.fn(), findUnique: jest.fn() }, professionalRegistrationReminder: { createMany: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), update: jest.fn() } };
  const configValues: Record<string, string> = { REGISTRATION_REMINDERS_ENABLED: "true", REGISTRATION_REMINDERS_TEST_EMAILS: "test@example.com", REGISTRATION_REMINDERS_TEST_PHONES: "+5521999999999", FRONTEND_PUBLIC_URL: "https://staging.example.com", RESEND_API_KEY: "test", PASSWORD_RESET_EMAIL_FROM: "test@example.com", META_WHATSAPP_REGISTRATION_REMINDER_TEMPLATE_NAME: "reminder_test", META_WHATSAPP_NOTIFICATION_GRAPH_API_VERSION: "v1.0", META_WHATSAPP_NOTIFICATION_PHONE_NUMBER_ID: "id", META_WHATSAPP_NOTIFICATION_ACCESS_TOKEN: "token" };
  const config = { get: jest.fn((key: string, fallback?: string) => configValues[key] ?? fallback), getOrThrow: jest.fn((key: string) => { if (!configValues[key]) throw new Error("missing"); return configValues[key]; }) };
  const processor = new ProfessionalRegistrationReminderProcessor(db as never, config as never);
  beforeEach(() => { jest.clearAllMocks(); configValues.REGISTRATION_REMINDERS_ENABLED = "true"; delete configValues.REGISTRATION_REMINDERS_LEGACY_WHATSAPP_PHONES; delete configValues.REGISTRATION_REMINDERS_LEGACY_CUTOFF_AT; db.user.findMany.mockResolvedValue([user]); db.user.findUnique.mockResolvedValue(user); db.professionalRegistrationReminder.createMany.mockResolvedValue({ count: 1 }); db.professionalRegistrationReminder.findMany.mockResolvedValue([{ id: "reminder", userId: "user", milestone: 7 }]); db.professionalRegistrationReminder.updateMany.mockResolvedValue({ count: 1 }); db.professionalRegistrationReminder.update.mockResolvedValue({}); sendEmail.mockResolvedValue({ data: { id: "mail-id" }, error: null }); });
  afterEach(() => jest.restoreAllMocks());

  it("não envia quando a funcionalidade está desligada", async () => {
    configValues.REGISTRATION_REMINDERS_ENABLED = "false";
    await processor.run();
    expect(db.user.findMany).not.toHaveBeenCalled();
  });
  it("não envia por nenhum canal se não houver aceite dos termos", async () => {
    const noTerms = { ...user, legalAcceptances: [] };
    db.user.findMany.mockResolvedValue([noTerms]); db.user.findUnique.mockResolvedValue(noTerms);
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(db.professionalRegistrationReminder.createMany).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled(); expect(sendEmail).not.toHaveBeenCalled();
  });
  it("registra somente o marco mais recente e usa WhatsApp autorizado", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: "wa-id" }] }) } as Response);
    await processor.run();
    expect(db.professionalRegistrationReminder.createMany).toHaveBeenCalledWith({ data: [{ userId: "user", milestone: 7 }], skipDuplicates: true });
    expect(db.professionalRegistrationReminder.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "SENT", channel: "WHATSAPP", providerMessageId: "wa-id" }) }));
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it("usa e-mail quando não há autorização para WhatsApp", async () => {
    const emailOnly = { ...user, communicationPreferences: [{ channel: CommunicationChannel.EMAIL, enabled: true }] };
    db.user.findMany.mockResolvedValue([emailOnly]); db.user.findUnique.mockResolvedValue(emailOnly);
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(sendEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "test@example.com", text: expect.stringContaining("https://staging.example.com/entrar") }));
    expect(db.professionalRegistrationReminder.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ channel: "EMAIL" }) }));
  });
  it("não envia a conta antiga sem aceite mesmo quando está na lista de exceção", async () => {
    configValues.REGISTRATION_REMINDERS_LEGACY_WHATSAPP_PHONES = "+5521999999999";
    configValues.REGISTRATION_REMINDERS_LEGACY_CUTOFF_AT = "2025-01-01T00:00:00Z";
    const legacy = { ...user, communicationPreferences: [] };
    db.user.findMany.mockResolvedValue([legacy]); db.user.findUnique.mockResolvedValue(legacy);
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });
  it("não aplica exceção a quem recusou WhatsApp", async () => {
    configValues.REGISTRATION_REMINDERS_LEGACY_WHATSAPP_PHONES = "+5521999999999";
    configValues.REGISTRATION_REMINDERS_LEGACY_CUTOFF_AT = "2025-01-01T00:00:00Z";
    const optedOut = { ...user, communicationPreferences: [{ channel: CommunicationChannel.WHATSAPP, enabled: false }, { channel: CommunicationChannel.EMAIL, enabled: true }] };
    db.user.findMany.mockResolvedValue([optedOut]); db.user.findUnique.mockResolvedValue(optedOut);
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(fetchSpy).not.toHaveBeenCalled(); expect(sendEmail).toHaveBeenCalledTimes(1);
  });
  it("não aplica exceção a contas criadas depois do marco configurado", async () => {
    configValues.REGISTRATION_REMINDERS_LEGACY_WHATSAPP_PHONES = "+5521999999999";
    configValues.REGISTRATION_REMINDERS_LEGACY_CUTOFF_AT = "2019-01-01T00:00:00Z";
    const newer = { ...user, communicationPreferences: [{ channel: CommunicationChannel.EMAIL, enabled: true }] };
    db.user.findMany.mockResolvedValue([newer]); db.user.findUnique.mockResolvedValue(newer);
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(fetchSpy).not.toHaveBeenCalled(); expect(sendEmail).toHaveBeenCalledTimes(1);
  });
  it("usa e-mail quando o WhatsApp rejeita definitivamente a mensagem", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 400 } as Response);
    await processor.run();
    expect(sendEmail).toHaveBeenCalledTimes(1);
    expect(db.professionalRegistrationReminder.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ channel: "EMAIL" }) }));
  });
  it("registra somente os códigos numéricos da rejeição da Meta", async () => {
    const log = jest.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    jest.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 400, json: async () => ({ error: { code: 132001, error_subcode: 7, message: "dados privados" } }) } as Response);
    await processor.run();
    expect(log).toHaveBeenCalledWith(expect.stringContaining("HTTP 400, código 132001, subcódigo 7"));
    expect(JSON.stringify(log.mock.calls)).not.toContain("dados privados");
  });
  it("respeita a recusa de e-mail e não usa telefone não verificado", async () => {
    const optedOut = { ...user, phoneVerifiedAt: null, communicationPreferences: [{ channel: CommunicationChannel.EMAIL, enabled: false }, { channel: CommunicationChannel.WHATSAPP, enabled: true }] };
    db.user.findMany.mockResolvedValue([optedOut]); db.user.findUnique.mockResolvedValue(optedOut);
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(db.professionalRegistrationReminder.createMany).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled(); expect(sendEmail).not.toHaveBeenCalled();
  });
  it("não envia a pessoas fora da lista de teste", async () => {
    db.user.findMany.mockResolvedValue([{ ...user, emailNormalized: "other@example.com", phoneNormalized: "+5521888888888" }]);
    db.professionalRegistrationReminder.findMany.mockResolvedValue([]);
    await processor.run();
    expect(db.professionalRegistrationReminder.createMany).not.toHaveBeenCalled(); expect(sendEmail).not.toHaveBeenCalled();
  });
  it("não envia e-mail alternativo se o resultado do WhatsApp for incerto", async () => {
    jest.spyOn(global, "fetch").mockRejectedValue(new Error("timeout"));
    await processor.run();
    expect(sendEmail).not.toHaveBeenCalled();
    expect(db.professionalRegistrationReminder.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "FAILED" }) }));
  });
  it("não envia se outra instância já assumiu o lembrete", async () => {
    db.professionalRegistrationReminder.updateMany.mockResolvedValue({ count: 0 });
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(fetchSpy).not.toHaveBeenCalled(); expect(sendEmail).not.toHaveBeenCalled();
  });
  it("confere novamente as preferências depois de assumir o lembrete", async () => {
    const optOut = { ...user, communicationPreferences: [{ channel: CommunicationChannel.WHATSAPP, enabled: false }, { channel: CommunicationChannel.EMAIL, enabled: false }] };
    db.user.findUnique.mockResolvedValueOnce(user).mockResolvedValueOnce(optOut);
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(fetchSpy).not.toHaveBeenCalled(); expect(sendEmail).not.toHaveBeenCalled();
    expect(db.professionalRegistrationReminder.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "CANCELLED" }) }));
  });
  it("não envia ao concluir o cadastro antes do processamento", async () => {
    db.user.findUnique.mockResolvedValue({ ...user, personalIdentity: { id: "cpf" }, emailVerifiedAt: new Date(), professionalProfile: { deletedAt: null, verificationStatus: "PENDING", identityVerificationAttempts: [{ status: "CLOSED", result: "CONFIRMED", requiresSelfie: false, evidenceReferences: [] }] } });
    const fetchSpy = jest.spyOn(global, "fetch");
    await processor.run();
    expect(fetchSpy).not.toHaveBeenCalled(); expect(sendEmail).not.toHaveBeenCalled();
    expect(db.professionalRegistrationReminder.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: "CANCELLED" }) }));
  });
});
