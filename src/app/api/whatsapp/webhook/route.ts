import { after, type NextRequest } from "next/server";
import { env } from "@/lib/env";
import { firmaValida } from "@/lib/whatsapp/firma";
import { extraerMensajes } from "@/lib/whatsapp/entrante";
import { MotorBot } from "@/lib/bot/motor";
import { DatosSupabase } from "@/lib/bot/datos-supabase";
import { salidaWhatsApp } from "@/lib/bot/salida-whatsapp";
import { createServiceClient } from "@/lib/supabase/server";

/** Verificación inicial del webhook desde el panel de Meta. */
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  if (p.get("hub.mode") === "subscribe" && p.get("hub.verify_token") === env.whatsappVerifyToken()) {
    return new Response(p.get("hub.challenge") ?? "", { status: 200 });
  }
  return new Response("Forbidden", { status: 403 });
}

/** Mensajes entrantes. Responde 200 rápido y procesa después. */
export async function POST(request: NextRequest) {
  const crudo = await request.text();
  if (!firmaValida(crudo, request.headers.get("x-hub-signature-256"), env.whatsappAppSecret())) {
    return new Response("Firma inválida", { status: 401 });
  }

  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(crudo);
  } catch {
    return new Response("JSON inválido", { status: 400 });
  }

  const mensajes = extraerMensajes(cuerpo);
  if (mensajes.length > 0) {
    after(async () => {
      const motor = new MotorBot(new DatosSupabase(createServiceClient()), salidaWhatsApp);
      // En orden, para que los mensajes de una misma persona no se crucen.
      for (const m of mensajes) {
        try {
          await motor.procesar(m);
        } catch (e) {
          console.error("Error procesando mensaje", m.wamid, e);
        }
      }
    });
  }

  return new Response("OK", { status: 200 });
}
