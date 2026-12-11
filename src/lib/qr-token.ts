import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

/**
 * Token de los QR: base64url(payload JSON) + "." + base64url(firma Ed25519).
 * El servidor firma con la llave privada; la app de puerta verifica con la
 * llave pública, así puede validar sin internet y sin poder falsificar.
 */
export type PayloadQr = {
  /** id de la entrada */
  e: string;
  /** id del evento */
  v: string;
  /** clase: "p" = pagada, "d" = QR de puerta */
  c: "p" | "d";
};

const b64url = (buf: Buffer) => buf.toString("base64url");

function llavePrivada(pemBase64: string) {
  return createPrivateKey(Buffer.from(pemBase64, "base64").toString("utf8"));
}

function llavePublica(pemBase64: string) {
  return createPublicKey(Buffer.from(pemBase64, "base64").toString("utf8"));
}

export function firmarQr(payload: PayloadQr, privadaPemBase64: string): string {
  const datos = Buffer.from(JSON.stringify(payload), "utf8");
  const firma = sign(null, datos, llavePrivada(privadaPemBase64));
  return `${b64url(datos)}.${b64url(firma)}`;
}

export function verificarQr(token: string, publicaPemBase64: string): PayloadQr | null {
  const partes = token.split(".");
  if (partes.length !== 2) return null;
  const [datosB64, firmaB64] = partes;
  try {
    const datos = Buffer.from(datosB64, "base64url");
    const ok = verify(null, datos, llavePublica(publicaPemBase64), Buffer.from(firmaB64, "base64url"));
    if (!ok) return null;
    const p = JSON.parse(datos.toString("utf8")) as PayloadQr;
    if (typeof p.e !== "string" || typeof p.v !== "string" || (p.c !== "p" && p.c !== "d")) return null;
    return p;
  } catch {
    return null;
  }
}
