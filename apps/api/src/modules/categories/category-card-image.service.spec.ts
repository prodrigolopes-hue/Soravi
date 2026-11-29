import { BadRequestException, NotFoundException } from "@nestjs/common";
import type sharpFactory from "sharp";
import { CategoryCardImageService } from "./category-card-image.service";
const sharp: typeof sharpFactory = require("sharp");

describe("CategoryCardImageService", () => {
  const tx = { $executeRaw: jest.fn(), category: { findUnique: jest.fn(), update: jest.fn() } };
  const prisma = { category: { findUnique: jest.fn() }, $transaction: jest.fn() };
  const storage = { upload: jest.fn(), delete: jest.fn(), createTemporaryReadUrl: jest.fn() };
  const service = new CategoryCardImageService(prisma as never, storage as never);
  beforeEach(() => { jest.resetAllMocks(); });

  it("recusa arquivos que não são imagens válidas", async () => {
    await expect(service.replace("id", { buffer: Buffer.from("texto"), mimetype: "image/png" })).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("processa a imagem, atualiza a categoria e remove a imagem anterior", async () => {
    const buffer = await sharp({ create: { width: 20, height: 20, channels: 3, background: "red" } }).png().toBuffer();
    prisma.category.findUnique.mockResolvedValue({ id: "id" });
    prisma.$transaction.mockImplementation(async (fn) => fn(tx));
    tx.category.findUnique.mockResolvedValue({ cardImageKey: "old.webp" });
    await service.replace("id", { buffer, mimetype: "image/png" });
    expect(storage.upload).toHaveBeenCalledWith(expect.objectContaining({ contentType: "image/webp" }));
    expect(tx.category.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "id" }, data: { cardImageKey: expect.stringMatching(/^category-cards\/id\//) } }));
    expect(storage.delete).toHaveBeenCalledWith("old.webp");
  });

  it("não fornece endereço quando não há imagem", async () => {
    prisma.category.findUnique.mockResolvedValue(null);
    await expect(service.readUrl("id")).rejects.toBeInstanceOf(NotFoundException);
    expect(storage.createTemporaryReadUrl).not.toHaveBeenCalled();
  });
});
