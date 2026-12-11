/** Normaliza el webhook de Meta a mensajes simples para el bot. */

export type MensajeEntrante = {
  wamid: string;
  telefono: string;
  nombrePerfil?: string;
  timestamp: number;
} & (
  | { tipo: "texto"; texto: string }
  | { tipo: "opcion"; id: string; titulo: string }
  | { tipo: "imagen"; mediaId: string; mime?: string; sha256?: string }
  | { tipo: "otro"; tipoOriginal: string }
);

type WebhookMeta = {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
        messages?: Array<Record<string, unknown> & { id: string; from: string; timestamp: string; type: string }>;
      };
    }>;
  }>;
};

export function extraerMensajes(cuerpo: unknown): MensajeEntrante[] {
  const w = cuerpo as WebhookMeta;
  if (w?.object !== "whatsapp_business_account") return [];
  const salida: MensajeEntrante[] = [];
  for (const entry of w.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field !== "messages") continue;
      const nombres = new Map((change.value?.contacts ?? []).map((c) => [c.wa_id, c.profile?.name]));
      for (const m of change.value?.messages ?? []) {
        const comun = {
          wamid: m.id,
          telefono: m.from,
          nombrePerfil: nombres.get(m.from) ?? undefined,
          timestamp: Number(m.timestamp) * 1000,
        };
        if (m.type === "text") {
          const text = m.text as { body?: string } | undefined;
          salida.push({ ...comun, tipo: "texto", texto: text?.body ?? "" });
        } else if (m.type === "interactive") {
          const i = m.interactive as {
            type?: string;
            button_reply?: { id: string; title: string };
            list_reply?: { id: string; title: string };
          };
          const r = i?.button_reply ?? i?.list_reply;
          if (r) salida.push({ ...comun, tipo: "opcion", id: r.id, titulo: r.title });
          else salida.push({ ...comun, tipo: "otro", tipoOriginal: `interactive:${i?.type}` });
        } else if (m.type === "button") {
          // Respuesta a un botón de plantilla.
          const b = m.button as { payload?: string; text?: string } | undefined;
          salida.push({ ...comun, tipo: "opcion", id: b?.payload ?? "", titulo: b?.text ?? "" });
        } else if (m.type === "image") {
          const img = m.image as { id: string; mime_type?: string; sha256?: string };
          salida.push({ ...comun, tipo: "imagen", mediaId: img.id, mime: img.mime_type, sha256: img.sha256 });
        } else {
          salida.push({ ...comun, tipo: "otro", tipoOriginal: m.type });
        }
      }
    }
  }
  return salida;
}

/** Reconoce el mensaje que escribe el QR del cartel: "ENTRADA ABCD1234". */
export function codigoPuertaDe(texto: string): string | null {
  const m = texto.trim().match(/^ENTRADA\s+([A-Z0-9]{4,16})$/i);
  return m ? m[1].toUpperCase() : null;
}

const COMANDOS_HUMANO = /^(humano|asesor|ayuda|persona|hablar con alguien)$/i;
const COMANDOS_MENU = /^(menu|menú|inicio|cancelar|hola|buenas|buenos dias|buenas noches|buenas tardes)$/i;

export function esPedidoDeHumano(texto: string) {
  return COMANDOS_HUMANO.test(texto.trim());
}

export function esMenu(texto: string) {
  return COMANDOS_MENU.test(texto.trim());
}
