import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Resend } from "resend";
import { PrismaService } from "../../database/prisma.service";
import { CommunicationChannel, LegalDocumentType, NotificationType, Prisma, Role, UserStatus } from "../../generated/prisma/client";
import { dueRegistrationReminder, registrationReminderAction, type RegistrationReminderFacts } from "./professional-registration-reminder-policy";

const INTERVAL_MS = 5 * 60 * 1000;
const PAGE_SIZE = 100;
const SEND_BATCH_SIZE = 10;
const remindSelect = {
  id: true, createdAt: true, status: true, deletedAt: true, email: true, emailNormalized: true, emailVerifiedAt: true, phoneNormalized: true, phoneVerifiedAt: true,
  personalIdentity: { select: { id: true } },
  roles: { select: { role: true } },
  legalAcceptances: { where: { documentType: LegalDocumentType.TERMS_OF_USE }, select: { id: true }, take: 1 },
  communicationPreferences: { where: { eventType: NotificationType.PROFESSIONAL_REGISTRATION_REMINDER }, select: { channel: true, enabled: true } },
  professionalProfile: { select: { deletedAt: true, verificationStatus: true, identityVerificationAttempts: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1, select: { status: true, result: true, requiresSelfie: true, evidenceReferences: { where: { supersededAt: null }, select: { kind: true } } } } } },
} satisfies Prisma.UserSelect;
type Candidate = Prisma.UserGetPayload<{ select: typeof remindSelect }>;

@Injectable()
export class ProfessionalRegistrationReminderProcessor implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ProfessionalRegistrationReminderProcessor.name);
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;
  private cursor: string | null = null;
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService) {}

  onApplicationBootstrap(): void {
    if (this.config.get<string>("REGISTRATION_REMINDERS_ENABLED", "false") !== "true") return;
    this.timer = setInterval(() => void this.run(), INTERVAL_MS);
  }
  onApplicationShutdown(): void { if (this.timer) clearInterval(this.timer); }

  async run(): Promise<void> {
    if (this.busy || this.config.get<string>("REGISTRATION_REMINDERS_ENABLED", "false") !== "true") return;
    this.busy = true;
    try {
      const now = new Date();
      const users = await this.prisma.user.findMany({
        where: { deletedAt: null, status: { in: [UserStatus.PENDING, UserStatus.ACTIVE] }, createdAt: { lte: new Date(now.getTime() - 86_400_000) }, roles: { some: { role: Role.PROFESSIONAL } }, professionalProfile: { is: { deletedAt: null } } },
        select: remindSelect, orderBy: { id: "asc" }, take: PAGE_SIZE,
        ...(this.cursor ? { cursor: { id: this.cursor }, skip: 1 } : {}),
      });
      this.cursor = users.length === PAGE_SIZE ? users[users.length - 1].id : null;
      for (const user of users) {
        const milestone = dueRegistrationReminder(user.createdAt, now);
        if (!milestone || !registrationReminderAction(this.facts(user)) || !this.hasAllowedDestination(user)) continue;
        await this.prisma.professionalRegistrationReminder.createMany({ data: [{ userId: user.id, milestone }], skipDuplicates: true });
      }
      const pending = await this.prisma.professionalRegistrationReminder.findMany({ where: { status: "PENDING" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: SEND_BATCH_SIZE, select: { id: true, userId: true, milestone: true } });
      for (const item of pending) await this.deliver(item);
    } catch { this.cursor = null; this.logger.error("Não foi possível processar lembretes de cadastro."); }
    finally { this.busy = false; }
  }

  private facts(user: Candidate): RegistrationReminderFacts {
    const profile = user.professionalProfile;
    const identity = profile?.identityVerificationAttempts[0];
    return { createdAt: user.createdAt, accountStatus: user.status, deleted: Boolean(user.deletedAt), profileDeleted: !profile || Boolean(profile.deletedAt), professional: user.roles.some((item) => item.role === Role.PROFESSIONAL), emailVerified: Boolean(user.emailVerifiedAt), phoneVerified: Boolean(user.phoneVerifiedAt), cpfRecorded: Boolean(user.personalIdentity), profileStatus: profile?.verificationStatus ?? "", identity: identity ? { status: identity.status, result: identity.result, requiresSelfie: identity.requiresSelfie, documentSubmitted: identity.evidenceReferences.some((e) => e.kind === "DOCUMENT"), selfieSubmitted: identity.evidenceReferences.some((e) => e.kind === "SELFIE") } : null };
  }
  private allowed(value: string | null, key: string): boolean {
    if (!value) return false;
    if (this.config.get<string>("REGISTRATION_REMINDERS_ALLOW_ALL", "false") === "true") return true;
    return (this.config.get<string>(key, "") ?? "").split(",").map((entry) => entry.trim().toLowerCase()).includes(value.toLowerCase());
  }
  private emailAllowed(user: Candidate): boolean {
    const pref = user.communicationPreferences.find((p) => p.channel === CommunicationChannel.EMAIL);
    return pref?.enabled !== false && this.allowed(user.emailNormalized, "REGISTRATION_REMINDERS_TEST_EMAILS") && Boolean(this.config.get<string>("RESEND_API_KEY") && this.config.get<string>("PASSWORD_RESET_EMAIL_FROM")) && this.hasValidFrontendUrl();
  }
  private hasValidFrontendUrl(): boolean { try { return new URL(this.config.getOrThrow<string>("FRONTEND_PUBLIC_URL")).protocol === "https:"; } catch { return false; } }
  private whatsappAuthorization(user: Candidate): "USER_OPT_IN" | "LEGACY_EXCEPTION" | null {
    const preference = user.communicationPreferences.find((p) => p.channel === CommunicationChannel.WHATSAPP);
    if (preference) return preference.enabled ? "USER_OPT_IN" : null;
    const cutoffText = this.config.get<string>("REGISTRATION_REMINDERS_LEGACY_CUTOFF_AT", "") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/u.test(cutoffText)) return null;
    const cutoff = new Date(cutoffText);
    const legacyPhones = (this.config.get<string>("REGISTRATION_REMINDERS_LEGACY_WHATSAPP_PHONES", "") ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
    return user.phoneNormalized && Number.isFinite(cutoff.getTime()) && cutoff <= new Date() && user.createdAt < cutoff && legacyPhones.includes(user.phoneNormalized) ? "LEGACY_EXCEPTION" : null;
  }
  private whatsappAllowed(user: Candidate): boolean {
    return Boolean(user.phoneVerifiedAt && user.phoneNormalized && this.whatsappAuthorization(user) && this.allowed(user.phoneNormalized, "REGISTRATION_REMINDERS_TEST_PHONES") && this.config.get<string>("META_WHATSAPP_REGISTRATION_REMINDER_TEMPLATE_NAME") && this.config.get<string>("META_WHATSAPP_NOTIFICATION_ACCESS_TOKEN") && this.config.get<string>("META_WHATSAPP_NOTIFICATION_PHONE_NUMBER_ID") && this.config.get<string>("META_WHATSAPP_NOTIFICATION_GRAPH_API_VERSION"));
  }
  private hasAllowedDestination(user: Candidate): boolean { return user.legalAcceptances.length > 0 && (this.whatsappAllowed(user) || this.emailAllowed(user)); }

  private async deliver(item: { id: string; userId: string; milestone: number }): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: item.userId }, select: remindSelect });
    if (!user || !registrationReminderAction(this.facts(user)) || dueRegistrationReminder(user.createdAt, new Date()) !== item.milestone || !this.hasAllowedDestination(user)) {
      await this.prisma.professionalRegistrationReminder.updateMany({ where: { id: item.id, status: "PENDING" }, data: { status: "CANCELLED", lastErrorCode: "NO_LONGER_ELIGIBLE" } }); return;
    }
    const claim = await this.prisma.professionalRegistrationReminder.updateMany({ where: { id: item.id, status: "PENDING" }, data: { status: "PROCESSING" } });
    if (claim.count !== 1) return;
    try {
      const fresh = await this.prisma.user.findUnique({ where: { id: item.userId }, select: remindSelect });
      if (!fresh || !registrationReminderAction(this.facts(fresh)) || dueRegistrationReminder(fresh.createdAt, new Date()) !== item.milestone || !this.hasAllowedDestination(fresh)) {
        await this.prisma.professionalRegistrationReminder.updateMany({ where: { id: item.id, status: "PROCESSING" }, data: { status: "CANCELLED", lastErrorCode: "NO_LONGER_ELIGIBLE" } }); return;
      }
      let result: { channel: "WHATSAPP" | "EMAIL"; id: string };
      if (this.whatsappAllowed(fresh)) {
        const authorization = this.whatsappAuthorization(fresh);
        const recorded = await this.prisma.professionalRegistrationReminder.updateMany({ where: { id: item.id, status: "PROCESSING" }, data: { whatsappAuthorization: authorization } });
        if (recorded.count !== 1) return;
        const sent = await this.sendWhatsApp(fresh.phoneNormalized!);
        if (sent.kind === "accepted") result = { channel: "WHATSAPP", id: sent.id };
        else if (sent.kind === "rejected" && this.emailAllowed(fresh)) result = { channel: "EMAIL", id: await this.sendEmail(fresh.email) };
        else throw new Error(sent.kind === "uncertain" ? "WHATSAPP_UNCERTAIN" : "WHATSAPP_REJECTED");
      } else if (this.emailAllowed(fresh)) result = { channel: "EMAIL", id: await this.sendEmail(fresh.email) };
      else throw new Error("NO_ELIGIBLE_CHANNEL");
      await this.prisma.professionalRegistrationReminder.update({ where: { id: item.id }, data: { status: "SENT", channel: result.channel, providerMessageId: result.id, sentAt: new Date() } });
    } catch (error) {
      const safeCode = error instanceof Error && ["WHATSAPP_UNCERTAIN", "WHATSAPP_REJECTED", "NO_ELIGIBLE_CHANNEL", "EMAIL_DELIVERY_FAILED"].includes(error.message) ? error.message : "DELIVERY_UNCERTAIN_OR_FAILED";
      await this.prisma.professionalRegistrationReminder.updateMany({ where: { id: item.id, status: "PROCESSING" }, data: { status: "FAILED", lastErrorCode: safeCode } });
      this.logger.warn(`Lembrete ${item.id} não confirmado: ${safeCode}.`);
    }
  }

  private async sendEmail(email: string): Promise<string> {
    const origin = new URL(this.config.getOrThrow<string>("FRONTEND_PUBLIC_URL"));
    if (origin.protocol !== "https:") throw new Error("INVALID_FRONTEND_URL");
    const url = new URL("/entrar", origin).toString();
    const resend = new Resend(this.config.getOrThrow<string>("RESEND_API_KEY"));
    const result = await resend.emails.send({ from: this.config.getOrThrow<string>("PASSWORD_RESET_EMAIL_FROM"), to: email, subject: "Continue seu cadastro na Soravi", text: `Olá! Você pode continuar seu cadastro profissional na Soravi quando quiser. Acesse ${url} e veja os próximos passos.` });
    if (result.error || !result.data?.id) throw new Error("EMAIL_DELIVERY_FAILED");
    return result.data.id;
  }
  private async sendWhatsApp(phone: string): Promise<{ kind: "accepted"; id: string } | { kind: "rejected" | "uncertain" }> {
    try {
      const version = this.config.getOrThrow<string>("META_WHATSAPP_NOTIFICATION_GRAPH_API_VERSION");
      const phoneId = this.config.getOrThrow<string>("META_WHATSAPP_NOTIFICATION_PHONE_NUMBER_ID");
      const endpoint = `https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(phoneId)}/messages`;
      const response = await fetch(endpoint, { method: "POST", headers: { Authorization: `Bearer ${this.config.getOrThrow<string>("META_WHATSAPP_NOTIFICATION_ACCESS_TOKEN")}`, "Content-Type": "application/json" }, body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: phone.replace(/^\+/u, ""), type: "template", template: { name: this.config.getOrThrow<string>("META_WHATSAPP_REGISTRATION_REMINDER_TEMPLATE_NAME"), language: { code: "pt_BR" } } }), signal: AbortSignal.timeout(5000) });
      if (!response.ok) {
        // Only numeric Meta error codes are logged; the response may contain personal data.
        const payload: unknown = typeof response.json === "function" ? await response.json().catch(() => null) : null;
        const error = (payload as { error?: { code?: unknown; error_subcode?: unknown } } | null)?.error;
        const code = Number.isSafeInteger(error?.code) ? String(error?.code) : "indisponível";
        const subcode = Number.isSafeInteger(error?.error_subcode) ? String(error?.error_subcode) : "indisponível";
        this.logger.warn(`WhatsApp recusou ou não confirmou solicitação: HTTP ${response.status}, código ${code}, subcódigo ${subcode}.`);
        return { kind: response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429 ? "rejected" : "uncertain" };
      }
      const payload: unknown = await response.json();
      const id = (payload as { messages?: Array<{ id?: unknown }> })?.messages?.[0]?.id;
      return typeof id === "string" && id ? { kind: "accepted", id } : { kind: "uncertain" };
    } catch { return { kind: "uncertain" }; }
  }
}
