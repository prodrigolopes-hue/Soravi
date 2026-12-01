import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from "@nestjs/common";
import {
  argon2id,
  hash as hashPassword,
  verify as verifyPassword,
} from "argon2";

import {
  Prisma,
  ProfessionalVerificationStatus,
  Role,
  UserStatus,
} from "../../generated/prisma/client";
import { PrismaService } from "../../database/prisma.service";
import { UserResponseDto } from "../users/dto/user-response.dto";
import { UsersService } from "../users/users.service";
import { InvalidCredentialsException } from "./errors/invalid-credentials.exception";
import { InvalidRefreshTokenException } from "./errors/invalid-refresh-token.exception";
import { AuthService } from "./auth.service";
import { AuthTokensService } from "./auth-tokens.service";
import { LoginUserDto } from "./dto/login-user.dto";
import { RegisterUserDto } from "./dto/register-user.dto";
import { SORAVI_COMMON_PASSWORDS_BLOCKLIST } from "./password-policy/common-passwords";
import { PasswordTooCommonException } from "./password-policy/password-too-common.exception";

jest.mock("argon2", () => ({
  argon2id: 2,
  hash: jest.fn(),
  verify: jest.fn(),
}));

interface TransactionClientMock {
  user: {
    create: jest.Mock;
    update: jest.Mock;
  };
  authSession: {
    findMany: jest.Mock;
    updateMany: jest.Mock;
    create: jest.Mock;
  };
  authRefreshTokenHistory: {
    create: jest.Mock;
    updateMany: jest.Mock;
  };
  customerProfile: {
    create: jest.Mock;
  };
  professionalProfile: {
    create: jest.Mock;
  };
  category: {
    findMany: jest.Mock;
  };
  professionalCategory: {
    createMany: jest.Mock;
  };
  communicationPreference: { createMany: jest.Mock };
}

describe("AuthService", () => {
  const userId = "525afb87-2b81-4de7-9606-8f382fff3341";
  const customerProfileId =
    "26c03da3-548b-4de6-bf75-783b1fade521";
  const professionalProfileId =
    "46c03da3-548b-4de6-bf75-783b1fade999";
  const sessionId =
    "725afb87-2b81-4de7-9606-8f382fff3341";
  const validRefreshToken =
    "valid-refresh-token-with-more-than-thirty-two-characters";
  const hashPasswordMock =
    hashPassword as jest.MockedFunction<typeof hashPassword>;
  const verifyPasswordMock =
    verifyPassword as jest.MockedFunction<
      typeof verifyPassword
    >;

  let authService: AuthService;

  let prismaMock: {
    user: {
      findFirst: jest.Mock;
      update: jest.Mock;
    };
    authSession: {
      create: jest.Mock;
      findUnique: jest.Mock;
      updateMany: jest.Mock;
    };
    authRefreshTokenHistory: {
      findUnique: jest.Mock;
    };
    $transaction: jest.Mock;
  };

  let usersServiceMock: {
    findSafeById: jest.Mock;
  };

  let authTokensServiceMock: {
    createTokens: jest.Mock;
    hashRefreshToken: jest.Mock;
  };

  let transactionClientMock: TransactionClientMock;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(new Date("2026-08-01T12:00:00.000Z"));
    prismaMock = {
      user: {
        findFirst: jest.fn(),
        update: jest.fn(),
      },
      authSession: {
        create: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
      },
      authRefreshTokenHistory: {
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    prismaMock.user.update.mockResolvedValue({
      id: userId,
    });

    prismaMock.authSession.create.mockResolvedValue({
      id: "session-id-test",
    });

    prismaMock.authSession.findUnique.mockResolvedValue(null);

    prismaMock.authSession.updateMany.mockResolvedValue({
      count: 1,
    });

    prismaMock.authRefreshTokenHistory.findUnique.mockResolvedValue(
      null,
    );

    prismaMock.$transaction.mockImplementation(
      async (
        input:
          | ((
            transaction: TransactionClientMock,
          ) => Promise<unknown>)
          | Promise<unknown>[],
      ) => {
        if (typeof input === "function") {
          return input(transactionClientMock);
        }

        return Promise.all(input);
      },
    );

    usersServiceMock = {
      findSafeById: jest.fn(),
    };

    authTokensServiceMock = {
      createTokens: jest.fn(),
      hashRefreshToken: jest.fn(),
    };

    authTokensServiceMock.hashRefreshToken.mockReturnValue(
      "current-refresh-token-hash",
    );

    authTokensServiceMock.createTokens.mockResolvedValue({
      accessToken: "access-token-test",
      refreshToken: "refresh-token-test",
      refreshTokenHash: "refresh-token-hash-test",
      accessTokenExpiresIn: 900,
      refreshTokenExpiresAt: new Date(
        "2026-08-31T12:00:00.000Z",
      ),
    });

    transactionClientMock = {
      user: {
        create: jest.fn(),
        update: jest.fn().mockResolvedValue({
          passwordHash: "hashed-password",
          status: UserStatus.ACTIVE,
          deletedAt: null,
        }),
      },
      authSession: {
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        create: jest.fn().mockResolvedValue({ id: "session-id-test" }),
      },
      authRefreshTokenHistory: {
        create: jest.fn().mockResolvedValue({ id: "history-id-test" }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      customerProfile: {
        create: jest.fn(),
      },
      professionalProfile: {
        create: jest.fn(),
      },
      category: {
        findMany: jest.fn(),
      },
      professionalCategory: {
        createMany: jest.fn(),
      },
      communicationPreference: { createMany: jest.fn() },
    };

    authService = new AuthService(
      prismaMock as unknown as PrismaService,
      usersServiceMock as unknown as UsersService,
      authTokensServiceMock as unknown as AuthTokensService,
    );

    hashPasswordMock.mockReset();
    hashPasswordMock.mockResolvedValue("hashed-password");

    verifyPasswordMock.mockReset();
    verifyPasswordMock.mockResolvedValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  it("registra escolhas de comunicação por canal durante o cadastro", async () => {
    const input = { ...createRegistrationInput(Role.CUSTOMER), whatsappCommunications: true, emailCommunications: false };
    prismaMock.user.findFirst.mockResolvedValue(null);
    transactionClientMock.user.create.mockResolvedValue({ id: userId });
    transactionClientMock.customerProfile.create.mockResolvedValue({ id: customerProfileId, userId });
    usersServiceMock.findSafeById.mockResolvedValue(createCustomerResponse());
    await authService.register(input);
    const data = transactionClientMock.communicationPreference.createMany.mock.calls[0][0].data as Array<{ channel: string; eventType: string; enabled: boolean; optedInAt: Date | null }>;
    expect(data).toHaveLength(6);
    expect(data).toEqual(expect.arrayContaining([expect.objectContaining({ channel: "WHATSAPP", eventType: "PROFESSIONAL_REGISTRATION_REMINDER", enabled: true, optedInAt: expect.any(Date) }), expect.objectContaining({ channel: "EMAIL", eventType: "PROFESSIONAL_REGISTRATION_REMINDER", enabled: false, optedInAt: null })]));
  });

  it("deve cadastrar um cliente dentro de uma transação", async () => {
    const input = createRegistrationInput(Role.CUSTOMER);

    prismaMock.user.findFirst.mockResolvedValue(null);

    transactionClientMock.user.create.mockResolvedValue({
      id: userId,
    });

    transactionClientMock.customerProfile.create.mockResolvedValue({
      id: customerProfileId,
      userId,
    });


    const safeUser = createCustomerResponse();

    usersServiceMock.findSafeById.mockResolvedValue(safeUser);

    const response = await authService.register(input);

    expect(hashPasswordMock).toHaveBeenCalledWith(
      input.password,
      {
        type: argon2id,
      },
    );

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);

    expect(
      transactionClientMock.user.create,
    ).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Maria da Silva",
          email: "maria.teste@soravi.com.br",
          emailNormalized: "maria.teste@soravi.com.br",
          passwordHash: "hashed-password",
          phone: "+55 11 99999-9999",
          phoneNormalized: "+5511999999999",
          phoneVerifiedAt: null,
          status: UserStatus.PENDING,
          roles: {
            create: {
              role: Role.CUSTOMER,
            },
          },
        }),
      }),
    );

    expect(
      transactionClientMock.customerProfile.create,
    ).toHaveBeenCalledWith({
      data: {
        userId,
      },
    });

    expect(
      transactionClientMock.professionalProfile.create,
    ).not.toHaveBeenCalled();

    expect(
      usersServiceMock.findSafeById,
    ).toHaveBeenCalledWith(userId);

    expect(response.data).toEqual(safeUser);
    expect(response.data).not.toHaveProperty("password");
    expect(response.data).not.toHaveProperty("passwordHash");
    expect(response.data).not.toHaveProperty("sessions");
  });

  it.each(["(21) 99999-9999", "+55 21 99999-9999"])(
    "salva entradas equivalentes em E.164: %s",
    async (phone) => {
      const input = createRegistrationInput(Role.CUSTOMER);
      input.phone = phone;
      prismaMock.user.findFirst.mockResolvedValue(null);
      transactionClientMock.user.create.mockResolvedValue({ id: userId });
      transactionClientMock.customerProfile.create.mockResolvedValue({
        id: customerProfileId,
        userId,
      });
      usersServiceMock.findSafeById.mockResolvedValue(createCustomerResponse());

      await authService.register(input);

      expect(transactionClientMock.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            phone,
            phoneNormalized: "+5521999999999",
            phoneVerifiedAt: null,
          }),
        }),
      );
    },
  );

  it("não cria usuário quando o telefone é inválido", async () => {
    const input = createRegistrationInput(Role.CUSTOMER);
    input.phone = "telefone inválido";

    await expect(authService.register(input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prismaMock.user.findFirst).not.toHaveBeenCalled();
    expect(hashPasswordMock).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("não cria usuário quando a senha é comum", async () => {
    const input = createRegistrationInput(Role.CUSTOMER);
    input.password = SORAVI_COMMON_PASSWORDS_BLOCKLIST[0];

    prismaMock.user.findFirst.mockResolvedValue(null);

    await expect(authService.register(input)).rejects.toBeInstanceOf(
      PasswordTooCommonException,
    );
    expect(hashPasswordMock).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("registra CPF protegido na mesma transação da conta profissional", async () => {
    const input = { ...createRegistrationInput(Role.PROFESSIONAL, ["eletricista"]), cpf: "529.982.247-25" };
    const identity = { recordInitialInTransaction: jest.fn().mockResolvedValue(undefined) };
    authService = new AuthService(prismaMock as unknown as PrismaService, usersServiceMock as unknown as UsersService, authTokensServiceMock as unknown as AuthTokensService, identity as never);
    prismaMock.user.findFirst.mockResolvedValue(null);
    transactionClientMock.category.findMany.mockResolvedValue([{ id: "category-id", slug: "eletricista" }]);
    transactionClientMock.user.create.mockResolvedValue({ id: userId });
    transactionClientMock.professionalProfile.create.mockResolvedValue({ id: professionalProfileId, userId });
    usersServiceMock.findSafeById.mockResolvedValue(createProfessionalResponse());
    await authService.register(input);
    expect(identity.recordInitialInTransaction).toHaveBeenCalledWith(transactionClientMock, userId, input.cpf);
    expect(transactionClientMock.user.create.mock.calls[0][0].data).not.toHaveProperty("cpf");
  });

  it("interrompe o cadastro com CPF se a proteção estiver indisponível", async () => {
    const input = { ...createRegistrationInput(Role.PROFESSIONAL, ["eletricista"]), cpf: "529.982.247-25" };
    await expect(authService.register(input)).rejects.toMatchObject({ response: { code: "PERSONAL_IDENTITY_RECORDING_UNAVAILABLE" } });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("deve cadastrar um profissional com perfil profissional", async () => {
    const input = createRegistrationInput(Role.PROFESSIONAL, [
      "eletricista",
    ]);

    prismaMock.user.findFirst.mockResolvedValue(null);

    transactionClientMock.category.findMany.mockResolvedValue([
      {
        id: "category-eletricista-id",
        slug: "eletricista",
      },
    ]);

    transactionClientMock.user.create.mockResolvedValue({
      id: userId,
    });

    transactionClientMock.professionalProfile.create.mockResolvedValue({
      id: professionalProfileId,
      userId,
    });

    prismaMock.$transaction.mockImplementation(
      async (
        callback: (
          transaction: TransactionClientMock,
        ) => Promise<string>,
      ) => callback(transactionClientMock),
    );

    const safeUser = createProfessionalResponse();

    usersServiceMock.findSafeById.mockResolvedValue(safeUser);

    const response = await authService.register(input);

    expect(
      transactionClientMock.category.findMany,
    ).toHaveBeenCalledWith({
      where: {
        slug: {
          in: ["eletricista"],
        },
        isActive: true,
      },
      select: {
        id: true,
        slug: true,
      },
    });

    expect(
      transactionClientMock.professionalProfile.create,
    ).toHaveBeenCalledWith({
      data: {
        userId,
        displayName: "Maria da Silva",
        professionalTitle: "Eletricista residencial",
        serviceArea: "São Paulo e região",
        bio: "Profissional com experiência em instalações elétricas residenciais.",
      },
    });

    expect(
      transactionClientMock.professionalCategory.createMany,
    ).toHaveBeenCalledWith({
      data: [
        {
          professionalProfileId:
            professionalProfileId,
          categoryId:
            "category-eletricista-id",
        },
      ],
    });

    expect(
      transactionClientMock.customerProfile.create,
    ).not.toHaveBeenCalled();

    expect(response.data.roles).toEqual([
      Role.PROFESSIONAL,
    ]);

    expect(response.data.professionalProfile).toEqual({
      id: professionalProfileId,
      displayName: "Maria da Silva",
      verificationStatus:
        ProfessionalVerificationStatus.NOT_STARTED,
      reviewNotes: null,
      isAvailable: true,
    });
  });

  it("deve cadastrar um profissional com três categorias válidas", async () => {
    const input = createRegistrationInput(Role.PROFESSIONAL, [
      "eletricista",
      "encanador",
      "pintor",
    ]);

    prismaMock.user.findFirst.mockResolvedValue(null);

    transactionClientMock.category.findMany.mockResolvedValue([
      {
        id: "category-eletricista-id",
        slug: "eletricista",
      },
      {
        id: "category-encanador-id",
        slug: "encanador",
      },
      {
        id: "category-pintor-id",
        slug: "pintor",
      },
    ]);

    transactionClientMock.user.create.mockResolvedValue({
      id: userId,
    });

    transactionClientMock.professionalProfile.create.mockResolvedValue({
      id: professionalProfileId,
      userId,
    });

    prismaMock.$transaction.mockImplementation(
      async (
        callback: (
          transaction: TransactionClientMock,
        ) => Promise<string>,
      ) => callback(transactionClientMock),
    );

    const safeUser = createProfessionalResponse();

    usersServiceMock.findSafeById.mockResolvedValue(safeUser);

    await authService.register(input);

    expect(
      transactionClientMock.professionalCategory.createMany,
    ).toHaveBeenCalledWith({
      data: [
        {
          professionalProfileId:
            professionalProfileId,
          categoryId:
            "category-eletricista-id",
        },
        {
          professionalProfileId:
            professionalProfileId,
          categoryId:
            "category-encanador-id",
        },
        {
          professionalProfileId:
            professionalProfileId,
          categoryId:
            "category-pintor-id",
        },
      ],
    });
  });

  it.each([
    ["sem categorySlugs", undefined],
    ["com array vazio", []],
    ["com 11 categorias", Array.from({ length: 11 }, (_, index) => `categoria-${index}`)],
    ["com slug duplicado", ["eletricista", "eletricista"]],
  ])(
    "deve rejeitar cadastro profissional %s",
    async (_label, categorySlugs) => {
      const input = createRegistrationInput(
        Role.PROFESSIONAL,
        categorySlugs as string[] | undefined,
      );

      await expect(
        authService.register(input),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
      expect(prismaMock.user.findFirst).not.toHaveBeenCalled();
    },
  );

  it("deve rejeitar cadastro profissional com slug inexistente", async () => {
    const input = createRegistrationInput(Role.PROFESSIONAL, [
      "eletricista",
    ]);

    prismaMock.user.findFirst.mockResolvedValue(null);

    transactionClientMock.category.findMany.mockResolvedValue([]);

    prismaMock.$transaction.mockImplementation(
      async (
        callback: (
          transaction: TransactionClientMock,
        ) => Promise<string>,
      ) => callback(transactionClientMock),
    );

    await expect(
      authService.register(input),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(
      transactionClientMock.user.create,
    ).not.toHaveBeenCalled();
    expect(
      transactionClientMock.professionalProfile.create,
    ).not.toHaveBeenCalled();
    expect(
      transactionClientMock.professionalCategory.createMany,
    ).not.toHaveBeenCalled();
  });

  it("deve rejeitar cadastro profissional com categoria inativa", async () => {
    const input = createRegistrationInput(Role.PROFESSIONAL, [
      "eletricista",
    ]);

    prismaMock.user.findFirst.mockResolvedValue(null);

    transactionClientMock.category.findMany.mockResolvedValue([]);

    prismaMock.$transaction.mockImplementation(
      async (
        callback: (
          transaction: TransactionClientMock,
        ) => Promise<string>,
      ) => callback(transactionClientMock),
    );

    await expect(
      authService.register(input),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(
      transactionClientMock.user.create,
    ).not.toHaveBeenCalled();
    expect(
      transactionClientMock.professionalProfile.create,
    ).not.toHaveBeenCalled();
  });

  it("deve fazer rollback quando a persistência das categorias falhar", async () => {
    const input = createRegistrationInput(Role.PROFESSIONAL, [
      "eletricista",
    ]);

    prismaMock.user.findFirst.mockResolvedValue(null);

    transactionClientMock.category.findMany.mockResolvedValue([
      {
        id: "category-eletricista-id",
        slug: "eletricista",
      },
    ]);

    transactionClientMock.user.create.mockResolvedValue({
      id: userId,
    });

    transactionClientMock.professionalProfile.create.mockResolvedValue({
      id: professionalProfileId,
      userId,
    });

    transactionClientMock.professionalCategory.createMany.mockRejectedValue(
      new Error("Simulated category persistence failure"),
    );

    prismaMock.$transaction.mockImplementation(
      async (
        callback: (
          transaction: TransactionClientMock,
        ) => Promise<string>,
      ) => callback(transactionClientMock),
    );

    await expect(
      authService.register(input),
    ).rejects.toThrow("Simulated category persistence failure");

    expect(
      transactionClientMock.user.create,
    ).toHaveBeenCalledTimes(1);
    expect(
      transactionClientMock.professionalProfile.create,
    ).toHaveBeenCalledTimes(1);
    expect(
      transactionClientMock.professionalCategory.createMany,
    ).toHaveBeenCalledTimes(1);
  });

  it("deve rejeitar slug duplicado sem criar usuário parcialmente", async () => {
    const input = createRegistrationInput(Role.PROFESSIONAL, [
      "eletricista",
      "eletricista",
    ]);

    await expect(
      authService.register(input),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(prismaMock.user.findFirst).not.toHaveBeenCalled();
  });

  it("deve rejeitar cadastro público com papel ADMIN", async () => {
    const input = {
      ...createRegistrationInput(Role.CUSTOMER),
      initialRole: Role.ADMIN,
    } as unknown as RegisterUserDto;

    await expect(
      authService.register(input),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prismaMock.user.findFirst).not.toHaveBeenCalled();
    expect(hashPasswordMock).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["e-mail", "maria.teste@soravi.com.br", null, "+55 11 99999-9999"],
    ["telefone", "outra.pessoa@soravi.com.br", "+5521999999999", "(21) 99999-9999"],
  ])(
    "retorna o mesmo conflito público para %s duplicado",
    async (_contact, emailNormalized, phoneNormalized, phone) => {
      const input = createRegistrationInput(Role.CUSTOMER);
      input.phone = phone;

      prismaMock.user.findFirst.mockResolvedValue({
        emailNormalized,
        phoneNormalized,
      });

      const error = await authService.register(input).catch(
        (caught: unknown) => caught,
      );

      expectRegistrationContactConflict(error);
      expect(hashPasswordMock).not.toHaveBeenCalled();
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
      expect(usersServiceMock.findSafeById).not.toHaveBeenCalled();
    },
  );

  it.each(["email_normalized", "phone_normalized"])(
    "retorna o mesmo conflito público para corrida P2002 de %s",
    async (target) => {
      const input = createRegistrationInput(Role.CUSTOMER);

      prismaMock.user.findFirst.mockResolvedValue(null);
      transactionClientMock.user.create.mockRejectedValue(
        createUniqueConstraintError(target),
      );

      const error = await authService.register(input).catch(
        (caught: unknown) => caught,
      );

      expectRegistrationContactConflict(error);
      expect(transactionClientMock.user.create).toHaveBeenCalledTimes(1);
      expect(usersServiceMock.findSafeById).not.toHaveBeenCalled();
    },
  );

  it("deve normalizar o e-mail antes da consulta de cadastro", async () => {
    const input = createRegistrationInput(Role.CUSTOMER);

    input.email = "  MARIA.TESTE@SORAVI.COM.BR  ";

    prismaMock.user.findFirst.mockResolvedValue({
      emailNormalized: "maria.teste@soravi.com.br",
      phoneNormalized: null,
    });

    await expect(
      authService.register(input),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prismaMock.user.findFirst).toHaveBeenCalledWith({
      where: {
        OR: [
          {
            emailNormalized: "maria.teste@soravi.com.br",
          },
          {
            phoneNormalized: "+5511999999999",
          },
        ],
        deletedAt: null,
      },
      select: {
        emailNormalized: true,
        phoneNormalized: true,
      },
    });
  });

  it.each([
    UserStatus.PENDING,
    UserStatus.ACTIVE,
  ])(
    "deve permitir login para usuário com status %s",
    async (status) => {
      const input = createLoginInput();

      prismaMock.user.findFirst.mockResolvedValue({
        id: userId,
        passwordHash: "hashed-password",
        status,
        roles: [
          {
            role: Role.CUSTOMER,
          },
        ],
      });

      const safeUser = createCustomerResponse(status);

      usersServiceMock.findSafeById.mockResolvedValue(safeUser);

      const response = await authService.login(input);

      expect(prismaMock.user.findFirst).toHaveBeenCalledWith({
        where: {
          emailNormalized: "maria.teste@soravi.com.br",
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
      expect(transactionClientMock.user.update).toHaveBeenCalledWith({
        where: {
          id: userId,
        },
        data: {
          lastLoginAt: expect.any(Date),
        },
        select: { passwordHash: true, status: true, deletedAt: true },
      });
      expect(
        usersServiceMock.findSafeById,
      ).toHaveBeenCalledWith(userId);

      expect(response.data.user).toEqual(safeUser);

      expect(response.data.user).not.toHaveProperty("password");
      expect(response.data.user).not.toHaveProperty(
        "passwordHash",
      );
      expect(response.data.user).not.toHaveProperty("sessions");

      expect(response.data.accessToken).toBe(
        "access-token-test",
      );
      expect(response.data).not.toHaveProperty(
        "refreshToken",
      );
      expect(response.data.accessTokenExpiresIn).toBe(900);
    },
  );

  it("deve normalizar o e-mail antes da consulta de login", async () => {
    const input: LoginUserDto = {
      ...createLoginInput(),
      email: "  MARIA.TESTE@SORAVI.COM.BR  ",
    };

    prismaMock.user.findFirst.mockResolvedValue(null);

    await expect(
      authService.login(input),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(prismaMock.user.findFirst).toHaveBeenCalledWith({
      where: {
        emailNormalized: "maria.teste@soravi.com.br",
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
  });

  it("deve rejeitar login quando o e-mail não existe", async () => {
    prismaMock.user.findFirst.mockResolvedValue(null);

    await expect(
      authService.login(createLoginInput()),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(verifyPasswordMock).not.toHaveBeenCalled();
    expect(
      usersServiceMock.findSafeById,
    ).not.toHaveBeenCalled();
  });

  it("deve rejeitar login quando a senha está incorreta", async () => {
    prismaMock.user.findFirst.mockResolvedValue({
      id: userId,
      passwordHash: "hashed-password",
      status: UserStatus.ACTIVE,
      roles: [
        {
          role: Role.CUSTOMER,
        },
      ],
    });

    verifyPasswordMock.mockResolvedValue(false);

    await expect(
      authService.login(createLoginInput()),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(verifyPasswordMock).toHaveBeenCalledWith(
      "hashed-password",
      "SenhaSegura123",
    );

    expect(
      usersServiceMock.findSafeById,
    ).not.toHaveBeenCalled();
  });

  it.each([
    UserStatus.SUSPENDED,
    UserStatus.BLOCKED,
    UserStatus.DEACTIVATED,
  ])(
    "deve rejeitar login para usuário com status %s",
    async (status) => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: userId,
        passwordHash: "hashed-password",
        status,
        roles: [
          {
            role: Role.CUSTOMER,
          },
        ],
      });

      await expect(
        authService.login(createLoginInput()),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(verifyPasswordMock).toHaveBeenCalledWith(
        "hashed-password",
        "SenhaSegura123",
      );

      expect(
        usersServiceMock.findSafeById,
      ).not.toHaveBeenCalled();
    },
  );
  it("deve renovar os tokens e rotacionar a sessão", async () => {
    const expiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000,
    );

    prismaMock.authSession.findUnique.mockResolvedValue({
      id: sessionId,
      userId,
      createdAt: new Date("2026-08-01T12:00:00.000Z"),
      expiresAt,
      revokedAt: null,
      user: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        roles: [
          {
            role: Role.CUSTOMER,
          },
        ],
      },
    });

    const result = await authService.refreshWithSession({
      refreshToken: validRefreshToken,
    });

    expect(
      authTokensServiceMock.hashRefreshToken,
    ).toHaveBeenCalledWith(validRefreshToken);

    expect(
      prismaMock.authSession.findUnique,
    ).toHaveBeenCalledWith({
      where: {
        refreshTokenHash:
          "current-refresh-token-hash",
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

    expect(
      authTokensServiceMock.createTokens,
    ).toHaveBeenCalledWith({
      userId,
      sessionId,
      roles: [Role.CUSTOMER],
    });

    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);

    expect(
      transactionClientMock.authSession.updateMany,
    ).toHaveBeenCalledWith({
      where: {
        id: sessionId,
        refreshTokenHash:
          "current-refresh-token-hash",
        revokedAt: null,
        expiresAt: {
          gt: expect.any(Date),
        },
      },
      data: {
        refreshTokenHash:
          "refresh-token-hash-test",
        expiresAt: new Date(
          "2026-08-31T12:00:00.000Z",
        ),
        lastUsedAt: expect.any(Date),
      },
    });

    expect(
      transactionClientMock.authRefreshTokenHistory.create,
    ).toHaveBeenCalledWith({
      data: {
        sessionId,
        tokenHash: "current-refresh-token-hash",
        rotatedAt: expect.any(Date),
        expiresAt,
      },
    });

    // A rotação CAS precisa ocorrer antes da criação do histórico.
    expect(
      transactionClientMock.authSession.updateMany.mock
        .invocationCallOrder[0],
    ).toBeLessThan(
      transactionClientMock.authRefreshTokenHistory.create
        .mock.invocationCallOrder[0],
    );

    expect(result.refreshTokenExpiresAt).toEqual(
      transactionClientMock.authSession.updateMany.mock
        .calls[0][0].data.expiresAt,
    );
    expect(result.response.data).toEqual({
      accessToken: "access-token-test",
      accessTokenExpiresIn: 900,
    });
  });

  it("deve rejeitar refresh token inexistente e não encontrado no histórico", async () => {
    prismaMock.authSession.findUnique.mockResolvedValue(
      null,
    );

    await expect(
      authService.refresh({
        refreshToken: validRefreshToken,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(
      authTokensServiceMock.createTokens,
    ).not.toHaveBeenCalled();

    expect(
      prismaMock.authRefreshTokenHistory.findUnique,
    ).toHaveBeenCalledWith({
      where: {
        tokenHash: "current-refresh-token-hash",
      },
      select: expect.any(Object),
    });

    expect(
      transactionClientMock.authSession.updateMany,
    ).not.toHaveBeenCalled();
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it("deve rejeitar sessão revogada", async () => {
    prismaMock.authSession.findUnique.mockResolvedValue({
      id: sessionId,
      userId,
      createdAt: new Date("2026-08-01T12:00:00.000Z"),
      expiresAt: new Date(
        Date.now() + 24 * 60 * 60 * 1000,
      ),
      revokedAt: new Date(),
      user: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        roles: [
          {
            role: Role.CUSTOMER,
          },
        ],
      },
    });

    await expect(
      authService.refresh({
        refreshToken: validRefreshToken,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(
      authTokensServiceMock.createTokens,
    ).not.toHaveBeenCalled();
  });

  it("deve rejeitar sessão expirada", async () => {
    prismaMock.authSession.findUnique.mockResolvedValue({
      id: sessionId,
      userId,
      createdAt: new Date("2026-08-01T12:00:00.000Z"),
      expiresAt: new Date(
        Date.now() - 24 * 60 * 60 * 1000,
      ),
      revokedAt: null,
      user: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        roles: [
          {
            role: Role.CUSTOMER,
          },
        ],
      },
    });

    await expect(
      authService.refresh({
        refreshToken: validRefreshToken,
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    expect(
      authTokensServiceMock.createTokens,
    ).not.toHaveBeenCalled();
  });

  it("deve rejeitar reutilização do refresh token quando a rotação concorrente vence o CAS", async () => {
    prismaMock.authSession.findUnique.mockResolvedValue({
      id: sessionId,
      userId,
      createdAt: new Date("2026-08-01T12:00:00.000Z"),
      expiresAt: new Date(
        Date.now() + 24 * 60 * 60 * 1000,
      ),
      revokedAt: null,
      user: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        roles: [
          {
            role: Role.CUSTOMER,
          },
        ],
      },
    });

    transactionClientMock.authSession.updateMany.mockResolvedValueOnce({
      count: 0,
    });

    prismaMock.authRefreshTokenHistory.findUnique.mockResolvedValue({
      id: "history-id-test",
      sessionId,
      rotatedAt: new Date(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      replayedAt: null,
      session: {
        id: sessionId,
        createdAt: new Date("2026-08-01T12:00:00.000Z"),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        revokedAt: null,
      },
    });

    await expect(
      authService.refresh({
        refreshToken: validRefreshToken,
      }),
    ).rejects.toBeInstanceOf(InvalidRefreshTokenException);

    expect(
      transactionClientMock.authRefreshTokenHistory.create,
    ).not.toHaveBeenCalled();
    expect(
      transactionClientMock.authRefreshTokenHistory.updateMany,
    ).not.toHaveBeenCalled();
    expect(
      transactionClientMock.authSession.updateMany,
    ).toHaveBeenCalledTimes(1);
  });

  it("deve revogar a sessão no logout", async () => {
    await authService.logout({
      refreshToken: validRefreshToken,
    });

    expect(
      authTokensServiceMock.hashRefreshToken,
    ).toHaveBeenCalledWith(validRefreshToken);

    expect(
      prismaMock.authSession.updateMany,
    ).toHaveBeenCalledWith({
      where: {
        refreshTokenHash:
          "current-refresh-token-hash",
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
        lastUsedAt: expect.any(Date),
      },
    });
  });

  it("deve concluir logout mesmo quando a sessão não existe", async () => {
    prismaMock.authSession.updateMany.mockResolvedValue({
      count: 0,
    });

    await expect(
      authService.logout({
        refreshToken: validRefreshToken,
      }),
    ).resolves.toBeUndefined();
  });
  
  it("limits login expiration to 90 days and returns the persisted expiration", async () => {
    prismaMock.user.findFirst.mockResolvedValue({
      id: userId,
      passwordHash: "hashed-password",
      status: UserStatus.ACTIVE,
      roles: [{ role: Role.CUSTOMER }],
    });
    usersServiceMock.findSafeById.mockResolvedValue(createCustomerResponse());
    authTokensServiceMock.createTokens.mockResolvedValue({
      accessToken: "access-token-test",
      refreshToken: "refresh-token-test",
      refreshTokenHash: "refresh-token-hash-test",
      accessTokenExpiresIn: 900,
      refreshTokenExpiresAt: new Date("2027-01-01T12:00:00.000Z"),
    });

    const result = await authService.loginWithSession(createLoginInput());

    expect(transactionClientMock.authSession.create).toHaveBeenCalledWith({
      data: {
        id: expect.any(String),
        userId,
        refreshTokenHash: "refresh-token-hash-test",
        createdAt: new Date("2026-08-01T12:00:00.000Z"),
        expiresAt: new Date("2026-10-30T12:00:00.000Z"),
      },
    });
    expect(result.refreshTokenExpiresAt).toEqual(
      transactionClientMock.authSession.create.mock.calls[0][0].data.expiresAt,
    );
  });

  it("caps refresh near day 90 and returns the persisted expiration", async () => {
    prismaMock.authSession.findUnique.mockResolvedValue({
      id: sessionId,
      userId,
      createdAt: new Date("2026-05-04T12:00:00.000Z"),
      expiresAt: new Date("2026-08-15T12:00:00.000Z"),
      revokedAt: null,
      user: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        roles: [{ role: Role.CUSTOMER }],
      },
    });

    const result = await authService.refreshWithSession({
      refreshToken: validRefreshToken,
    });

    expect(transactionClientMock.authSession.updateMany).toHaveBeenCalledWith({
      where: {
        id: sessionId,
        refreshTokenHash: "current-refresh-token-hash",
        revokedAt: null,
        expiresAt: { gt: new Date("2026-08-01T12:00:00.000Z") },
      },
      data: {
        refreshTokenHash: "refresh-token-hash-test",
        expiresAt: new Date("2026-08-02T12:00:00.000Z"),
        lastUsedAt: new Date("2026-08-01T12:00:00.000Z"),
      },
    });
    expect(result.refreshTokenExpiresAt).toEqual(
      transactionClientMock.authSession.updateMany.mock.calls[0][0].data
        .expiresAt,
    );
  });

  it.each(["2026-05-03T12:00:00.000Z", "2026-05-03T11:59:59.999Z"])(
    "rejects refresh at or after absolute expiration (createdAt %s)",
    async (createdAt) => {
      prismaMock.authSession.findUnique.mockResolvedValue({
        id: sessionId,
        userId,
        createdAt: new Date(createdAt),
        expiresAt: new Date("2026-08-15T12:00:00.000Z"),
        revokedAt: null,
        user: {
          status: UserStatus.ACTIVE,
          deletedAt: null,
          roles: [{ role: Role.CUSTOMER }],
        },
      });

      await expect(authService.refreshWithSession({
        refreshToken: validRefreshToken,
      })).rejects.toBeInstanceOf(InvalidRefreshTokenException);
      expect(authTokensServiceMock.createTokens).not.toHaveBeenCalled();
      expect(prismaMock.authSession.updateMany).not.toHaveBeenCalled();
    },
  );

  describe("detecção de replay de refresh token via histórico", () => {
    const historySessionId = sessionId;
    const historyActiveSession = {
      id: historySessionId,
      createdAt: new Date("2026-08-01T12:00:00.000Z"),
      expiresAt: new Date("2026-08-31T12:00:00.000Z"),
      revokedAt: null as Date | null,
    };

    function mockHistoryFound(overrides: {
      rotatedAt: Date;
      expiresAt?: Date;
      replayedAt?: Date | null;
      session?: typeof historyActiveSession;
    }) {
      prismaMock.authRefreshTokenHistory.findUnique.mockResolvedValue({
        id: "history-id-test",
        sessionId: historySessionId,
        rotatedAt: overrides.rotatedAt,
        expiresAt: overrides.expiresAt ?? new Date("2026-08-31T12:00:00.000Z"),
        replayedAt: overrides.replayedAt ?? null,
        session: overrides.session ?? historyActiveSession,
      });
    }

    it("responde 401 sem revogar quando o histórico está dentro do grace period (imediatamente após rotação)", async () => {
      mockHistoryFound({ rotatedAt: new Date("2026-08-01T12:00:00.000Z") });

      await expect(
        authService.refresh({ refreshToken: validRefreshToken }),
      ).rejects.toBeInstanceOf(InvalidRefreshTokenException);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it("responde 401 sem revogar quando o histórico está a exatos 60 segundos da rotação", async () => {
      mockHistoryFound({ rotatedAt: new Date("2026-08-01T11:59:00.000Z") });

      await expect(
        authService.refresh({ refreshToken: validRefreshToken }),
      ).rejects.toBeInstanceOf(InvalidRefreshTokenException);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it("marca replayedAt e revoga somente a sessão quando o histórico está a 60 segundos + 1 ms da rotação", async () => {
      mockHistoryFound({
        rotatedAt: new Date("2026-08-01T11:58:59.999Z"),
      });

      await expect(
        authService.refresh({ refreshToken: validRefreshToken }),
      ).rejects.toBeInstanceOf(InvalidRefreshTokenException);

      expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
      expect(
        transactionClientMock.authRefreshTokenHistory.updateMany,
      ).toHaveBeenCalledWith({
        where: {
          id: "history-id-test",
          replayedAt: null,
        },
        data: {
          replayedAt: expect.any(Date),
        },
      });
      expect(
        transactionClientMock.authSession.updateMany,
      ).toHaveBeenCalledWith({
        where: {
          id: historySessionId,
          revokedAt: null,
          expiresAt: { gt: expect.any(Date) },
        },
        data: {
          revokedAt: expect.any(Date),
        },
      });

      // A revogação deve mirar apenas a sessão do histórico, nunca por userId.
      const revokeCall =
        transactionClientMock.authSession.updateMany.mock.calls[0][0];
      expect(revokeCall.where).not.toHaveProperty("userId");
    });

    it("responde 401 sem revogar quando o registro histórico já expirou", async () => {
      mockHistoryFound({
        rotatedAt: new Date("2026-08-01T11:58:00.000Z"),
        expiresAt: new Date("2026-08-01T11:59:00.000Z"),
      });

      await expect(
        authService.refresh({ refreshToken: validRefreshToken }),
      ).rejects.toBeInstanceOf(InvalidRefreshTokenException);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it("responde 401 sem revogar quando a sessão do histórico já está revogada", async () => {
      mockHistoryFound({
        rotatedAt: new Date("2026-08-01T11:58:00.000Z"),
        session: {
          ...historyActiveSession,
          revokedAt: new Date("2026-08-01T11:30:00.000Z"),
        },
      });

      await expect(
        authService.refresh({ refreshToken: validRefreshToken }),
      ).rejects.toBeInstanceOf(InvalidRefreshTokenException);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it("responde 401 sem revogar quando a sessão do histórico já expirou", async () => {
      mockHistoryFound({
        rotatedAt: new Date("2026-08-01T11:58:00.000Z"),
        session: {
          ...historyActiveSession,
          expiresAt: new Date("2026-08-01T11:59:00.000Z"),
        },
      });

      await expect(
        authService.refresh({ refreshToken: validRefreshToken }),
      ).rejects.toBeInstanceOf(InvalidRefreshTokenException);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it("responde 401 sem revogar quando o lifetime absoluto de 90 dias da sessão terminou", async () => {
      mockHistoryFound({
        rotatedAt: new Date("2026-08-01T11:58:00.000Z"),
        session: {
          id: historySessionId,
          createdAt: new Date("2026-05-01T11:00:00.000Z"),
          expiresAt: new Date("2026-08-31T12:00:00.000Z"),
          revokedAt: null,
        },
      });

      await expect(
        authService.refresh({ refreshToken: validRefreshToken }),
      ).rejects.toBeInstanceOf(InvalidRefreshTokenException);

      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });
  });

  describe("revalidação do usuário após o lock do login", () => {
    beforeEach(() => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: userId,
        passwordHash: "hashed-password",
        status: UserStatus.ACTIVE,
        roles: [{ role: Role.CUSTOMER }],
      });
      usersServiceMock.findSafeById.mockResolvedValue(createCustomerResponse());
    });

    it.each([
      ["hash alterado pelo reset", { passwordHash: "new-password-hash" }, InvalidCredentialsException],
      ["usuário excluído", { deletedAt: new Date("2026-08-01T11:00:00.000Z") }, InvalidCredentialsException],
      ["status bloqueado", { status: UserStatus.BLOCKED }, ForbiddenException],
    ] as const)("rejeita %s antes de consultar ou modificar sessões", async (_case, changed, error) => {
      transactionClientMock.user.update.mockResolvedValue({
        passwordHash: "hashed-password",
        status: UserStatus.ACTIVE,
        deletedAt: null,
        ...changed,
      });

      await expect(authService.loginWithSession(createLoginInput()))
        .rejects.toBeInstanceOf(error);

      expect(verifyPasswordMock).toHaveBeenCalledWith("hashed-password", "SenhaSegura123");
      expect(verifyPasswordMock.mock.invocationCallOrder[0]).toBeLessThan(
        prismaMock.$transaction.mock.invocationCallOrder[0],
      );
      expect(transactionClientMock.user.update).toHaveBeenCalledTimes(1);
      // A rejeição sai do callback: o Prisma aborta a transação, incluindo lastLoginAt.
      await expect(prismaMock.$transaction.mock.results[0].value)
        .rejects.toBeInstanceOf(error);
      expect(transactionClientMock.authSession.findMany).not.toHaveBeenCalled();
      expect(transactionClientMock.authSession.updateMany).not.toHaveBeenCalled();
      expect(transactionClientMock.authSession.create).not.toHaveBeenCalled();
      expect(usersServiceMock.findSafeById).not.toHaveBeenCalled();
    });

    it("permite login quando o hash permanece igual e valida antes de consultar sessões", async () => {
      const readSnapshot = jest.fn();
      transactionClientMock.user.update.mockResolvedValue({
        get passwordHash() {
          readSnapshot("passwordHash");
          return "hashed-password";
        },
        get deletedAt() {
          readSnapshot("deletedAt");
          return null;
        },
        get status() {
          readSnapshot("status");
          return UserStatus.ACTIVE;
        },
      });

      const result = await authService.loginWithSession(createLoginInput());

      expect(result.response.data.accessToken).toBe("access-token-test");
      expect(transactionClientMock.authSession.findMany).toHaveBeenCalledTimes(1);
      expect(transactionClientMock.authSession.create).toHaveBeenCalledTimes(1);
      expect(readSnapshot.mock.calls).toEqual([
        ["passwordHash"], ["deletedAt"], ["status"],
      ]);
      expect(transactionClientMock.user.update.mock.invocationCallOrder[0]).toBeLessThan(
        readSnapshot.mock.invocationCallOrder[0],
      );
      for (const order of readSnapshot.mock.invocationCallOrder) {
        expect(order).toBeLessThan(transactionClientMock.authSession.findMany.mock.invocationCallOrder[0]);
        expect(order).toBeLessThan(transactionClientMock.authSession.create.mock.invocationCallOrder[0]);
      }
    });
  });

  describe("limite de sessões simultâneas no login", () => {
    const now = new Date("2026-08-01T12:00:00.000Z");

    beforeEach(() => {
      prismaMock.user.findFirst.mockResolvedValue({
        id: userId,
        passwordHash: "hashed-password",
        status: UserStatus.ACTIVE,
        roles: [{ role: Role.CUSTOMER }],
      });
      usersServiceMock.findSafeById.mockResolvedValue(createCustomerResponse());
    });

    function sessions(count: number) {
      return Array.from({ length: count }, (_, index) => ({
        id: `session-${index}`,
        createdAt: new Date(Date.UTC(2026, 6, index + 1)),
      }));
    }

    it.each([0, 4, 5, 7])(
      "permite novo login com %i sessões ativas e mantém no máximo cinco",
      async (count) => {
        const existing = sessions(count);
        transactionClientMock.authSession.findMany.mockResolvedValue(existing);

        const result = await authService.loginWithSession(createLoginInput());

        const revokeCount = Math.max(0, count - 4);
        if (revokeCount === 0) {
          expect(transactionClientMock.authSession.updateMany).not.toHaveBeenCalled();
        } else {
          expect(transactionClientMock.authSession.updateMany).toHaveBeenCalledTimes(1);
          expect(transactionClientMock.authSession.updateMany).toHaveBeenCalledWith({
            where: {
              id: { in: existing.slice(0, revokeCount).map((session) => session.id) },
              userId,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
          expect(transactionClientMock.authSession.updateMany.mock.invocationCallOrder[0])
            .toBeLessThan(transactionClientMock.authSession.create.mock.invocationCallOrder[0]);
        }
        expect(count - revokeCount + 1).toBeLessThanOrEqual(5);
        expect(transactionClientMock.authSession.create).toHaveBeenCalledTimes(1);
        expect(transactionClientMock.authSession.create).toHaveBeenCalledWith({
          data: {
            id: expect.any(String),
            userId,
            refreshTokenHash: "refresh-token-hash-test",
            createdAt: now,
            expiresAt: new Date("2026-08-31T12:00:00.000Z"),
          },
        });
        expect(result.refreshTokenExpiresAt).toEqual(
          transactionClientMock.authSession.create.mock.calls[0][0].data.expiresAt,
        );
      },
    );

    it.each(["2026-05-03T12:00:00.000Z", "2026-05-03T11:59:59.999Z"])(
      "não conta sessão com lifetime encerrado desde %s e expiresAt futuro",
      async (createdAt) => {
        transactionClientMock.authSession.findMany.mockResolvedValue([
          { id: "absolute-expired", createdAt: new Date(createdAt), expiresAt: new Date("2026-08-15T12:00:00.000Z") },
          ...sessions(4),
        ]);

        await authService.loginWithSession(createLoginInput());

        expect(transactionClientMock.authSession.updateMany).not.toHaveBeenCalled();
        expect(transactionClientMock.authSession.create).toHaveBeenCalledTimes(1);
      },
    );

    it("consulta sessões elegíveis em ordem determinística após atualizar o usuário", async () => {
      await authService.loginWithSession(createLoginInput());

      expect(prismaMock.$transaction).toHaveBeenCalledWith(expect.any(Function));
      expect(transactionClientMock.user.update).toHaveBeenCalledWith({
        where: { id: userId },
        data: { lastLoginAt: now },
        select: { passwordHash: true, status: true, deletedAt: true },
      });
      expect(transactionClientMock.authSession.findMany).toHaveBeenCalledWith({
        where: { userId, revokedAt: null, expiresAt: { gt: now } },
        select: { id: true, createdAt: true },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      const userUpdateOrder = transactionClientMock.user.update.mock.invocationCallOrder[0];
      expect(userUpdateOrder).toBeLessThan(
        transactionClientMock.authSession.findMany.mock.invocationCallOrder[0],
      );
      expect(userUpdateOrder).toBeLessThan(
        transactionClientMock.authSession.create.mock.invocationCallOrder[0],
      );
      expect(verifyPasswordMock.mock.invocationCallOrder[0]).toBeLessThan(
        prismaMock.$transaction.mock.invocationCallOrder[0],
      );
      expect(authTokensServiceMock.createTokens.mock.invocationCallOrder[0]).toBeLessThan(
        prismaMock.$transaction.mock.invocationCallOrder[0],
      );
      expect(prismaMock.user.update).not.toHaveBeenCalled();
      expect(prismaMock.authSession.create).not.toHaveBeenCalled();
    });

    it.each([Role.CUSTOMER, Role.PROFESSIONAL, Role.ADMIN])(
      "aplica o mesmo limite ao papel %s",
      async (role) => {
        prismaMock.user.findFirst.mockResolvedValue({
          id: userId,
          passwordHash: "hashed-password",
          status: UserStatus.ACTIVE,
          roles: [{ role }],
        });
        transactionClientMock.authSession.findMany.mockResolvedValue(sessions(5));

        await authService.loginWithSession(createLoginInput());

        expect(transactionClientMock.authSession.updateMany).toHaveBeenCalledWith({
          where: { id: { in: ["session-0"] }, userId, revokedAt: null },
          data: { revokedAt: now },
        });
        expect(transactionClientMock.authSession.create).toHaveBeenCalledTimes(1);
      },
    );
  });

  function expectRegistrationContactConflict(error: unknown): void {
    expect(error).toBeInstanceOf(ConflictException);

    if (!(error instanceof ConflictException)) {
      throw error;
    }

    expect(error.getStatus()).toBe(409);
    expect(error.getResponse()).toEqual({
      code: "REGISTRATION_CONTACT_CONFLICT",
      message:
        "Não foi possível usar os dados de contato informados. Se você já possui uma conta, entre para continuar ou utilize outros dados.",
    });
  }

  function createUniqueConstraintError(
    target: string,
  ): Prisma.PrismaClientKnownRequestError {
    return Object.assign(
      Object.create(Prisma.PrismaClientKnownRequestError.prototype),
      {
        code: "P2002",
        meta: { target: [target] },
      },
    ) as Prisma.PrismaClientKnownRequestError;
  }

  function createRegistrationInput(
    initialRole: RegisterUserDto["initialRole"],
    categorySlugs?: string[],
  ): RegisterUserDto {
    return {
      name: "Maria da Silva",
      email: "maria.teste@soravi.com.br",
      phone: "+55 11 99999-9999",
      password: "SenhaSegura123",
      initialRole,
      acceptedTermsVersion: "1.0",
      acceptedPrivacyPolicyVersion: "1.0",
      acceptedTerms: true,
      acceptedPrivacyPolicy: true,
      confirmedAgeAtLeast18: true,
      categorySlugs,
      ...(initialRole === Role.PROFESSIONAL
        ? {
          professionalTitle: "Eletricista residencial",
          serviceArea: "São Paulo e região",
          description: "Profissional com experiência em instalações elétricas residenciais.",
        }
        : {}),
    };
  }

  function createLoginInput(): LoginUserDto {
    return {
      email: "maria.teste@soravi.com.br",
      password: "SenhaSegura123",
    };
  }

  function createCustomerResponse(
    status: UserStatus = UserStatus.PENDING,
  ): UserResponseDto {
    return new UserResponseDto({
      id: userId,
      name: "Maria da Silva",
      email: "maria.teste@soravi.com.br",
      phone: "+55 11 99999-9999",
      status,
      roles: [Role.CUSTOMER],
      emailVerified: false,
      phoneVerified: false,
      customerProfile: {
        id: customerProfileId,
      },
      professionalProfile: null,
      createdAt: new Date("2026-07-31T17:57:46.624Z"),
    });
  }

  function createProfessionalResponse(): UserResponseDto {
    return new UserResponseDto({
      id: userId,
      name: "Maria da Silva",
      email: "maria.teste@soravi.com.br",
      phone: "+55 11 99999-9999",
      status: UserStatus.PENDING,
      roles: [Role.PROFESSIONAL],
      emailVerified: false,
      phoneVerified: false,
      customerProfile: null,
      professionalProfile: {
        id: professionalProfileId,
        displayName: "Maria da Silva",
        verificationStatus:
          ProfessionalVerificationStatus.NOT_STARTED,
        reviewNotes: null,
        isAvailable: true,
      },
      createdAt: new Date("2026-07-31T17:57:46.624Z"),
    });
  }
});
