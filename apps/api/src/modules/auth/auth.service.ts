import { randomUUID } from "node:crypto";

import {
  BadRequestException,
  Inject,
  Optional,
  Injectable,
} from "@nestjs/common";
import {
  argon2id,
  hash as hashPassword,
  verify as verifyPassword,
} from "argon2";

import { normalizeBrazilianPhoneToE164 } from "../../common/phone/brazilian-phone";
import { PrismaService } from "../../database/prisma.service";
import {
  LegalDocumentType,
  CommunicationChannel,
  NotificationType,
  Prisma,
  Role,
  UserStatus,
} from "../../generated/prisma/client";
import { UsersService } from "../users/users.service";
import { PERSONAL_IDENTITY_RECORDING_SERVICE } from "../users/personal-identity-recording.provider";
import { PersonalIdentityRecordingService } from "../users/personal-identity-recording.service";
import { LoginResponseDto } from "./dto/login-response.dto";
import { LoginUserDto } from "./dto/login-user.dto";
import { RegisterResponseDto } from "./dto/register-response.dto";
import { RegisterUserDto } from "./dto/register-user.dto";
import { AccountUnavailableException } from "./errors/account-unavailable.exception";
import { EmailAlreadyInUseException } from "./errors/email-already-in-use.exception";
import { InvalidCredentialsException } from "./errors/invalid-credentials.exception";
import { PhoneAlreadyInUseException } from "./errors/phone-already-in-use.exception";
import { InvalidRefreshTokenException } from "./errors/invalid-refresh-token.exception";
import { AuthTokensService } from "./auth-tokens.service";
import { ensurePasswordIsAllowed } from "./password-policy/password-policy";
import { isWithinAuthRefreshReplayGracePeriod } from "./auth-refresh-replay";
import {
  capAuthSessionExpiresAt,
  getAuthSessionAbsoluteExpiresAt,
} from "./auth-session-lifetime";
import { RefreshResponseDto } from "./dto/refresh-response.dto";
import { RefreshTokenDto } from "./dto/refresh-token.dto";

interface LoginSessionResult {
  response: LoginResponseDto;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

interface RefreshSessionResult {
  response: RefreshResponseDto;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

const PUBLIC_REGISTRATION_ROLES: readonly Role[] = [
  Role.CUSTOMER,
  Role.PROFESSIONAL,
];

const MAX_ACTIVE_AUTH_SESSIONS = 5;

const LOGIN_ALLOWED_STATUSES: readonly UserStatus[] = [
  UserStatus.PENDING,
  UserStatus.ACTIVE,
];

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly authTokensService: AuthTokensService,
    @Optional() @Inject(PERSONAL_IDENTITY_RECORDING_SERVICE)
    private readonly personalIdentityRecordingService?: PersonalIdentityRecordingService,
  ) { }

  async register(
    input: RegisterUserDto,
  ): Promise<RegisterResponseDto> {
    this.ensurePublicRegistrationRole(input.initialRole);
    if (input.cpf && input.initialRole !== Role.PROFESSIONAL) throw new BadRequestException({ code: "INVALID_CPF_ROLE", message: "CPF disponível apenas no cadastro profissional." });
    if (input.cpf && !this.personalIdentityRecordingService) throw new BadRequestException({ code: "PERSONAL_IDENTITY_RECORDING_UNAVAILABLE", message: "Não foi possível registrar o CPF agora." });

    const professionalCategorySlugs =
      input.initialRole === Role.PROFESSIONAL
        ? this.validateProfessionalCategorySlugs(
            input.categorySlugs,
          )
        : [];
    const professionalCategoryRequests = input.initialRole === Role.PROFESSIONAL
      ? this.validateProfessionalCategoryRequests(input.categoryRequests)
      : [];

    if (input.initialRole === Role.PROFESSIONAL && professionalCategorySlugs.length + professionalCategoryRequests.length < 1) {
      throw new BadRequestException({ code: "INVALID_CATEGORIES", message: "Selecione ou solicite de 1 a 10 categorias." });
    }
    if (professionalCategorySlugs.length + professionalCategoryRequests.length > 10) {
      throw new BadRequestException({ code: "INVALID_CATEGORIES", message: "O total de categorias e solicitações não pode ultrapassar dez." });
    }

    const normalizedEmail = this.normalizeEmail(input.email);
    const presentedPhone = input.phone?.trim();
    const normalizedPhone = presentedPhone
      ? normalizeBrazilianPhoneToE164(presentedPhone)
      : null;

    if (input.phone != null && normalizedPhone === null) {
      throw new BadRequestException({
        code: "INVALID_BRAZILIAN_PHONE",
        message: "Informe um telefone brasileiro válido com DDD.",
      });
    }

    const existingUser = await this.prisma.user.findFirst({
      where: {
        OR: [
          {
            emailNormalized: normalizedEmail,
          },
          ...(normalizedPhone
            ? [
              {
                phoneNormalized: normalizedPhone,
              },
            ]
            : []),
        ],
        deletedAt: null,
      },
      select: {
        emailNormalized: true,
        phoneNormalized: true,
      },
    });

    if (existingUser?.emailNormalized === normalizedEmail) {
      throw new EmailAlreadyInUseException();
    }

    if (
      normalizedPhone &&
      existingUser?.phoneNormalized === normalizedPhone
    ) {
      throw new PhoneAlreadyInUseException();
    }

    ensurePasswordIsAllowed(input.password);

    const passwordHash = await hashPassword(input.password, {
      type: argon2id,
    });

    let createdUserId: string;

    try {
      createdUserId = await this.prisma.$transaction(
        async (transaction) => {
          const professionalCategories =
            input.initialRole === Role.PROFESSIONAL
              ? await this.findActiveCategoriesBySlug(
                  transaction,
                  professionalCategorySlugs,
                )
              : [];

          const user = await transaction.user.create({
            data: {
              name: input.name.trim(),
              email: input.email.trim(),
              emailNormalized: normalizedEmail,
              passwordHash,
              phone: presentedPhone || null,
              phoneNormalized: normalizedPhone,
              phoneVerifiedAt: null,
              status: UserStatus.PENDING,
              roles: {
                create: {
                  role: input.initialRole,
                },
              },
              legalAcceptances: {
                create: [
                  {
                    documentType:
                      LegalDocumentType.TERMS_OF_USE,
                    documentVersion:
                      input.acceptedTermsVersion.trim(),
                  },
                  {
                    documentType:
                      LegalDocumentType.PRIVACY_POLICY,
                    documentVersion:
                      input.acceptedPrivacyPolicyVersion.trim(),
                  },
                ],
              },
            },
            select: {
              id: true,
            },
          });

          const choices = [
            { channel: CommunicationChannel.WHATSAPP, enabled: input.whatsappCommunications },
            { channel: CommunicationChannel.EMAIL, enabled: input.emailCommunications },
          ];
          const eventTypes = [NotificationType.OPPORTUNITY_CREATED, NotificationType.PROPOSAL_CREATED, NotificationType.PROFESSIONAL_REGISTRATION_REMINDER];
          const preferences = choices.flatMap(({ channel, enabled }) => enabled === undefined ? [] : eventTypes.map((eventType) => ({ userId: user.id, channel, eventType, enabled, consentVersion: "communications-registration-v1", consentPurpose: "Comunicações sobre conta, solicitações, oportunidades e propostas", consentSource: "registration", optedInAt: enabled ? new Date() : null, optedOutAt: null })));
          if (preferences.length > 0) await transaction.communicationPreference.createMany({ data: preferences });

          if (input.initialRole === Role.CUSTOMER) {
            await transaction.customerProfile.create({
              data: {
                userId: user.id,
              },
            });
          }

          if (input.initialRole === Role.PROFESSIONAL) {
            if (input.cpf) await this.personalIdentityRecordingService!.recordInitialInTransaction(transaction, user.id, input.cpf);
            const professionalProfile =
              await transaction.professionalProfile.create({
              data: {
                userId: user.id,
                displayName: input.name.trim(),
                professionalTitle: input.professionalTitle,
                serviceArea: input.serviceArea,
                bio: input.description,
              },
            });

            await transaction.professionalCategory.createMany({
              data: professionalCategories.map(
                (category) => ({
                  professionalProfileId:
                    professionalProfile.id,
                  categoryId: category.id,
                }),
              ),
            });
            if (professionalCategoryRequests.length > 0) {
              await transaction.categoryRequest.createMany({
                data: professionalCategoryRequests.map((request) => ({
                  professionalProfileId: professionalProfile.id,
                  suggestedName: request.suggestedName,
                  suggestedNameNormalized: request.suggestedNameNormalized,
                  description: request.description,
                })),
              });
            }
          }

          return user.id;
        },
      );
    } catch (error: unknown) {
      this.handleUniqueConstraintError(error);
      throw error;
    }

    const safeUser =
      await this.usersService.findSafeById(createdUserId);

    return new RegisterResponseDto(safeUser);
  }

  async login(
    input: LoginUserDto,
  ): Promise<LoginResponseDto> {
    return (await this.loginWithSession(input)).response;
  }

  async loginWithSession(
    input: LoginUserDto,
  ): Promise<LoginSessionResult> {
    const normalizedEmail = this.normalizeEmail(input.email);

    const user = await this.prisma.user.findFirst({
      where: {
        emailNormalized: normalizedEmail,
        deletedAt: null,
      },
      select: {
        id: true,
        passwordHash: true,
        status: true,
        roles: {
          select: {
            role: true,
          },
        },
      },
    });

    if (!user) {
      throw new InvalidCredentialsException();
    }

    const passwordMatches = await verifyPassword(
      user.passwordHash,
      input.password,
    );

    if (!passwordMatches) {
      throw new InvalidCredentialsException();
    }

    this.ensureLoginAllowed(user.status);

    const sessionId = randomUUID();
    const createdAt = new Date();

    const roles = user.roles.map(
      (userRole) => userRole.role,
    );

    const tokens =
      await this.authTokensService.createTokens({
        userId: user.id,
        sessionId,
        roles,
      });

    const expiresAt = capAuthSessionExpiresAt(
      tokens.refreshTokenExpiresAt,
      getAuthSessionAbsoluteExpiresAt(createdAt),
    );

    await this.prisma.$transaction(async (transaction) => {
      // A atualização real do usuário serializa os logins da mesma conta.
      const lockedUser = await transaction.user.update({
        where: { id: user.id },
        data: { lastLoginAt: createdAt },
        select: { passwordHash: true, status: true, deletedAt: true },
      });

      if (
        lockedUser.passwordHash !== user.passwordHash ||
        lockedUser.deletedAt !== null
      ) {
        throw new InvalidCredentialsException();
      }

      this.ensureLoginAllowed(lockedUser.status);

      const sessions = await transaction.authSession.findMany({
        where: {
          userId: user.id,
          revokedAt: null,
          expiresAt: { gt: createdAt },
        },
        select: { id: true, createdAt: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      const activeSessions = sessions.filter(
        (session) => getAuthSessionAbsoluteExpiresAt(session.createdAt) > createdAt,
      );
      const revokeCount = activeSessions.length - (MAX_ACTIVE_AUTH_SESSIONS - 1);

      if (revokeCount > 0) {
        await transaction.authSession.updateMany({
          where: {
            id: { in: activeSessions.slice(0, revokeCount).map((session) => session.id) },
            userId: user.id,
            revokedAt: null,
          },
          data: { revokedAt: createdAt },
        });
      }

      await transaction.authSession.create({
        data: {
          id: sessionId,
          userId: user.id,
          refreshTokenHash: tokens.refreshTokenHash,
          createdAt,
          expiresAt,
        },
      });
    });

    const safeUser =
      await this.usersService.findSafeById(user.id);

    return {
      response: new LoginResponseDto({
        user: safeUser,
        accessToken: tokens.accessToken,
        accessTokenExpiresIn:
          tokens.accessTokenExpiresIn,
      }),
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresAt: expiresAt,
    };
  }

  async refresh(
    input: RefreshTokenDto,
  ): Promise<RefreshResponseDto> {
    return (await this.refreshWithSession(input)).response;
  }

  async refreshWithSession(
    input: RefreshTokenDto,
  ): Promise<RefreshSessionResult> {
    const refreshToken = input.refreshToken;

    if (!refreshToken) {
      throw new InvalidRefreshTokenException();
    }

    const refreshTokenHash =
      this.authTokensService.hashRefreshToken(
        refreshToken,
      );

    const now = new Date();

    const session =
      await this.prisma.authSession.findUnique({
        where: {
          refreshTokenHash,
        },
        select: {
          id: true,
          userId: true,
          createdAt: true,
          expiresAt: true,
          revokedAt: true,
          user: {
            select: {
              status: true,
              deletedAt: true,
              roles: {
                select: {
                  role: true,
                },
              },
            },
          },
        },
      });

    if (!session) {
      await this.detectAndHandleRefreshTokenReplay(
        refreshTokenHash,
        now,
      );

      throw new InvalidRefreshTokenException();
    }

    if (
      session.revokedAt !== null ||
      session.expiresAt <= now ||
      session.user.deletedAt !== null
    ) {
      throw new InvalidRefreshTokenException();
    }

    const absoluteExpiresAt = getAuthSessionAbsoluteExpiresAt(session.createdAt);

    if (absoluteExpiresAt <= now) {
      throw new InvalidRefreshTokenException();
    }

    this.ensureLoginAllowed(session.user.status);

    const roles = session.user.roles.map(
      (userRole) => userRole.role,
    );

    const tokens =
      await this.authTokensService.createTokens({
        userId: session.userId,
        sessionId: session.id,
        roles,
      });

    const expiresAt = capAuthSessionExpiresAt(
      tokens.refreshTokenExpiresAt,
      absoluteExpiresAt,
    );

    const rotated = await this.prisma.$transaction(
      async (transaction) => {
        const rotationResult =
          await transaction.authSession.updateMany({
            where: {
              id: session.id,
              refreshTokenHash,
              revokedAt: null,
              expiresAt: {
                gt: now,
              },
            },
            data: {
              refreshTokenHash:
                tokens.refreshTokenHash,
              expiresAt,
              lastUsedAt: now,
            },
          });

        if (rotationResult.count !== 1) {
          return false;
        }

        await transaction.authRefreshTokenHistory.create(
          {
            data: {
              sessionId: session.id,
              tokenHash: refreshTokenHash,
              rotatedAt: now,
              expiresAt: session.expiresAt,
            },
          },
        );

        return true;
      },
    );

    if (!rotated) {
      await this.detectAndHandleRefreshTokenReplay(
        refreshTokenHash,
        now,
      );

      throw new InvalidRefreshTokenException();
    }

    return {
      response: new RefreshResponseDto({
        accessToken: tokens.accessToken,
        accessTokenExpiresIn:
          tokens.accessTokenExpiresIn,
      }),
      refreshToken: tokens.refreshToken,
      refreshTokenExpiresAt: expiresAt,
    };
  }

  private async detectAndHandleRefreshTokenReplay(
    tokenHash: string,
    now: Date,
  ): Promise<void> {
    const history =
      await this.prisma.authRefreshTokenHistory.findUnique(
        {
          where: {
            tokenHash,
          },
          select: {
            id: true,
            sessionId: true,
            rotatedAt: true,
            expiresAt: true,
            replayedAt: true,
            session: {
              select: {
                id: true,
                createdAt: true,
                expiresAt: true,
                revokedAt: true,
              },
            },
          },
        },
      );

    if (!history) {
      return;
    }

    if (history.expiresAt <= now) {
      return;
    }

    if (
      isWithinAuthRefreshReplayGracePeriod(
        history.rotatedAt,
        now,
      )
    ) {
      return;
    }

    const session = history.session;
    const absoluteExpiresAt =
      getAuthSessionAbsoluteExpiresAt(session.createdAt);

    if (
      session.revokedAt !== null ||
      session.expiresAt <= now ||
      absoluteExpiresAt <= now
    ) {
      return;
    }

    await this.prisma.$transaction(async (transaction) => {
      await transaction.authRefreshTokenHistory.updateMany(
        {
          where: {
            id: history.id,
            replayedAt: null,
          },
          data: {
            replayedAt: now,
          },
        },
      );

      await transaction.authSession.updateMany({
        where: {
          id: session.id,
          revokedAt: null,
          expiresAt: {
            gt: now,
          },
        },
        data: {
          revokedAt: now,
        },
      });
    });
  }

  async logout(
    input: RefreshTokenDto,
  ): Promise<void> {
    if (!input.refreshToken) {
      return;
    }

    const refreshTokenHash =
      this.authTokensService.hashRefreshToken(
        input.refreshToken,
      );

    const now = new Date();

    await this.prisma.authSession.updateMany({
      where: {
        refreshTokenHash,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
        lastUsedAt: now,
      },
    });
  }

  private ensurePublicRegistrationRole(role: Role): void {
    if (!PUBLIC_REGISTRATION_ROLES.includes(role)) {
      throw new BadRequestException({
        code: "INVALID_INITIAL_ROLE",
        message:
          "O papel inicial deve ser CUSTOMER ou PROFESSIONAL.",
      });
    }
  }

  private ensureLoginAllowed(status: UserStatus): void {
    if (!LOGIN_ALLOWED_STATUSES.includes(status)) {
      throw new AccountUnavailableException();
    }
  }

  private validateProfessionalCategorySlugs(
    categorySlugs: string[] | undefined,
  ): string[] {
    if (!categorySlugs || categorySlugs.length === 0) return [];

    const normalizedCategorySlugs = categorySlugs.map(
      (categorySlug) => categorySlug.trim(),
    );

    if (
      normalizedCategorySlugs.some(
        (categorySlug) => categorySlug.length === 0,
      )
    ) {
      throw new BadRequestException({
        code: "INVALID_CATEGORY_SLUGS",
        message:
          "Selecione de 1 a 10 categorias válidas.",
      });
    }

    if (
      normalizedCategorySlugs.length > 10 ||
      new Set(normalizedCategorySlugs).size !==
        normalizedCategorySlugs.length
    ) {
      throw new BadRequestException({
        code: "INVALID_CATEGORY_SLUGS",
        message:
          "Selecione de 1 a 10 categorias válidas.",
      });
    }

    return normalizedCategorySlugs;
  }

  private validateProfessionalCategoryRequests(value: RegisterUserDto["categoryRequests"]): Array<{ suggestedName: string; suggestedNameNormalized: string; description: string | null }> {
    if (!value || value.length === 0) return [];
    const requests = value.map((item) => {
      const suggestedName = typeof item?.suggestedName === "string" ? item.suggestedName.trim().replace(/\s+/g, " ") : "";
      const description = typeof item?.description === "string" ? item.description.trim() || null : null;
      if (suggestedName.length < 2 || suggestedName.length > 120 || (description?.length ?? 0) > 1000) {
        throw new BadRequestException({ code: "INVALID_CATEGORY_REQUESTS", message: "Informe categorias solicitadas válidas." });
      }
      return { suggestedName, suggestedNameNormalized: suggestedName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), description };
    });
    if (new Set(requests.map((request) => request.suggestedNameNormalized)).size !== requests.length) {
      throw new BadRequestException({ code: "INVALID_CATEGORY_REQUESTS", message: "Não repita categorias solicitadas." });
    }
    return requests;
  }

  private async findActiveCategoriesBySlug(
    transaction: Prisma.TransactionClient,
    categorySlugs: string[],
  ): Promise<Array<{ id: string; slug: string }>> {
    const categories = await transaction.category.findMany({
      where: {
        slug: {
          in: categorySlugs,
        },
        isActive: true,
      },
      select: {
        id: true,
        slug: true,
      },
    });

    if (categories.length !== categorySlugs.length) {
      throw new BadRequestException({
        code: "INVALID_CATEGORY_SLUGS",
        message:
          "Selecione de 1 a 10 categorias válidas.",
      });
    }

    return categories;
  }

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  private handleUniqueConstraintError(
    error: unknown,
  ): void {
    if (!this.isUniqueConstraintError(error)) {
      return;
    }

    const target = this.getUniqueConstraintTarget(error);

    if (target.includes("phone_normalized")) {
      throw new PhoneAlreadyInUseException();
    }

    throw new EmailAlreadyInUseException();
  }

  private getUniqueConstraintTarget(
    error: Prisma.PrismaClientKnownRequestError,
  ): string[] {
    const target = error.meta?.target;

    if (Array.isArray(target)) {
      return target.filter(
        (value): value is string =>
          typeof value === "string",
      );
    }

    if (typeof target === "string") {
      return [target];
    }

    return [];
  }

  private isUniqueConstraintError(
    error: unknown,
  ): error is Prisma.PrismaClientKnownRequestError {
    return (
      error instanceof
      Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    );
  }
}
