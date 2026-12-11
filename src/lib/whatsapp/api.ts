import "server-only";
import { env } from "@/lib/env";

/** Cliente mínimo de la WhatsApp Cloud API. */

export type Boton = { id: string; titulo: string };
export type FilaLista = { id: string; titulo: string; descripcion?: string };

const recortar = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1)}…`);

function base() {
  return `https://graph.facebook.com/${env.whatsappApiVersion()}`;
}

async function llamar(path: string, init: RequestInit): Promise<unknown> {
  const res = await fetch(`${base()}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.whatsappAccessToken()}`, ...(init.headers ?? {}) },
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}: ${texto}`);
  return texto ? JSON.parse(texto) : {};
}

async function enviar(to: string, mensaje: Record<string, unknown>) {
  return llamar(`/${env.whatsappPhoneNumberId()}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, ...mensaje }),
  });
}

export function enviarTexto(to: string, texto: string) {
  return enviar(to, { type: "text", text: { body: recortar(texto, 4096), preview_url: false } });
}

/** Hasta 3 botones de respuesta rápida (título máx. 20 caracteres). */
export function enviarBotones(to: string, texto: string, botones: Boton[]) {
  return enviar(to, {
    type: "interactive",
    interactive: {
      type: "button",
      body: { text: recortar(texto, 1024) },
      action: {
        buttons: botones.slice(0, 3).map((b) => ({ type: "reply", reply: { id: b.id, title: recortar(b.titulo, 20) } })),
      },
    },
  });
}

/** Lista desplegable: hasta 10 filas en total (título máx. 24). */
export function enviarLista(to: string, texto: string, boton: string, seccion: string, filas: FilaLista[]) {
  return enviar(to, {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: recortar(texto, 4096) },
      action: {
        button: recortar(boton, 20),
        sections: [
          {
            title: recortar(seccion, 24),
            rows: filas.slice(0, 10).map((f) => ({
              id: f.id,
              title: recortar(f.titulo, 24),
              ...(f.descripcion ? { description: recortar(f.descripcion, 72) } : {}),
            })),
          },
        ],
      },
    },
  });
}

/** Sube una imagen PNG y la manda con un texto. */
export async function enviarImagenPng(to: string, png: Buffer, caption: string) {
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", "image/png");
  form.append("file", new Blob([new Uint8Array(png)], { type: "image/png" }), "entrada.png");
  const subida = (await llamar(`/${env.whatsappPhoneNumberId()}/media`, { method: "POST", body: form })) as { id: string };
  return enviar(to, { type: "image", image: { id: subida.id, caption: recortar(caption, 1024) } });
}

/** Descarga una imagen que mandó el cliente (por ejemplo, un recibo). */
export async function descargarMedia(mediaId: string): Promise<{ datos: Buffer; mime: string }> {
  const info = (await llamar(`/${mediaId}`, { method: "GET" })) as { url: string; mime_type: string };
  const res = await fetch(info.url, { headers: { Authorization: `Bearer ${env.whatsappAccessToken()}` } });
  if (!res.ok) throw new Error(`No se pudo descargar el archivo ${mediaId}: ${res.status}`);
  return { datos: Buffer.from(await res.arrayBuffer()), mime: info.mime_type };
}
