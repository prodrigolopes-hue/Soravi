export type RegistrationReminderMilestone = 1 | 3 | 7;
export type RegistrationReminderAction = "IDENTITY" | "CONTACTS" | "SUBMIT_PROFILE";
export interface RegistrationReminderFacts {
  createdAt: Date;
  accountStatus: string;
  deleted: boolean;
  profileDeleted: boolean;
  professional: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  cpfRecorded: boolean;
  identity: { status: string; result: string; documentSubmitted: boolean; requiresSelfie: boolean; selfieSubmitted: boolean } | null;
  profileStatus: string;
}

export function registrationReminderAction(facts: RegistrationReminderFacts): RegistrationReminderAction | null {
  if (facts.deleted || facts.profileDeleted || !facts.professional || !["PENDING", "ACTIVE"].includes(facts.accountStatus)) return null;
  const identity = facts.identity;
  const identityComplete = facts.cpfRecorded && Boolean(identity && ((identity.status === "CLOSED" && identity.result === "CONFIRMED") || (identity.status !== "CANCELLED" && identity.status !== "CLOSED" && identity.documentSubmitted && (!identity.requiresSelfie || identity.selfieSubmitted))));
  if (!identityComplete) return "IDENTITY";
  if (!facts.emailVerified || !facts.phoneVerified) return "CONTACTS";
  if (facts.profileStatus === "NOT_STARTED" || facts.profileStatus === "REJECTED") return "SUBMIT_PROFILE";
  return null;
}

export function dueRegistrationReminder(createdAt: Date, now: Date): RegistrationReminderMilestone | null {
  const days = Math.floor((now.getTime() - createdAt.getTime()) / 86_400_000);
  return days >= 7 ? 7 : days >= 3 ? 3 : days >= 1 ? 1 : null;
}
