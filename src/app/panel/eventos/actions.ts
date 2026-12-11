"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requerirPerfil } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { panamaAIso } from "@/lib/fechas";

const vacioANull = (v: unknown) => (v === "" || v === null ? undefined : v);

const EventoSchema = z
  .object({
    nombre: z.string().trim().min(2),
    lugar: z.string().trim().optional(),
    inicia_en: z.string().min(1),
    termina_en: z.string().min(1),
    aforo: z.preprocess(vacioANull, z.coerce.number().int().positive().optional()),
    precio_puerta_efectivo: z.preprocess(vacioANull, z.coerce.number().min(0).optional()),
    efectivo_hasta: z.preprocess(vacioANull, z.string().optional()),
    tope_cortesias_por_portero: z.preprocess(vacioANull, z.coerce.number().int().min(0).optional()),
    minutos_reserva: z.coerce.number().int().min(1).max(120).default(10),
    numero_yappy: z.string().trim().regex(/^\+?[0-9 -]{7,15}$/, "Número Yappy inválido"),
    nombre_destinatario_yappy: z.string().trim().min(2),
  })
  .transform((e) => ({
    ...e,
    lugar: e.lugar || null,
    inicia_en: panamaAIso(e.inicia_en),
    termina_en: panamaAIso(e.termina_en),
    efectivo_hasta: e.efectivo_hasta ? panamaAIso(e.efectivo_hasta) : null,
    aforo: e.aforo ?? null,
    precio_puerta_efectivo: e.precio_puerta_efectivo ?? null,
    tope_cortesias_por_portero: e.tope_cortesias_por_portero ?? null,
  }));

function leer(formData: FormData) {
  return Object.fromEntries(formData.entries());
}

function mensajeError(error: z.ZodError) {
  return error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}

export async function crearEvento(formData: FormData) {
  await requerirPerfil(["admin"]);
  const parsed = EventoSchema.safeParse(leer(formData));
  if (!parsed.success) {
    redirect(`/panel/eventos/nuevo?error=${encodeURIComponent(mensajeError(parsed.error))}`);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.from("eventos").insert(parsed.data).select("id").single();
  if (error) redirect(`/panel/eventos/nuevo?error=${encodeURIComponent(error.message)}`);
  revalidatePath("/panel");
  redirect(`/panel/eventos/${data.id}`);
}

export async function actualizarEvento(id: string, formData: FormData) {
  await requerirPerfil(["admin"]);
  const parsed = EventoSchema.safeParse(leer(formData));
  if (!parsed.success) {
    redirect(`/panel/eventos/${id}?error=${encodeURIComponent(mensajeError(parsed.error))}`);
  }
  const supabase = await createClient();
  const { error } = await supabase.from("eventos").update(parsed.data).eq("id", id);
  if (error) redirect(`/panel/eventos/${id}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/panel/eventos/${id}`);
  redirect(`/panel/eventos/${id}?ok=guardado`);
}

export async function cambiarPublicado(id: string, publicado: boolean) {
  await requerirPerfil(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("eventos").update({ publicado }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/panel/eventos/${id}`);
  revalidatePath("/panel");
}

/** Cambia el código del cartel (por ejemplo, si una foto del QR circula). */
export async function rotarCodigoPuerta(id: string) {
  await requerirPerfil(["admin"]);
  const supabase = await createClient();
  const nuevo = crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  const { error } = await supabase.from("eventos").update({ codigo_puerta: nuevo }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/panel/eventos/${id}`);
}

const TipoSchema = z.object({
  nombre: z.string().trim().min(1),
  precio: z.coerce.number().min(0),
  cupo: z.preprocess(vacioANull, z.coerce.number().int().positive().optional()),
  personas_por_entrada: z.coerce.number().int().positive().default(1),
  venta_desde: z.preprocess(vacioANull, z.string().optional()),
  venta_hasta: z.preprocess(vacioANull, z.string().optional()),
});

export async function crearTipoEntrada(eventoId: string, formData: FormData) {
  await requerirPerfil(["admin"]);
  const parsed = TipoSchema.safeParse(leer(formData));
  if (!parsed.success) {
    redirect(`/panel/eventos/${eventoId}?error=${encodeURIComponent(mensajeError(parsed.error))}`);
  }
  const t = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("tipos_entrada").insert({
    evento_id: eventoId,
    nombre: t.nombre,
    precio: t.precio,
    cupo: t.cupo ?? null,
    personas_por_entrada: t.personas_por_entrada,
    venta_desde: t.venta_desde ? panamaAIso(t.venta_desde) : null,
    venta_hasta: t.venta_hasta ? panamaAIso(t.venta_hasta) : null,
  });
  if (error) redirect(`/panel/eventos/${eventoId}?error=${encodeURIComponent(error.message)}`);
  revalidatePath(`/panel/eventos/${eventoId}`);
}

export async function cambiarTipoActivo(eventoId: string, tipoId: string, activo: boolean) {
  await requerirPerfil(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.from("tipos_entrada").update({ activo }).eq("id", tipoId);
  if (error) throw new Error(error.message);
  revalidatePath(`/panel/eventos/${eventoId}`);
}
