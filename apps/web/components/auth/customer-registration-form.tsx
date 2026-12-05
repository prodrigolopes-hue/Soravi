"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  Phone,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "../../lib/zod";

import {
  createSignUpEventTracker,
  type SignUpEventTracker,
} from "../analytics/google-analytics-events";
import { useCookieConsent } from "../cookies/cookie-consent";
import {
  isRegistrationContactConflict,
  REGISTRATION_CONTACT_CONFLICT_MESSAGE,
} from "./registration-conflict";
import { apiBaseUrl } from "../../lib/api";
import { safeDirectedRequestReturnTo } from "../../lib/directed-service-request";
import { LEGAL_DOCUMENT_VERSIONS } from "../../lib/legal-document-versions";
import {
  PASSWORD_HELP_TEXT,
  passwordValidationMessage,
} from "../../lib/password-policy";

const phonePattern = /^\d{10,11}$/;

const customerRegistrationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Informe seu nome completo.")
      .min(3, "O nome deve ter pelo menos 3 caracteres."),
    email: z
      .string()
      .trim()
      .min(1, "Informe seu e-mail.")
      .email("Digite um e-mail válido."),
    phone: z
      .string()
      .trim()
      .min(1, "Informe seu telefone.")
      .transform((value) => value.replace(/\D/g, ""))
      .refine(
        (value) => phonePattern.test(value),
        "Digite um telefone com DDD.",
      ),
    password: z
      .string()
      .superRefine((value, context) => {
        const message = passwordValidationMessage(value);

        if (message) {
          context.addIssue({ code: "custom", message });
        }
      }),
    passwordConfirmation: z
      .string()
      .min(1, "Confirme sua senha."),
    whatsappCommunications: z.boolean(),
    emailCommunications: z.boolean(),
    acceptedTerms: z.boolean().refine((value) => value, {
      message: "Você precisa aceitar os Termos de Uso.",
    }),
    acceptedPrivacyPolicy: z.boolean().refine((value) => value, {
      message: "Você precisa aceitar a Política de Privacidade.",
    }),
    confirmedAgeAtLeast18: z.boolean().refine((value) => value, {
      message:
        "Confirme que voc\u00ea tem 18 anos ou mais para criar uma conta.",
    }),
  })
  .refine(
    (values) => values.password === values.passwordConfirmation,
    {
      message: "As senhas não são iguais.",
      path: ["passwordConfirmation"],
    },
  );

type CustomerRegistrationFormData = z.infer<
  typeof customerRegistrationSchema
>;

function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 11);

  if (digits.length <= 2) {
    return digits;
  }

  if (digits.length <= 6) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  }

  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }

  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

type SubmissionState = "idle" | "submitting" | "success" | "error";

export function CustomerRegistrationForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = safeDirectedRequestReturnTo(searchParams.get("returnTo"));
  const { preference } = useCookieConsent();
  const signUpEventTrackerRef = useRef<SignUpEventTracker | null>(null);
  const signUpEventTracker =
    signUpEventTrackerRef.current ?? createSignUpEventTracker();

  signUpEventTrackerRef.current = signUpEventTracker;

  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordConfirmation, setShowPasswordConfirmation] =
    useState(false);
  const [submissionState, setSubmissionState] =
    useState<SubmissionState>("idle");
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    reset,
    formState: { errors },
  } = useForm<CustomerRegistrationFormData>({
    resolver: zodResolver(customerRegistrationSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      password: "",
      passwordConfirmation: "",
      whatsappCommunications: false,
      emailCommunications: false,
      acceptedTerms: false,
      acceptedPrivacyPolicy: false,
      confirmedAgeAtLeast18: false,
    },
    mode: "onSubmit",
  });

  async function handleValidSubmit(data: CustomerRegistrationFormData): Promise<void> {
    setSubmissionState("submitting");
    setFormMessage(null);
    setFormError(null);

    try {
      const response = await fetch(`${apiBaseUrl.replace(/\/+$/u, "")}/api/v1/auth/register`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: data.name,
          email: data.email,
          phone: data.phone,
          password: data.password,
          initialRole: "CUSTOMER",
          acceptedTermsVersion: LEGAL_DOCUMENT_VERSIONS.terms,
          acceptedPrivacyPolicyVersion: LEGAL_DOCUMENT_VERSIONS.privacyPolicy,
          whatsappCommunications: data.whatsappCommunications,
          emailCommunications: data.emailCommunications,
          acceptedTerms: data.acceptedTerms,
          acceptedPrivacyPolicy: data.acceptedPrivacyPolicy,
          confirmedAgeAtLeast18: data.confirmedAgeAtLeast18,
        }),
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        const errorCode = extractErrorCode(payload);

        if (errorCode === "PASSWORD_TOO_COMMON") {
          setError("password", {
            type: "manual",
            message:
              "Escolha uma senha menos comum e difícil de adivinhar.",
          });
          setSubmissionState("error");
          return;
        }

        const errorMessage = extractErrorMessage(payload);

        if (isRegistrationContactConflict(response.status, errorCode)) {
          setFormError(REGISTRATION_CONTACT_CONFLICT_MESSAGE);
        } else if (errorMessage) {
          setFormError(errorMessage);
        } else {
          setFormError("Não foi possível criar sua conta. Tente novamente.");
        }

        setSubmissionState("error");
        return;
      }

      signUpEventTracker.track(
        "customer",
        preference?.analytics === "accepted",
      );

      setSubmissionState("success");
      setFormMessage("Conta criada. Confira seu e-mail e a caixa de spam para confirmar o acesso.");
      reset({
        name: "",
        email: "",
        phone: "",
        password: "",
        passwordConfirmation: "",
        whatsappCommunications: false,
        emailCommunications: false,
        acceptedTerms: false,
        acceptedPrivacyPolicy: false,
        confirmedAgeAtLeast18: false,
      });
      router.replace(`/verificar-email?from=registration${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ""}`);
    } catch {
      setSubmissionState("error");
      setFormError("Não foi possível conectar à Soravi. Tente novamente em instantes.");
    }
  }

  function handleInvalidSubmit(): void {
    setFormMessage(null);
    setFormError(null);
    setSubmissionState("idle");
  }

  function extractErrorMessage(payload: unknown): string | null {
    if (!payload || typeof payload !== "object") {
      return null;
    }

    const candidate = payload as { message?: unknown };

    if (typeof candidate.message === "string") {
      return candidate.message;
    }

    if (Array.isArray(candidate.message)) {
      for (const item of candidate.message) {
        if (typeof item === "string" && item.trim().length > 0) {
          return item;
        }
      }
    }

    return null;
  }

  function extractErrorCode(payload: unknown): string | null {
    if (!payload || typeof payload !== "object") {
      return null;
    }

    const candidate = payload as { code?: unknown };

    return typeof candidate.code === "string" ? candidate.code : null;
  }

  const phoneField = register("phone");

  return (
    <form
      className="mt-8 space-y-5"
      onSubmit={handleSubmit(handleValidSubmit, handleInvalidSubmit)}
      noValidate
    >
      <div>
        <label
          htmlFor="name"
          className="block text-sm font-semibold text-slate-800"
        >
          Nome completo
        </label>

        <div className="relative mt-2">
          <UserRound
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
          />

          <input
            id="name"
            type="text"
            autoComplete="name"
            placeholder="Digite seu nome completo"
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? "name-error" : undefined}
            {...register("name")}
          />
        </div>

        {errors.name ? (
          <p
            id="name-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.name.message}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="email"
          className="block text-sm font-semibold text-slate-800"
        >
          E-mail
        </label>

        <div className="relative mt-2">
          <Mail
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
          />

          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="voce@exemplo.com"
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? "email-error" : undefined}
            {...register("email")}
          />
        </div>

        {errors.email ? (
          <p
            id="email-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.email.message}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="phone"
          className="block text-sm font-semibold text-slate-800"
        >
          Telefone
        </label>

        <div className="relative mt-2">
          <Phone
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
          />

          <input
            id="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="(11) 99999-9999"
            maxLength={15}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={errors.phone ? "phone-error" : undefined}
            name={phoneField.name}
            ref={phoneField.ref}
            onBlur={phoneField.onBlur}
            onChange={(event) => {
              const formattedPhone = formatPhone(event.target.value);

              setValue("phone", formattedPhone, {
                shouldDirty: true,
                shouldValidate: false,
              });
            }}
          />
        </div>

        {errors.phone ? (
          <p
            id="phone-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.phone.message}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-sm font-semibold text-slate-800"
        >
          Senha
        </label>

        <div className="relative mt-2">
          <LockKeyhole
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
          />

          <input
            id="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Crie uma senha"
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-12 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password
                ? "password-help password-error"
                : "password-help"
            }
            {...register("password")}
          />

          <button
            type="button"
            className="absolute right-2 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((currentValue) => !currentValue)}
          >
            {showPassword ? (
              <EyeOff aria-hidden="true" className="size-5" />
            ) : (
              <Eye aria-hidden="true" className="size-5" />
            )}
          </button>
        </div>

        <p id="password-help" className="mt-2 text-xs leading-5 text-slate-500">
          {PASSWORD_HELP_TEXT}
        </p>

        {errors.password ? (
          <p
            id="password-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.password.message}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="passwordConfirmation"
          className="block text-sm font-semibold text-slate-800"
        >
          Confirmar senha
        </label>

        <div className="relative mt-2">
          <LockKeyhole
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
          />

          <input
            id="passwordConfirmation"
            type={showPasswordConfirmation ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Digite a senha novamente"
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-12 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            aria-invalid={Boolean(errors.passwordConfirmation)}
            aria-describedby={
              errors.passwordConfirmation
                ? "password-confirmation-error"
                : undefined
            }
            {...register("passwordConfirmation")}
          />

          <button
            type="button"
            className="absolute right-2 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            aria-label={
              showPasswordConfirmation
                ? "Ocultar confirmação da senha"
                : "Mostrar confirmação da senha"
            }
            aria-pressed={showPasswordConfirmation}
            onClick={() =>
              setShowPasswordConfirmation((currentValue) => !currentValue)
            }
          >
            {showPasswordConfirmation ? (
              <EyeOff aria-hidden="true" className="size-5" />
            ) : (
              <Eye aria-hidden="true" className="size-5" />
            )}
          </button>
        </div>

        {errors.passwordConfirmation ? (
          <p
            id="password-confirmation-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.passwordConfirmation.message}
          </p>
        ) : null}
      </div>

      <fieldset className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <legend className="px-1 text-sm font-semibold text-slate-900">Comunicações da Soravi (opcional)</legend>
        <p className="text-sm leading-6 text-slate-600">Escolha como deseja receber mensagens sobre sua conta, solicitações, propostas e oportunidades.</p>
        <label className="mt-3 flex items-start gap-3 text-sm text-slate-700"><input type="checkbox" className="mt-1 size-4" {...register("whatsappCommunications")} />Aceito receber comunicações pelo WhatsApp.</label>
        <label className="mt-3 flex items-start gap-3 text-sm text-slate-700"><input type="checkbox" className="mt-1 size-4" {...register("emailCommunications")} />Aceito receber comunicações por e-mail.</label>
        <p className="mt-3 text-xs leading-5 text-slate-600">Mensagens necessárias para acesso e segurança, como códigos e confirmação de e-mail, continuam sendo enviadas.</p>
      </fieldset>

      <div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            aria-invalid={Boolean(errors.acceptedTerms)}
            aria-describedby={
              errors.acceptedTerms ? "accepted-terms-error" : undefined
            }
            {...register("acceptedTerms")}
          />

          <span className="text-sm leading-6 text-slate-600">
            Li e aceito os{" "}
            <Link
              href="/termos-de-uso"
              className="font-semibold text-blue-600 hover:text-blue-700"
            >
              Termos de Uso
            </Link>
            .
          </span>
        </label>

        {errors.acceptedTerms ? (
          <p
            id="accepted-terms-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.acceptedTerms.message}
          </p>
        ) : null}
      </div>

      <div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            aria-invalid={Boolean(errors.acceptedPrivacyPolicy)}
            aria-describedby={
              errors.acceptedPrivacyPolicy
                ? "accepted-privacy-policy-error"
                : undefined
            }
            {...register("acceptedPrivacyPolicy")}
          />

          <span className="text-sm leading-6 text-slate-600">
            Li e aceito a{" "}
            <Link
              href="/politica-de-privacidade"
              className="font-semibold text-blue-600 hover:text-blue-700"
            >
              Política de Privacidade
            </Link>
            .
          </span>
        </label>

        {errors.acceptedPrivacyPolicy ? (
          <p
            id="accepted-privacy-policy-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.acceptedPrivacyPolicy.message}
          </p>
        ) : null}
      </div>

      <div>
        <label className="flex items-start gap-3">
          <input
            type="checkbox"
            className="mt-1 size-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            aria-invalid={Boolean(errors.confirmedAgeAtLeast18)}
            aria-describedby={
              errors.confirmedAgeAtLeast18 ? "age-confirmation-error" : undefined
            }
            {...register("confirmedAgeAtLeast18")}
          />
          <span className="text-sm leading-6 text-slate-600">
            Declaro que tenho 18 anos ou mais. Esta é uma autodeclaração, não uma verificação documental.
          </span>
        </label>
        {errors.confirmedAgeAtLeast18 ? (
          <p id="age-confirmation-error" role="alert" className="mt-2 text-sm font-medium text-red-600">
            {errors.confirmedAgeAtLeast18.message}
          </p>
        ) : null}
      </div>

      {formError ? (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm leading-6 text-red-700"
        >
          {formError}
        </div>
      ) : null}

      {formMessage ? (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-800"
        >
          {formMessage}
        </div>
      ) : null}

      <button
        type="submit"
        className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-blue-400"
        disabled={submissionState === "submitting"}
        aria-busy={submissionState === "submitting"}
      >
        {submissionState === "submitting" ? "Criando conta..." : "Criar conta de cliente"}
      </button>

      {submissionState === "success" ? (
        <p className="text-center text-sm text-slate-600">
          <Link
            href="/entrar"
            className="font-semibold text-blue-600 transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            Ir para a página de entrar
          </Link>
        </p>
      ) : (
        <p className="text-center text-sm text-slate-600">
          Já possui uma conta?{" "}
          <Link
            href="/entrar"
            className="font-semibold text-blue-600 transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            Entrar
          </Link>
        </p>
      )}
    </form>
  );
}
