"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  BriefcaseBusiness,
  Eye,
  EyeOff,
  Lightbulb,
  LockKeyhole,
  Mail,
  MapPin,
  Phone,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "../../lib/zod";

import {
  createSignUpEventTracker,
  type SignUpEventTracker,
} from "../analytics/google-analytics-events";
import { useCookieConsent } from "../cookies/cookie-consent";
import { notifyMetaRegistration } from "../analytics/meta-registration";
import { useAuth } from "./auth-provider";
import {
  isRegistrationContactConflict,
  REGISTRATION_CONTACT_CONFLICT_MESSAGE,
} from "./registration-conflict";
import { apiBaseUrl, categoriesUrl } from "../../lib/api";
import { LEGAL_DOCUMENT_VERSIONS } from "../../lib/legal-document-versions";
import {
  PASSWORD_HELP_TEXT,
  passwordValidationMessage,
} from "../../lib/password-policy";
import {
  professionalCategoryRegistrationPayload,
  professionalCategorySelectionError,
  type ProfessionalCategoryRequestInput,
} from "./professional-registration-categories";
import { trackProfessionalRegistrationStepCompleted } from "../analytics/google-analytics-events";

interface ServiceCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string | null;
  displayOrder: number;
}

type CategoriesLoadState =
  | "loading"
  | "success"
  | "empty"
  | "error";

function isServiceCategory(value: unknown): value is ServiceCategory {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const candidate = value as Partial<ServiceCategory>;

  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.slug === "string" &&
    (typeof candidate.description === "string" || candidate.description === null) &&
    (typeof candidate.icon === "string" || candidate.icon === null) &&
    typeof candidate.displayOrder === "number" &&
    Number.isInteger(candidate.displayOrder)
  );
}

const professionalRegistrationSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Informe seu nome completo.")
      .min(3, "O nome deve ter pelo menos 3 caracteres."),
    cpf: z.string().trim().min(1, "Informe seu CPF.").refine((value) => validCpf(value), "Digite um CPF válido."),
    email: z
      .string()
      .trim()
      .min(1, "Informe seu e-mail.")
      .email("Digite um e-mail válido."),
    phone: z
      .string()
      .trim()
      .min(1, "Informe seu telefone.")
      .refine(
        (value) => /^\d{10,11}$/.test(value.replace(/\D/g, "")),
        "Digite um telefone com DDD.",
      ),
    professionalTitle: z
      .string()
      .trim()
      .min(1, "Informe seu serviço principal.")
      .min(3, "O serviço principal deve ter pelo menos 3 caracteres.")
      .max(80, "Use no máximo 80 caracteres."),
    serviceArea: z
      .string()
      .trim()
      .min(1, "Informe sua cidade ou região de atendimento.")
      .min(2, "Informe uma região válida.")
      .max(100, "Use no máximo 100 caracteres."),
    description: z
      .string()
      .trim()
      .min(1, "Escreva uma descrição profissional.")
      .min(30, "A descrição deve ter pelo menos 30 caracteres.")
      .max(500, "A descrição deve ter no máximo 500 caracteres."),
    categories: z
      .array(z.string())
      .max(10, "Selecione no máximo dez categorias."),
    password: z
      .string()
      .superRefine((value, context) => {
        const message = passwordValidationMessage(value);

        if (message) {
          context.addIssue({ code: "custom", message });
        }
      }),
    passwordConfirmation: z.string().min(1, "Confirme sua senha."),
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

type ProfessionalRegistrationFormData = z.infer<
  typeof professionalRegistrationSchema
>;

function validCpf(value: string): boolean {
  if (!/^(\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2})$/.test(value)) return false;
  const digits = value.replace(/\D/g, "");
  if (new Set(digits).size === 1) return false;
  const check = (part: string) => {
    const remainder = [...part].reduce((sum, digit, index) => sum + Number(digit) * (part.length + 1 - index), 0) % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  const first = check(digits.slice(0, 9));
  return digits === digits.slice(0, 9) + first + check(digits.slice(0, 9) + first);
}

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

export function ProfessionalRegistrationForm() {
  const router = useRouter();
  const { signIn } = useAuth();
  const { preference } = useCookieConsent();
  const signUpEventTrackerRef = useRef<SignUpEventTracker | null>(null);
  const signUpEventTracker =
    signUpEventTrackerRef.current ?? createSignUpEventTracker();

  signUpEventTrackerRef.current = signUpEventTracker;

  const [showPassword, setShowPassword] = useState(false);
  const [step, setStep] = useState(0);
  const [showPasswordConfirmation, setShowPasswordConfirmation] =
    useState(false);
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSuggestionFormOpen, setIsSuggestionFormOpen] = useState(false);
  const [suggestedCategoryName, setSuggestedCategoryName] = useState("");
  const [suggestedCategoryDescription, setSuggestedCategoryDescription] = useState("");
  const [requestedCategories, setRequestedCategories] = useState<ProfessionalCategoryRequestInput[]>([]);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [categoriesLoadState, setCategoriesLoadState] =
    useState<CategoriesLoadState>("loading");

  const {
    register,
    handleSubmit,
    trigger,
    setError,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm<ProfessionalRegistrationFormData>({
    resolver: zodResolver(professionalRegistrationSchema),
    defaultValues: {
      name: "",
      cpf: "",
      email: "",
      phone: "",
      professionalTitle: "",
      serviceArea: "",
      description: "",
      categories: [],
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

  const descriptionLength = watch("description").length;
  const selectedCategories = watch("categories");
  const phoneField = register("phone");
  const categorySlugs = useMemo(
    () => new Set(categories.map((category) => category.slug)),
    [categories],
  );
  const selectedCategoryCount = selectedCategories.length + requestedCategories.length;
  const canSubmitWithCategories = categoriesLoadState === "success";

  useEffect(() => {
    const abortController = new AbortController();

    async function loadCategories(): Promise<void> {
      setCategoriesLoadState("loading");

      try {
        const response = await fetch(categoriesUrl, {
          signal: abortController.signal,
        });

        if (!response.ok) {
          setCategories([]);
          setCategoriesLoadState("error");
          return;
        }

        const payload: unknown = await response.json();

        if (!Array.isArray(payload)) {
          setCategories([]);
          setCategoriesLoadState("error");
          return;
        }

        const parsedCategories = payload.filter(isServiceCategory);

        if (parsedCategories.length === 0) {
          setCategories([]);
          setCategoriesLoadState("empty");
          return;
        }

        setCategories(parsedCategories);
        setCategoriesLoadState("success");
      } catch {
        if (abortController.signal.aborted) {
          return;
        }

        setCategories([]);
        setCategoriesLoadState("error");
      }
    }

    void loadCategories();

    return () => {
      abortController.abort();
    };
  }, []);

  async function handleValidSubmit(
    data: ProfessionalRegistrationFormData,
  ): Promise<void> {
    const selectionError = professionalCategorySelectionError(
      data.categories,
      requestedCategories,
    );
    const requiresCategoryCatalog = data.categories.length > 0;

    if (selectionError || (requiresCategoryCatalog && !canSubmitWithCategories)) {
      setStep(1);
      setError("categories", {
        type: "manual",
        message: selectionError ?? "Não foi possível validar as categorias agora. Tente novamente em instantes.",
      });
      setFormMessage(null);
      setFormError(null);
      return;
    }

    const hasInvalidCategory = data.categories.some(
      (categorySlug) => !categorySlugs.has(categorySlug),
    );

    if (hasInvalidCategory) {
      setStep(1);
      setError("categories", {
        type: "manual",
        message: "Selecione apenas categorias disponíveis.",
      });
      setFormMessage(null);
      setFormError(null);
      return;
    }

    clearErrors("categories");
    setFormError(null);

    try {
      const response = await fetch(
        `${apiBaseUrl.replace(/\/+$/u, "")}/api/v1/auth/register`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: data.name,
            cpf: data.cpf,
            email: data.email,
            phone: data.phone,
            password: data.password,
            initialRole: "PROFESSIONAL",
            acceptedTermsVersion: LEGAL_DOCUMENT_VERSIONS.terms,
            acceptedPrivacyPolicyVersion:
              LEGAL_DOCUMENT_VERSIONS.privacyPolicy,
            whatsappCommunications: data.whatsappCommunications,
            emailCommunications: data.emailCommunications,
            acceptedTerms: data.acceptedTerms,
            acceptedPrivacyPolicy: data.acceptedPrivacyPolicy,
            confirmedAgeAtLeast18: data.confirmedAgeAtLeast18,
            ...professionalCategoryRegistrationPayload(
              data.categories,
              requestedCategories,
            ),
            professionalTitle: data.professionalTitle,
            serviceArea: data.serviceArea,
            description: data.description,
          }),
        },
      );

      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        const code =
          payload &&
          typeof payload === "object" &&
          "code" in payload &&
          typeof payload.code === "string"
            ? payload.code
            : null;

        if (code === "PASSWORD_TOO_COMMON") {
          setError("password", {
            type: "manual",
            message:
              "Escolha uma senha menos comum e difícil de adivinhar.",
          });
          setFormMessage(null);
          setFormError(null);
          return;
        }

        if (code === "PERSONAL_IDENTITY_CPF_UNAVAILABLE") {
          setStep(0);
          setError("cpf", { type: "manual", message: "Não foi possível usar o CPF informado." });
          return;
        }

        if (isRegistrationContactConflict(response.status, code)) setStep(0);
        setFormMessage(null);
        setFormError(
          isRegistrationContactConflict(response.status, code)
            ? REGISTRATION_CONTACT_CONFLICT_MESSAGE
            : "Não foi possível concluir seu cadastro profissional no momento.",
        );
        return;
      }

      signUpEventTracker.track(
        "professional",
        preference?.analytics === "accepted",
      );
      if (preference?.advertising === "accepted") {
        await notifyMetaRegistration();
      }

      const authenticated = await signIn(data.email, data.password).catch(() => null);
      if (authenticated) {
        router.replace("/cadastro/profissional/identidade");
      } else {
        setFormMessage("Conta criada. Entre para continuar seu cadastro e confira seu e-mail para confirmar o acesso.");
        router.replace("/verificar-email?from=professional-registration");
      }
    } catch {
      setFormMessage(null);
      setFormError(
        "Não foi possível conectar à Soravi. Tente novamente em instantes.",
      );
    }
  }

  async function handleCategorySuggestionSubmit(): Promise<void> {
    const normalizedSuggestedName = suggestedCategoryName.trim();
    const normalizedDescription = suggestedCategoryDescription.trim();

    if (normalizedSuggestedName.length < 2) {
      setSuggestionError("Informe uma categoria sugerida com pelo menos 2 caracteres.");
      return;
    }
    if (selectedCategoryCount >= 10) {
      setSuggestionError("O total entre categorias oficiais e solicitadas não pode ultrapassar dez.");
      return;
    }
    setSuggestionError(null);
    setRequestedCategories((current) => [...current, { suggestedName: normalizedSuggestedName, ...(normalizedDescription ? { description: normalizedDescription } : {}) }]);
    clearErrors("categories");
    setSuggestedCategoryName("");
    setSuggestedCategoryDescription("");
  }

  function handleInvalidSubmit(invalid: typeof errors): void {
    setFormMessage(null);
    setFormError(null);
    setStep(invalid.name || invalid.cpf || invalid.email || invalid.phone ? 0 : invalid.professionalTitle || invalid.serviceArea || invalid.description || invalid.categories ? 1 : 2);
  }

  async function advance(): Promise<void> {
    const fields: Array<keyof ProfessionalRegistrationFormData> = step === 0
      ? ["name", "cpf", "email", "phone"]
      : ["professionalTitle", "serviceArea", "description", "categories"];
    const valid = await trigger(fields);
    if (!valid) return;
    if (step === 1) {
      const selectionError = professionalCategorySelectionError(selectedCategories, requestedCategories);
      if (selectionError || (selectedCategories.length > 0 && !canSubmitWithCategories)) {
        setError("categories", { type: "manual", message: selectionError ?? "Não foi possível validar as categorias agora. Tente novamente em instantes." });
        return;
      }
      clearErrors("categories");
    }
    trackProfessionalRegistrationStepCompleted(step === 0 ? "personal" : "professional", preference?.analytics === "accepted");
    setStep((current) => Math.min(current + 1, 2));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <form
      className="mt-8 space-y-5"
      onSubmit={(event) => {
        if (step < 2) { event.preventDefault(); void advance(); return; }
        void handleSubmit(handleValidSubmit, handleInvalidSubmit)(event);
      }}
      noValidate
    >
      <div aria-live="polite" className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">
        <p className="font-semibold">Etapa {step + 1} de 3: {step === 0 ? "Seus dados" : step === 1 ? "Seu trabalho" : "Acesso e preferências"}</p>
        <p className="mt-1">Depois de criar a conta, você poderá confirmar seus contatos e enviar seus documentos.</p>
      </div>
      <div hidden={step !== 0} className="space-y-5">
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
        <label htmlFor="cpf" className="block text-sm font-semibold text-slate-800">CPF</label>
        <input id="cpf" type="text" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="000.000.000-00" className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-slate-950" aria-invalid={Boolean(errors.cpf)} aria-describedby={errors.cpf ? "cpf-error" : "cpf-help"} {...register("cpf")} />
        <p id="cpf-help" className="mt-2 text-sm text-slate-600">Seu CPF é usado na verificação da sua identidade.</p>
        {errors.cpf ? <p id="cpf-error" role="alert" className="mt-2 text-sm text-red-600">{errors.cpf.message}</p> : null}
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
              event.target.value = formatPhone(event.target.value);
              void phoneField.onChange(event);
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

      </div>
      <div hidden={step !== 1} className="space-y-5">
      <div>
        <label
          htmlFor="professionalTitle"
          className="block text-sm font-semibold text-slate-800"
        >
          Serviço principal
        </label>

        <div className="relative mt-2">
          <BriefcaseBusiness
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
          />

          <input
            id="professionalTitle"
            type="text"
            placeholder="Exemplo: Eletricista residencial"
            maxLength={80}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            aria-invalid={Boolean(errors.professionalTitle)}
            aria-describedby={
              errors.professionalTitle
                ? "professional-title-error"
                : undefined
            }
            {...register("professionalTitle")}
          />
        </div>

        {errors.professionalTitle ? (
          <p
            id="professional-title-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.professionalTitle.message}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="serviceArea"
          className="block text-sm font-semibold text-slate-800"
        >
          Cidade ou região de atendimento
        </label>

        <div className="relative mt-2">
          <MapPin
            aria-hidden="true"
            className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-slate-400"
          />

          <input
            id="serviceArea"
            type="text"
            placeholder="Exemplo: São Paulo e região"
            maxLength={100}
            className="min-h-12 w-full rounded-xl border border-slate-300 bg-white py-3 pl-12 pr-4 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            aria-invalid={Boolean(errors.serviceArea)}
            aria-describedby={
              errors.serviceArea ? "service-area-error" : undefined
            }
            {...register("serviceArea")}
          />
        </div>

        {errors.serviceArea ? (
          <p
            id="service-area-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.serviceArea.message}
          </p>
        ) : null}
      </div>

      <div>
        <label
          htmlFor="description"
          className="block text-sm font-semibold text-slate-800"
        >
          Descrição profissional
        </label>

        <textarea
          id="description"
          rows={5}
          maxLength={500}
          placeholder="Conte sobre sua experiência, especialidades e forma de trabalho."
          className="mt-2 w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
          aria-invalid={Boolean(errors.description)}
          aria-describedby={
            errors.description
              ? "description-help description-error"
              : "description-help"
          }
          {...register("description")}
        />

        <div
          id="description-help"
          className="mt-2 flex items-center justify-between gap-4 text-xs text-slate-500"
        >
          <span>Mínimo de 30 caracteres.</span>
          <span>{descriptionLength}/500</span>
        </div>

        {errors.description ? (
          <p
            id="description-error"
            role="alert"
            className="mt-2 text-sm font-medium text-red-600"
          >
            {errors.description.message}
          </p>
        ) : null}
      </div>

      <fieldset>
        <legend className="text-sm font-semibold text-slate-800">
          Categorias atendidas
        </legend>

        <p className="mt-1 text-sm text-slate-500">
          Selecione de uma a dez categorias oficiais ou sugeridas.
        </p>

        {categoriesLoadState === "loading" ? (
          <p className="mt-3 text-sm text-slate-500">
            Carregando categorias oficiais...
          </p>
        ) : null}

        {categoriesLoadState === "error" ? (
          <p className="mt-3 text-sm text-slate-500">
            Não foi possível carregar as categorias no momento.
          </p>
        ) : null}

        {categoriesLoadState === "empty" ? (
          <p className="mt-3 text-sm text-slate-500">
            Nenhuma categoria disponível no momento.
          </p>
        ) : null}

        {categoriesLoadState === "success" ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {categories.map((category) => (
              (() => {
                const isSelected = selectedCategories.includes(category.slug);
                const isDisabled =
                  !canSubmitWithCategories ||
                  (!isSelected && selectedCategoryCount >= 10);

                return (
                  <label
                    key={category.id}
                    className={`flex items-center gap-3 rounded-xl border border-slate-200 p-4 transition-colors ${
                      isDisabled
                        ? "cursor-not-allowed opacity-60"
                        : "cursor-pointer hover:border-blue-300 hover:bg-blue-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      value={category.slug}
                      className="size-4 shrink-0 rounded border-slate-300 text-blue-600 focus:ring-blue-600 disabled:cursor-not-allowed"
                      disabled={isDisabled}
                      {...register("categories")}
                    />

                    <span className="text-sm font-medium text-slate-700">
                      {category.name}
                    </span>
                  </label>
                );
              })()
            ))}
          </div>
        ) : null}

        {errors.categories ? (
          <p role="alert" className="mt-2 text-sm font-medium text-red-600">
            {errors.categories.message}
          </p>
        ) : null}

        <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-5">
          <p className="text-base font-bold text-slate-900">
            Não encontrou sua categoria?
          </p>
          <p className="mt-2 text-sm leading-6 text-slate-700">
            Se seu serviço não aparece na lista, clique no botão abaixo para sugerir sua categoria. A Soravi vai analisar sua sugestão.
          </p>

          <button
            type="button"
            onClick={() => {
              setIsSuggestionFormOpen((current) => !current);
              setSuggestionError(null);
            }}
            className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-700 px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 sm:w-auto"
            aria-expanded={isSuggestionFormOpen}
            aria-controls="category-suggestion-form"
          >
            <Lightbulb aria-hidden="true" className="size-4" />
            {isSuggestionFormOpen ? "Fechar sugestão" : "Sugerir minha categoria"}
          </button>

          {isSuggestionFormOpen ? (
            <div id="category-suggestion-form" className="mt-4 space-y-3">
              <div>
                <label
                  htmlFor="suggestedCategoryName"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Categoria sugerida
                </label>
                <input
                  id="suggestedCategoryName"
                  type="text"
                  value={suggestedCategoryName}
                  onChange={(event) => setSuggestedCategoryName(event.target.value)}
                  maxLength={120}
                  placeholder="Exemplo: Técnico em aquecedor"
                  className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  aria-invalid={Boolean(suggestionError)}
                />
              </div>

              <div>
                <label
                  htmlFor="suggestedCategoryDescription"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Descrição (opcional)
                </label>
                <textarea
                  id="suggestedCategoryDescription"
                  rows={3}
                  value={suggestedCategoryDescription}
                  onChange={(event) => setSuggestedCategoryDescription(event.target.value)}
                  maxLength={1000}
                  placeholder="Descreva rapidamente o tipo de serviço sugerido."
                  className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-slate-950 outline-none transition placeholder:text-slate-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {suggestionError ? (
                <p role="alert" className="text-sm font-medium text-red-600">
                  {suggestionError}
                </p>
              ) : null}

              {requestedCategories.length > 0 ? <p role="status" className="text-sm font-medium text-blue-700">Solicitações adicionadas: {requestedCategories.map((item) => item.suggestedName).join(", ")}. Elas serão analisadas após o cadastro e não garantem aprovação nem oportunidades.</p> : null}

              <button
                type="button"
                onClick={() => {
                  void handleCategorySuggestionSubmit();
                }}
                className="inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                Adicionar ao cadastro
              </button>
            </div>
          ) : null}
        </div>
      </fieldset>

      </div>
      <div hidden={step !== 2} className="space-y-5">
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


      <div className="flex flex-col gap-3 sm:flex-row">
      {step > 0 ? <button type="button" onClick={() => { setStep((current) => current - 1); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="min-h-12 rounded-xl border border-slate-300 px-5 font-semibold text-slate-800">Voltar</button> : null}
      {step < 2 ? <button type="button" onClick={() => void advance()} className="min-h-12 w-full rounded-xl bg-blue-600 px-5 font-semibold text-white hover:bg-blue-700">Avançar</button> : <button
        type="submit"
        disabled={!canSubmitWithCategories}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-400 disabled:hover:bg-slate-400"
      >
        Criar conta profissional
      </button>}
      </div>

      <p className="text-center text-sm text-slate-600">
        Já possui uma conta?{" "}
        <Link
          href="/entrar"
          className="font-semibold text-blue-600 transition-colors hover:text-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
        >
          Entrar
        </Link>
      </p>
    </form>
  );
}
