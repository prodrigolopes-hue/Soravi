import assert from "node:assert/strict";
import test from "node:test";
import { combineIdentityDocument } from "./combine-identity-document";

test("une frente e verso localmente em um único arquivo JPEG", async () => {
  const oldImage = globalThis.Image;
  const oldDocument = globalThis.document;
  const oldCreate = URL.createObjectURL;
  const oldRevoke = URL.revokeObjectURL;
  const drawn: Array<{ src: string; y: number }> = [];
  const revoked: string[] = [];
  let nextUrl = 0;
  class FakeImage {
    naturalWidth = 800;
    naturalHeight = 500;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    private current = "";
    set src(value: string) { this.current = value; queueMicrotask(() => this.onload?.()); }
    get src() { return this.current; }
  }
  try {
    Object.defineProperty(globalThis, "Image", { configurable: true, value: FakeImage });
    Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillStyle: "", fillRect() {}, drawImage: (image: FakeImage, _x: number, y: number) => drawn.push({ src: image.src, y }) }), toBlob: (callback: (blob: Blob) => void) => callback(new Blob(["imagem"], { type: "image/jpeg" })) }) } });
    URL.createObjectURL = () => `blob:test-${++nextUrl}`;
    URL.revokeObjectURL = (url) => { revoked.push(url); };
    const result = await combineIdentityDocument(new File(["frente"], "frente.jpg", { type: "image/jpeg" }), new File(["verso"], "verso.jpg", { type: "image/jpeg" }));
    assert.equal(result.type, "image/jpeg");
    assert.deepEqual(drawn, [{ src: "blob:test-1", y: 0 }, { src: "blob:test-2", y: 1000 }]);
    assert.deepEqual(revoked, ["blob:test-1", "blob:test-2"]);
  } finally {
    Object.defineProperty(globalThis, "Image", { configurable: true, value: oldImage });
    Object.defineProperty(globalThis, "document", { configurable: true, value: oldDocument });
    URL.createObjectURL = oldCreate;
    URL.revokeObjectURL = oldRevoke;
  }
});
