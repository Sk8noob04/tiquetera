import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";
import { firmarQr } from "@/lib/qr-token";
import { descargarMedia } from "@/lib/whatsapp/api";
import type {
  Cliente,
  Conversacion,
  Datos,
  Evento,
  Orden,
  Reserva,
  ResultadoComprobante,
  TipoEnVenta,
} from "./tipos";

type FilaEvento = {
  id: string;
  nombre: string;
  publicado: boolean;
  termina_en: string;
  efectivo_hasta: string | null;
  precio_puerta_efectivo: number | string | null;
  numero_yappy: string;
  nombre_destinatario_yappy: string;
  minutos_reserva: number;
};

const COLS_EVENTO =
  "id, nombre, publicado, termina_en, efectivo_hasta, precio_puerta_efectivo, numero_yappy, nombre_destinatario_yappy, minutos_reserva";

function aEvento(e: FilaEvento): Evento {
  return {
    id: e.id,
    nombre: e.nombre,
    publicado: e.publicado,
    terminaEn: e.termina_en,
    efectivoHasta: e.efectivo_hasta,
    precioPuertaEfectivo: e.precio_puerta_efectivo == null ? null : Number(e.precio_puerta_efectivo),
    numeroYappy: e.numero_yappy,
    destinatarioYappy: e.nombre_destinatario_yappy,
    minutosReserva: e.minutos_reserva,
  };
}

function falla(contexto: string, error: { message: string } | null): never {
  throw new Error(`${contexto}: ${error?.message ?? "sin datos"}`);
}

const EXTENSIONES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export class DatosSupabase implements Datos {
  constructor(private db: SupabaseClient) {}

  async registrarMensaje(wamid: string, telefono: string, tipo: string, cuerpo: unknown) {
    const { error } = await this.db.from("mensajes_recibidos").insert({ wamid, telefono, tipo, cuerpo });
    if (!error) return true;
    if (error.code === "23505") return false; // ya procesado
    falla("registrarMensaje", error);
  }

  async cliente(telefono: string, nombrePerfil?: string): Promise<Cliente> {
    const { data: existente } = await this.db
      .from("clientes")
      .select("id, nombre, bloqueado")
      .eq("telefono", telefono)
      .maybeSingle();
    if (existente) return existente;
    // Consentimiento: escribir al bot para comprar; el aviso va en el primer mensaje del menú.
    const { data, error } = await this.db
      .from("clientes")
      .upsert({ telefono, consentimiento_en: new Date().toISOString() }, { onConflict: "telefono" })
      .select("id, nombre, bloqueado")
      .single();
    if (error || !data) falla("cliente", error);
    void nombrePerfil; // el nombre se confirma en el flujo antes de guardarlo
    return data;
  }

  async actualizarNombreCliente(clienteId: string, nombre: string) {
    const { error } = await this.db.from("clientes").update({ nombre }).eq("id", clienteId);
    if (error) falla("actualizarNombreCliente", error);
  }

  async conversacion(telefono: string): Promise<Conversacion> {
    const { data } = await this.db
      .from("conversaciones")
      .select("paso, datos, con_humano")
      .eq("telefono", telefono)
      .maybeSingle();
    if (!data) return { paso: "inicio", datos: {}, conHumano: false };
    return { paso: data.paso, datos: data.datos ?? {}, conHumano: data.con_humano };
  }

  async guardarConversacion(telefono: string, clienteId: string, c: Conversacion) {
    const { error } = await this.db.from("conversaciones").upsert({
      telefono,
      cliente_id: clienteId,
      paso: c.paso,
      datos: c.datos,
      con_humano: c.conHumano,
      actualizado_en: new Date().toISOString(),
    });
    if (error) falla("guardarConversacion", error);
  }

  async tiposEnVenta(eventoId?: string): Promise<TipoEnVenta[]> {
    const ahora = new Date().toISOString();
    let q = this.db
      .from("tipos_entrada")
      .select("id, nombre, precio, orden, venta_desde, venta_hasta, eventos!inner(id, nombre, publicado, termina_en, inicia_en)")
      .eq("activo", true)
      .eq("eventos.publicado", true)
      .gt("eventos.termina_en", ahora)
      .or(`venta_desde.is.null,venta_desde.lte.${ahora}`)
      .or(`venta_hasta.is.null,venta_hasta.gte.${ahora}`);
    if (eventoId) q = q.eq("evento_id", eventoId);
    const { data, error } = await q;
    if (error) falla("tiposEnVenta", error);
    type Fila = { id: string; nombre: string; precio: number | string; orden: number; eventos: { id: string; nombre: string; inicia_en: string } };
    return (data as unknown as Fila[])
      .sort((a, b) => a.eventos.inicia_en.localeCompare(b.eventos.inicia_en) || a.orden - b.orden)
      .map((t) => ({
        id: t.id,
        nombre: t.nombre,
        precio: Number(t.precio),
        eventoId: t.eventos.id,
        eventoNombre: t.eventos.nombre,
      }));
  }

  async tipo(id: string): Promise<TipoEnVenta | null> {
    const { data } = await this.db
      .from("tipos_entrada")
      .select("id, nombre, precio, activo, eventos!inner(id, nombre)")
      .eq("id", id)
      .maybeSingle();
    if (!data || !data.activo) return null;
    const ev = data.eventos as unknown as { id: string; nombre: string };
    return { id: data.id, nombre: data.nombre, precio: Number(data.precio), eventoId: ev.id, eventoNombre: ev.nombre };
  }

  async evento(id: string) {
    const { data } = await this.db.from("eventos").select(COLS_EVENTO).eq("id", id).maybeSingle();
    return data ? aEvento(data as FilaEvento) : null;
  }

  async eventoPorCodigoPuerta(codigo: string) {
    const { data } = await this.db.from("eventos").select(COLS_EVENTO).eq("codigo_puerta", codigo).maybeSingle();
    return data ? aEvento(data as FilaEvento) : null;
  }

  async crearReserva(tipoId: string, clienteId: string, cantidad: number): Promise<Reserva> {
    const { data, error } = await this.db.rpc("crear_reserva_yappy", {
      p_tipo_entrada_id: tipoId,
      p_cliente_id: clienteId,
      p_cantidad: cantidad,
    });
    if (error) throw new Error(error.message);
    const fila = (data as Array<{ orden_id: string; monto: number | string; vence_en: string }>)[0];
    return { ordenId: fila.orden_id, monto: Number(fila.monto), venceEn: fila.vence_en };
  }

  async orden(id: string): Promise<Orden | null> {
    await this.db.rpc("vencer_reservas");
    const { data } = await this.db
      .from("ordenes")
      .select("id, estado, monto_esperado, evento_id")
      .eq("id", id)
      .maybeSingle();
    return data
      ? { id: data.id, estado: data.estado, monto: Number(data.monto_esperado), eventoId: data.evento_id }
      : null;
  }

  async qrPuertaVigente(clienteId: string, eventoId: string) {
    const { data } = await this.db
      .from("entradas")
      .select("id, token, ordenes!inner(cliente_id)")
      .eq("evento_id", eventoId)
      .eq("clase", "puerta")
      .eq("estado", "reservada")
      .eq("ordenes.cliente_id", clienteId)
      .limit(1)
      .maybeSingle();
    return data ? { id: data.id, token: data.token } : null;
  }

  async crearQrPuerta(clienteId: string, evento: Evento) {
    const { data: orden, error: e1 } = await this.db
      .from("ordenes")
      .insert({
        evento_id: evento.id,
        cliente_id: clienteId,
        metodo: "efectivo",
        monto_esperado: evento.precioPuertaEfectivo ?? 0,
        estado: "reservada",
      })
      .select("id")
      .single();
    if (e1 || !orden) falla("crearQrPuerta orden", e1);

    const { data: entrada, error: e2 } = await this.db
      .from("entradas")
      .insert({
        orden_id: orden.id,
        evento_id: evento.id,
        clase: "puerta",
        estado: "reservada",
        token: `pendiente-${crypto.randomUUID()}`,
      })
      .select("id")
      .single();
    if (e2 || !entrada) falla("crearQrPuerta entrada", e2);

    const token = firmarQr({ e: entrada.id, v: evento.id, c: "d" }, env.qrPrivateKey());
    const { error: e3 } = await this.db.from("entradas").update({ token }).eq("id", entrada.id);
    if (e3) falla("crearQrPuerta token", e3);
    return { id: entrada.id, token };
  }

  async registrarComprobante(ordenId: string, mediaId: string, wamid: string): Promise<ResultadoComprobante> {
    const { datos, mime } = await descargarMedia(mediaId);
    const sha256 = createHash("sha256").update(datos).digest("hex");

    const { data: repetido } = await this.db
      .from("comprobantes")
      .select("id")
      .eq("imagen_sha256", sha256)
      .maybeSingle();
    if (repetido) return "duplicado";

    const path = `${ordenId}/${wamid}.${EXTENSIONES[mime] ?? "bin"}`;
    const { error: eSubida } = await this.db.storage
      .from("comprobantes")
      .upload(path, datos, { contentType: mime, upsert: false });
    if (eSubida) falla("registrarComprobante subida", eSubida);

    const { error } = await this.db.from("comprobantes").insert({
      orden_id: ordenId,
      imagen_path: path,
      imagen_sha256: sha256,
      resultado: "en_revision",
      motivo: "Pendiente de lectura automática",
    });
    if (error?.code === "23505") return "duplicado";
    if (error) falla("registrarComprobante", error);

    await this.db.from("ordenes").update({ estado: "en_revision" }).eq("id", ordenId).eq("estado", "reservada");
    await this.db.from("entradas").update({ estado: "en_revision" }).eq("orden_id", ordenId).eq("estado", "reservada");
    return "registrado";
  }
}
