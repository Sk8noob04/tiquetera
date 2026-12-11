import "server-only";
import QRCode from "qrcode";
import { enviarBotones, enviarImagenPng, enviarLista, enviarTexto } from "@/lib/whatsapp/api";
import type { Salida } from "./tipos";

export const salidaWhatsApp: Salida = {
  texto: enviarTexto,
  botones: enviarBotones,
  lista: enviarLista,
  async qr(to, token, caption) {
    const png = await QRCode.toBuffer(token, { type: "png", width: 600, margin: 2, errorCorrectionLevel: "M" });
    return enviarImagenPng(to, png, caption);
  },
};
