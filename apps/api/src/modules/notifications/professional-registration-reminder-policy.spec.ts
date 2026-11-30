import { dueRegistrationReminder, registrationReminderAction, type RegistrationReminderFacts } from "./professional-registration-reminder-policy";

const completedIdentity = { status: "CLOSED", result: "CONFIRMED", documentSubmitted: false, requiresSelfie: true, selfieSubmitted: false };
const base: RegistrationReminderFacts = { createdAt: new Date("2026-01-01T00:00:00Z"), accountStatus: "ACTIVE", deleted: false, profileDeleted: false, professional: true, emailVerified: true, phoneVerified: true, cpfRecorded: true, identity: completedIdentity, profileStatus: "PENDING" };

describe("lembrete de cadastro profissional", () => {
  it("escolhe apenas o marco mais recente para contas antigas", () => {
    expect(dueRegistrationReminder(base.createdAt, new Date("2026-01-01T23:59:59Z"))).toBeNull();
    expect(dueRegistrationReminder(base.createdAt, new Date("2026-01-02T00:00:00Z"))).toBe(1);
    expect(dueRegistrationReminder(base.createdAt, new Date("2026-01-04T00:00:00Z"))).toBe(3);
    expect(dueRegistrationReminder(base.createdAt, new Date("2026-02-01T00:00:00Z"))).toBe(7);
  });
  it("só orienta documentos quando faltam dados ou evidências", () => {
    expect(registrationReminderAction({ ...base, identity: null })).toBe("IDENTITY");
    expect(registrationReminderAction({ ...base, identity: { status: "AWAITING_EVIDENCE", result: "PENDING", documentSubmitted: true, requiresSelfie: true, selfieSubmitted: false } })).toBe("IDENTITY");
    expect(registrationReminderAction({ ...base, identity: { status: "CLOSED", result: "INCONCLUSIVE", documentSubmitted: true, requiresSelfie: true, selfieSubmitted: true } })).toBe("IDENTITY");
  });
  it("identifica contatos e envio do perfil", () => {
    expect(registrationReminderAction({ ...base, emailVerified: false })).toBe("CONTACTS");
    expect(registrationReminderAction({ ...base, profileStatus: "NOT_STARTED" })).toBe("SUBMIT_PROFILE");
    expect(registrationReminderAction({ ...base, profileStatus: "REJECTED" })).toBe("SUBMIT_PROFILE");
  });
  it("não cobra quem já enviou tudo ou está aguardando análise", () => {
    expect(registrationReminderAction(base)).toBeNull();
    expect(registrationReminderAction({ ...base, profileStatus: "APPROVED" })).toBeNull();
    expect(registrationReminderAction({ ...base, identity: { status: "UNDER_REVIEW", result: "PENDING", documentSubmitted: true, requiresSelfie: true, selfieSubmitted: true } })).toBeNull();
  });
  it("não envia para contas bloqueadas, removidas ou suspensas", () => {
    expect(registrationReminderAction({ ...base, accountStatus: "BLOCKED", identity: null })).toBeNull();
    expect(registrationReminderAction({ ...base, deleted: true, identity: null })).toBeNull();
    expect(registrationReminderAction({ ...base, professional: false, identity: null })).toBeNull();
  });
});
