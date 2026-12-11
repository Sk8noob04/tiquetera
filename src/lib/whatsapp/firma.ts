import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verifica la cabecera X-Hub-Signature-256 que Meta manda en cada webhook:
 * "sha256=" + HMAC-SHA256(app secret, cuerpo crudo).
 */
export function firmaValida(cuerpoCrudo: string, cabecera: string | null, appSecret: string): boolean {
  if (!cabecera?.startsWith("sha256=")) return false;
  const esperada = createHmac("sha256", appSecret).update(cuerpoCrudo, "utf8").digest("hex");
  const recibida = cabecera.slice("sha256=".length);
  if (recibida.length !== esperada.length) return false;
  return timingSafeEqual(Buffer.from(recibida, "hex"), Buffer.from(esperada, "hex"));
}
