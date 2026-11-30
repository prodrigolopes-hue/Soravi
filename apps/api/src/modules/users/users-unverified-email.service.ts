import { ConflictException, Injectable } from "@nestjs/common";
import { verify } from "argon2";
import { PrismaService } from "../../database/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import { EmailAlreadyInUseException } from "../auth/errors/email-already-in-use.exception";
import { UpdateUnverifiedEmailDto } from "./dto/update-unverified-email.dto";
import { InvalidCurrentPasswordException } from "./errors/invalid-current-password.exception";
import { UserNotFoundException } from "./errors/user-not-found.exception";

@Injectable()
export class UsersUnverifiedEmailService {
  constructor(private readonly prisma: PrismaService) {}

  async update(userId: string, sessionId: string, input: UpdateUnverifiedEmailDto): Promise<void> {
    const email = input.email.trim();
    const emailNormalized = email.toLowerCase();
    try {
      await this.prisma.$transaction(async (tx) => {
        const [user] = await tx.$queryRaw<Array<{ id: string; passwordHash: string; emailNormalized: string; emailVerifiedAt: Date | null }>>(Prisma.sql`SELECT "id", "password_hash" AS "passwordHash", "email_normalized" AS "emailNormalized", "email_verified_at" AS "emailVerifiedAt" FROM "users" WHERE "id" = ${userId}::uuid AND "deleted_at" IS NULL FOR UPDATE`);
        if (!user) throw new UserNotFoundException();
        if (!await verify(user.passwordHash, input.currentPassword)) throw new InvalidCurrentPasswordException();
        if (user.emailVerifiedAt) throw new ConflictException("O e-mail já foi confirmado e não pode ser alterado por esta opção.");
        if (user.emailNormalized === emailNormalized) return;
        const now = new Date();
        await tx.user.update({ where: { id: userId }, data: { email, emailNormalized } });
        await tx.emailVerificationToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
        await tx.passwordResetToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
        await tx.authSession.updateMany({ where: { userId, id: { not: sessionId }, revokedAt: null }, data: { revokedAt: now } });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new EmailAlreadyInUseException();
      throw error;
    }
  }
}
