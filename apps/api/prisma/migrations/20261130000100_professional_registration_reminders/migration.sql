ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'PROFESSIONAL_REGISTRATION_REMINDER';
ALTER TYPE "CommunicationChannel" ADD VALUE IF NOT EXISTS 'EMAIL';

CREATE TABLE "professional_registration_reminders" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "milestone" INTEGER NOT NULL,
  "status" VARCHAR(16) NOT NULL DEFAULT 'PENDING',
  "channel" VARCHAR(16),
  "provider_message_id" VARCHAR(255),
  "last_error_code" VARCHAR(64),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  "sent_at" TIMESTAMPTZ(3),
  CONSTRAINT "professional_registration_reminders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "professional_registration_reminders_milestone_check" CHECK ("milestone" IN (1, 3, 7)),
  CONSTRAINT "professional_registration_reminders_status_check" CHECK ("status" IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED')),
  CONSTRAINT "professional_registration_reminders_channel_check" CHECK ("channel" IS NULL OR "channel" IN ('WHATSAPP', 'EMAIL')),
  CONSTRAINT "professional_registration_reminders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "professional_registration_reminders_user_milestone_key" ON "professional_registration_reminders"("user_id", "milestone");
CREATE INDEX "professional_registration_reminders_status_created_idx" ON "professional_registration_reminders"("status", "created_at");
