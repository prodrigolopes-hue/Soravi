import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type sharpFactory from "sharp";
import { PrismaService } from "../../database/prisma.service";
import { Prisma } from "../../generated/prisma/client";
import { STORAGE_SERVICE, type StorageService } from "../../storage/storage.service";
import { detectProfessionalProfilePhotoMimeType } from "../users/professional-profile-photo-image";

export const CATEGORY_CARD_IMAGE_LIMIT = 5 * 1024 * 1024;
const sharp: typeof sharpFactory = require("sharp");

@Injectable()
export class CategoryCardImageService {
  private readonly logger = new Logger(CategoryCardImageService.name);
  constructor(private readonly prisma: PrismaService, @Inject(STORAGE_SERVICE) private readonly storage: StorageService) {}

  async replace(id: string, file: { buffer: Buffer; mimetype: string } | undefined) {
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0 || file.buffer.length > CATEGORY_CARD_IMAGE_LIMIT) throw new BadRequestException("Envie uma imagem de até 5 MB.");
    const detected = detectProfessionalProfilePhotoMimeType(file.buffer);
    if (!detected || file.mimetype !== detected) throw new BadRequestException("Envie uma imagem JPEG, PNG ou WebP válida.");
    if (!await this.prisma.category.findUnique({ where: { id }, select: { id: true } })) throw new NotFoundException("Categoria não encontrada.");
    let image: Buffer;
    try {
      const input = sharp(file.buffer, { animated: false, failOn: "error", limitInputPixels: 40_000_000 });
      const metadata = await input.metadata();
      if (!metadata.width || !metadata.height || metadata.width > 8000 || metadata.height > 8000 || (metadata.pages ?? 1) > 1) throw new Error("invalid");
      image = await input.rotate().resize(960, 540, { fit: "cover", position: "centre" }).webp({ quality: 82 }).toBuffer();
    } catch { throw new BadRequestException("Não foi possível processar a imagem. Escolha outro arquivo."); }
    const objectKey = `category-cards/${id}/${randomUUID()}.webp`;
    await this.storage.upload({ objectKey, body: image, contentType: "image/webp", sizeBytes: image.length });
    let previous: string | null;
    try {
      previous = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${`category-card:${id}`}))`);
        const category = await tx.category.findUnique({ where: { id }, select: { cardImageKey: true } });
        if (!category) throw new NotFoundException("Categoria não encontrada.");
        await tx.category.update({ where: { id }, data: { cardImageKey: objectKey } });
        return category.cardImageKey;
      });
    } catch (error) {
      // A failed commit may have succeeded remotely. Do not delete the new object
      // here: it could already be referenced. Operational cleanup is required.
      this.logger.error(`Não foi possível confirmar a associação da imagem de categoria ${id}.`);
      throw error;
    }
    if (previous && previous !== objectKey) {
      try { await this.storage.delete(previous); } catch { this.logger.warn(`Falha ao remover imagem anterior da categoria ${id}; requer limpeza.`); }
    }
    return { saved: true };
  }

  async readUrl(id: string): Promise<string> {
    const category = await this.prisma.category.findUnique({ where: { id }, select: { cardImageKey: true } });
    if (!category?.cardImageKey) throw new NotFoundException("Imagem não encontrada.");
    return this.storage.createTemporaryReadUrl(category.cardImageKey, 300);
  }
}
