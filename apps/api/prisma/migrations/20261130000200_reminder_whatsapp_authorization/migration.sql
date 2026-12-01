ALTER TABLE "professional_registration_reminders" ADD COLUMN "whatsapp_authorization" VARCHAR(24);
ALTER TABLE "professional_registration_reminders" ADD CONSTRAINT "professional_registration_reminders_whatsapp_auth_check" CHECK ("whatsapp_authorization" IS NULL OR "whatsapp_authorization" IN ('USER_OPT_IN', 'LEGACY_EXCEPTION'));
