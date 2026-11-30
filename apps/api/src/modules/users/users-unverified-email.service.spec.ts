import { ConflictException } from "@nestjs/common";
import { verify } from "argon2";
import { Prisma } from "../../generated/prisma/client";
import { EmailAlreadyInUseException } from "../auth/errors/email-already-in-use.exception";
import { InvalidCurrentPasswordException } from "./errors/invalid-current-password.exception";
import { UsersUnverifiedEmailService } from "./users-unverified-email.service";

jest.mock("argon2", () => ({ verify: jest.fn() }));

describe("UsersUnverifiedEmailService", () => {
  const tx = { $queryRaw: jest.fn(), user: { update: jest.fn() }, emailVerificationToken: { updateMany: jest.fn() }, passwordResetToken: { updateMany: jest.fn() }, authSession: { updateMany: jest.fn() } };
  const prisma = { $transaction: jest.fn() };
  const service = new UsersUnverifiedEmailService(prisma as never);
  const input = { email: " Novo@Example.com ", currentPassword: "senha" };
  beforeEach(() => { jest.resetAllMocks(); jest.mocked(verify).mockResolvedValue(true); prisma.$transaction.mockImplementation(async (callback) => callback(tx)); tx.$queryRaw.mockResolvedValue([{ id: "user", passwordHash: "hash", emailNormalized: "antigo@example.com", emailVerifiedAt: null }]); });

  it("altera apenas e-mail pendente e invalida links e outras sessões", async () => {
    await service.update("user", "session", input);
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: "user" }, data: { email: "Novo@Example.com", emailNormalized: "novo@example.com" } });
    expect(tx.emailVerificationToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "user", usedAt: null } }));
    expect(tx.passwordResetToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "user", usedAt: null } }));
    expect(tx.authSession.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: "user", id: { not: "session" }, revokedAt: null } }));
  });
  it("não altera e-mail já confirmado", async () => {
    tx.$queryRaw.mockResolvedValue([{ id: "user", passwordHash: "hash", emailNormalized: "antigo@example.com", emailVerifiedAt: new Date() }]);
    await expect(service.update("user", "session", input)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });
  it("rejeita senha incorreta", async () => {
    jest.mocked(verify).mockResolvedValue(false);
    await expect(service.update("user", "session", input)).rejects.toBeInstanceOf(InvalidCurrentPasswordException);
    expect(tx.user.update).not.toHaveBeenCalled();
  });
  it("trata concorrência com e-mail já cadastrado", async () => {
    tx.user.update.mockRejectedValue(new Prisma.PrismaClientKnownRequestError("duplicate", { code: "P2002", clientVersion: "test" }));
    await expect(service.update("user", "session", input)).rejects.toBeInstanceOf(EmailAlreadyInUseException);
  });
});
