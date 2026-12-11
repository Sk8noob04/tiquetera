import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { firmarQr, verificarQr } from "./qr-token";

function par() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  return {
    priv: Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" })).toString("base64"),
    pub: Buffer.from(publicKey.export({ type: "spki", format: "pem" })).toString("base64"),
  };
}

describe("token de QR", () => {
  const llaves = par();
  const payload = { e: "entrada-1", v: "evento-1", c: "d" as const };

  it("firma y verifica", () => {
    const token = firmarQr(payload, llaves.priv);
    expect(verificarQr(token, llaves.pub)).toEqual(payload);
  });

  it("rechaza un token alterado", () => {
    const token = firmarQr(payload, llaves.priv);
    const [datos, firma] = token.split(".");
    const otro = Buffer.from(JSON.stringify({ ...payload, e: "entrada-2" })).toString("base64url");
    expect(verificarQr(`${otro}.${firma}`, llaves.pub)).toBeNull();
    expect(verificarQr(`${datos}.${firma.slice(0, -2)}AA`, llaves.pub)).toBeNull();
  });

  it("rechaza un token firmado con otra llave", () => {
    const token = firmarQr(payload, par().priv);
    expect(verificarQr(token, llaves.pub)).toBeNull();
  });

  it("rechaza basura", () => {
    expect(verificarQr("hola", llaves.pub)).toBeNull();
    expect(verificarQr("a.b", llaves.pub)).toBeNull();
  });
});
