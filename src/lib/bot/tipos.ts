import type { Boton, FilaLista } from "@/lib/whatsapp/api";

export type Paso = "inicio" | "elegir_tipo" | "cantidad" | "nombre" | "esperando_recibo";

export type DatosConversacion = {
  eventoId?: string;
  tipoId?: string;
  cantidad?: number;
  ordenId?: string;
};

export type Conversacion = {
  paso: Paso;
  datos: DatosConversacion;
  conHumano: boolean;
};

export type Cliente = { id: string; nombre: string | null; bloqueado: boolean };

export type TipoEnVenta = {
  id: string;
  nombre: string;
  precio: number;
  eventoId: string;
  eventoNombre: string;
};

export type Evento = {
  id: string;
  nombre: string;
  publicado: boolean;
  terminaEn: string;
  efectivoHasta: string | null;
  precioPuertaEfectivo: number | null;
  numeroYappy: string;
  destinatarioYappy: string;
  minutosReserva: number;
};

export type Reserva = { ordenId: string; monto: number; venceEn: string };

export type Orden = { id: string; estado: string; monto: number; eventoId: string };

export type ResultadoComprobante = "registrado" | "duplicado";

/** Acceso a datos que usa el bot (en producción, Supabase con service role). */
export interface Datos {
  registrarMensaje(wamid: string, telefono: string, tipo: string, cuerpo: unknown): Promise<boolean>;
  cliente(telefono: string, nombrePerfil?: string): Promise<Cliente>;
  actualizarNombreCliente(clienteId: string, nombre: string): Promise<void>;
  conversacion(telefono: string): Promise<Conversacion>;
  guardarConversacion(telefono: string, clienteId: string, c: Conversacion): Promise<void>;
  tiposEnVenta(eventoId?: string): Promise<TipoEnVenta[]>;
  tipo(id: string): Promise<TipoEnVenta | null>;
  evento(id: string): Promise<Evento | null>;
  eventoPorCodigoPuerta(codigo: string): Promise<Evento | null>;
  crearReserva(tipoId: string, clienteId: string, cantidad: number): Promise<Reserva>;
  orden(id: string): Promise<Orden | null>;
  qrPuertaVigente(clienteId: string, eventoId: string): Promise<{ id: string; token: string } | null>;
  crearQrPuerta(clienteId: string, evento: Evento): Promise<{ id: string; token: string }>;
  registrarComprobante(ordenId: string, mediaId: string, wamid: string): Promise<ResultadoComprobante>;
}

/** Mensajes de salida hacia WhatsApp. */
export interface Salida {
  texto(to: string, texto: string): Promise<unknown>;
  botones(to: string, texto: string, botones: Boton[]): Promise<unknown>;
  lista(to: string, texto: string, boton: string, seccion: string, filas: FilaLista[]): Promise<unknown>;
  qr(to: string, token: string, caption: string): Promise<unknown>;
}
