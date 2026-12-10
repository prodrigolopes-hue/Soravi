// Combine the two images locally; only the resulting file is uploaded.
export async function combineIdentityDocument(front: File, back: File): Promise<File> {
  const load = (file: File) => new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Imagem inválida")); };
    image.src = url;
  });
  const [frontImage, backImage] = await Promise.all([load(front), load(back)]);
  const width = 1600;
  const frontHeight = Math.round(width * frontImage.naturalHeight / frontImage.naturalWidth);
  const backHeight = Math.round(width * backImage.naturalHeight / backImage.naturalWidth);
  if (!frontHeight || !backHeight || frontHeight + backHeight > 8000) throw new Error("Formato de imagem não suportado");
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = frontHeight + backHeight;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Não foi possível preparar as imagens");
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(frontImage, 0, 0, width, frontHeight);
  context.drawImage(backImage, 0, frontHeight, width, backHeight);
  for (const quality of [0.9, 0.8, 0.65]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (blob && blob.size <= 5 * 1024 * 1024) return new File([blob], "documento.jpg", { type: "image/jpeg" });
  }
  throw new Error("Não foi possível preparar o documento");
}
