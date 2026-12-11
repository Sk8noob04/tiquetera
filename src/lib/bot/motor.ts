import {
  codigoPuertaDe,
  esMenu,
  esPedidoDeHumano,
  type MensajeEntrante,
} from "@/lib/whatsapp/entrante";
import type { Cliente, Conversacion, Datos, Evento, Salida } from "./tipos";

const MAX_ENTRADAS = 10;

const dinero = (n: number) => `$${n.toFixed(2)}`;

const horaPanama = (iso: string) =>
  new Intl.DateTimeFormat("es-PA", { timeZone: "America/Panama", timeStyle: "short" }).format(new Date(iso));

/** Errores de crear_reserva_yappy → mensaje para el cliente. */
const ERRORES_RESERVA: Record<string, string> = {
  SIN_CUPO: "Ya no quedan suficientes entradas de ese tipo. Prueba con menos o con otro tipo.",
  SIN_AFORO: "El evento ya está lleno para esa cantidad. Prueba con menos entradas.",
  FUERA_DE_VENTA: "Ese tipo de entrada no está a la venta en este momento.",
  TIPO_NO_DISPONIBLE: "Ese tipo de entrada ya no está disponible.",
  EVENTO_NO_PUBLICADO: "Ese evento todavía no está a la venta.",
  SIN_MONTOS_LIBRES: "Hay muchas compras en curso ahora mismo. Intenta de nuevo en unos minutos.",
  CANTIDAD_INVALIDA: `Puedes comprar de 1 a ${MAX_ENTRADAS} entradas por compra.`,
};

export function codigoDeError(e: unknown): string | null {
  const msg = e instanceof Error ? e.message : String(e);
  const codigo = Object.keys(ERRORES_RESERVA).find((k) => msg.includes(k));
  return codigo ?? null;
}

type Contexto = {
  msg: MensajeEntrante;
  tel: string;
  cliente: Cliente;
  conv: Conversacion;
};

export class MotorBot {
  constructor(
    private datos: Datos,
    private salida: Salida,
    private ahora: () => Date = () => new Date(),
  ) {}

  async procesar(msg: MensajeEntrante): Promise<void> {
    const nuevo = await this.datos.registrarMensaje(msg.wamid, msg.telefono, msg.tipo, msg);
    if (!nuevo) return; // reintento de Meta

    const cliente = await this.datos.cliente(msg.telefono, msg.nombrePerfil);
    if (cliente.bloqueado) return;

    const conv = await this.datos.conversacion(msg.telefono);
    const ctx: Contexto = { msg, tel: msg.telefono, cliente, conv };
    const texto = msg.tipo === "texto" ? msg.texto.trim() : "";

    // Una persona del equipo está atendiendo: el bot se calla salvo "menu".
    if (conv.conHumano) {
      if (texto && esMenu(texto)) return this.menu(ctx);
      return;
    }

    if ((texto && esPedidoDeHumano(texto)) || (msg.tipo === "opcion" && msg.id === "humano")) {
      return this.pasarAHumano(ctx);
    }

    const codigo = texto ? codigoPuertaDe(texto) : null;
    if (codigo) return this.puerta(ctx, codigo);

    if (msg.tipo === "opcion") return this.opcion(ctx, msg.id);

    if (texto && esMenu(texto)) return this.menu(ctx);

    switch (conv.paso) {
      case "cantidad": {
        const n = Number.parseInt(texto, 10);
        if (Number.isFinite(n)) return this.cantidad(ctx, n);
        return this.salida.texto(ctx.tel, `Escribe un número del 1 al ${MAX_ENTRADAS}.`).then(() => {});
      }
      case "nombre":
        if (texto.length >= 2) return this.nombre(ctx, texto);
        return this.salida.texto(ctx.tel, "¿A nombre de quién van las entradas?").then(() => {});
      case "esperando_recibo":
        if (msg.tipo === "imagen") return this.recibo(ctx, msg.mediaId);
        return this.recordarPago(ctx);
      default:
        if (msg.tipo === "imagen") {
          return this.salida
            .texto(ctx.tel, "No tengo una compra tuya pendiente de pago. Escribe *menu* para comprar.")
            .then(() => {});
        }
        return this.menu(ctx);
    }
  }

  // -------------------------------------------------------------------------

  private async guardar(ctx: Contexto, conv: Conversacion) {
    ctx.conv = conv;
    await this.datos.guardarConversacion(ctx.tel, ctx.cliente.id, conv);
  }

  private async opcion(ctx: Contexto, id: string) {
    const [clave, a, b] = id.split(":");
    switch (clave) {
      case "menu":
        return this.menu(ctx);
      case "tipo":
        return this.elegirTipo(ctx, a);
      case "cant":
        return this.cantidad(ctx, Number(a));
      case "nombre":
        if (a === "perfil" && ctx.msg.nombrePerfil) return this.nombre(ctx, ctx.msg.nombrePerfil);
        await this.salida.texto(ctx.tel, "Escribe el nombre para las entradas.");
        return;
      case "puerta":
        if (a === "yappy") return this.menu(ctx, b);
        if (a === "efectivo") return this.qrPuerta(ctx, b);
        return this.menu(ctx);
      default:
        return this.menu(ctx);
    }
  }

  /** Muestra los tipos de entrada a la venta (de un evento o de todos). */
  private async menu(ctx: Contexto, eventoId?: string) {
    const tipos = await this.datos.tiposEnVenta(eventoId);
    await this.guardar(ctx, { paso: "elegir_tipo", datos: { eventoId }, conHumano: false });

    if (tipos.length === 0) {
      await this.salida.botones(ctx.tel, "Ahora mismo no hay entradas a la venta por aquí.", [
        { id: "humano", titulo: "Hablar con alguien" },
      ]);
      return;
    }

    const varios = new Set(tipos.map((t) => t.eventoId)).size > 1;
    const filas = tipos.slice(0, 9).map((t) => ({
      id: `tipo:${t.id}`,
      titulo: t.nombre,
      descripcion: `${dinero(t.precio)}${varios ? ` · ${t.eventoNombre}` : ""}`,
    }));
    filas.push({ id: "humano", titulo: "Hablar con alguien", descripcion: "Te atiende una persona del equipo" });

    const saludo = ctx.cliente.nombre ? `¡Hola, ${ctx.cliente.nombre}!` : "¡Hola!";
    const titulo = varios ? "Estas son las entradas disponibles." : `Entradas para *${tipos[0].eventoNombre}*.`;
    await this.salida.lista(ctx.tel, `${saludo} ${titulo} Elige una opción.`, "Ver entradas", "Entradas", filas);
  }

  private async elegirTipo(ctx: Contexto, tipoId: string) {
    const tipo = await this.datos.tipo(tipoId);
    if (!tipo) {
      await this.salida.texto(ctx.tel, "Esa entrada ya no está disponible.");
      return this.menu(ctx);
    }
    await this.guardar(ctx, {
      paso: "cantidad",
      datos: { eventoId: tipo.eventoId, tipoId: tipo.id },
      conHumano: false,
    });
    await this.salida.botones(
      ctx.tel,
      `*${tipo.nombre}* · ${dinero(tipo.precio)} c/u.\n¿Cuántas quieres? Toca un botón o escribe el número (máximo ${MAX_ENTRADAS}).`,
      [
        { id: "cant:1", titulo: "1" },
        { id: "cant:2", titulo: "2" },
        { id: "cant:3", titulo: "3" },
      ],
    );
  }

  private async cantidad(ctx: Contexto, n: number) {
    const tipoId = ctx.conv.datos.tipoId;
    if (!tipoId) return this.menu(ctx);
    if (!Number.isInteger(n) || n < 1 || n > MAX_ENTRADAS) {
      await this.salida.texto(ctx.tel, `Puedes comprar de 1 a ${MAX_ENTRADAS} entradas por compra.`);
      return;
    }
    const datos = { ...ctx.conv.datos, cantidad: n };
    if (!ctx.cliente.nombre) {
      await this.guardar(ctx, { paso: "nombre", datos, conHumano: false });
      if (ctx.msg.nombrePerfil) {
        await this.salida.botones(ctx.tel, "¿A nombre de quién van las entradas? Toca el botón o escribe otro nombre.", [
          { id: "nombre:perfil", titulo: ctx.msg.nombrePerfil },
        ]);
      } else {
        await this.salida.texto(ctx.tel, "¿A nombre de quién van las entradas?");
      }
      return;
    }
    ctx.conv = { ...ctx.conv, datos };
    return this.reservar(ctx);
  }

  private async nombre(ctx: Contexto, nombre: string) {
    const limpio = nombre.replace(/\s+/g, " ").trim().slice(0, 80);
    await this.datos.actualizarNombreCliente(ctx.cliente.id, limpio);
    ctx.cliente = { ...ctx.cliente, nombre: limpio };
    return this.reservar(ctx);
  }

  private async reservar(ctx: Contexto) {
    const { tipoId, cantidad } = ctx.conv.datos;
    if (!tipoId || !cantidad) return this.menu(ctx);
    const tipo = await this.datos.tipo(tipoId);
    const evento = tipo ? await this.datos.evento(tipo.eventoId) : null;
    if (!tipo || !evento) return this.menu(ctx);

    let reserva;
    try {
      reserva = await this.datos.crearReserva(tipoId, ctx.cliente.id, cantidad);
    } catch (e) {
      const codigo = codigoDeError(e);
      if (!codigo) throw e;
      await this.salida.texto(ctx.tel, ERRORES_RESERVA[codigo]);
      return this.menu(ctx, tipo.eventoId);
    }

    await this.guardar(ctx, {
      paso: "esperando_recibo",
      datos: { ...ctx.conv.datos, ordenId: reserva.ordenId },
      conHumano: false,
    });

    await this.salida.texto(
      ctx.tel,
      [
        `Te aparté ${cantidad} ${cantidad === 1 ? "entrada" : "entradas"} *${tipo.nombre}* para *${evento.nombre}*.`,
        "",
        `1. Envía por Yappy *exactamente ${dinero(reserva.monto)}* al *${evento.numeroYappy}* (${evento.destinatarioYappy}).`,
        "2. Manda aquí la captura del comprobante.",
        "",
        `Los centavos identifican tu compra, no los cambies. Tienes hasta las *${horaPanama(reserva.venceEn)}*; después se liberan las entradas.`,
      ].join("\n"),
    );
  }

  private async recordarPago(ctx: Contexto) {
    const ordenId = ctx.conv.datos.ordenId;
    const orden = ordenId ? await this.datos.orden(ordenId) : null;
    if (!orden || orden.estado !== "reservada") {
      await this.salida.texto(ctx.tel, "Tu reserva ya no está activa.");
      return this.menu(ctx);
    }
    await this.salida.botones(
      ctx.tel,
      `Estoy esperando la captura de tu pago de *${dinero(orden.monto)}*. Mándala aquí como imagen.`,
      [
        { id: "menu", titulo: "Empezar de nuevo" },
        { id: "humano", titulo: "Hablar con alguien" },
      ],
    );
  }

  private async recibo(ctx: Contexto, mediaId: string) {
    const ordenId = ctx.conv.datos.ordenId;
    const orden = ordenId ? await this.datos.orden(ordenId) : null;
    if (!orden || orden.estado !== "reservada") {
      await this.salida.texto(
        ctx.tel,
        "Tu reserva venció o ya no está activa, así que no puedo usar este comprobante. Si ya pagaste, escribe *humano* y te ayudamos.",
      );
      return;
    }
    const r = await this.datos.registrarComprobante(orden.id, mediaId, ctx.msg.wamid);
    if (r === "duplicado") {
      await this.salida.texto(ctx.tel, "Ese comprobante ya fue usado en otra compra. Si es un error, escribe *humano*.");
      return;
    }
    await this.guardar(ctx, { paso: "inicio", datos: {}, conHumano: false });
    await this.salida.texto(ctx.tel, "¡Recibido! Estamos verificando tu pago y en breve te mando tus entradas por aquí.");
  }

  /** Mensaje del QR del cartel: ofrece Yappy o efectivo para ese evento. */
  private async puerta(ctx: Contexto, codigo: string) {
    const evento = await this.datos.eventoPorCodigoPuerta(codigo);
    if (!evento || !evento.publicado || !this.efectivoAbierto(evento)) {
      await this.salida.texto(ctx.tel, "Ese código de entrada no es válido o el evento ya cerró. Pide ayuda en la puerta.");
      return;
    }
    await this.guardar(ctx, { paso: "inicio", datos: { eventoId: evento.id }, conHumano: false });
    const precio = evento.precioPuertaEfectivo != null ? ` (${dinero(evento.precioPuertaEfectivo)} por persona)` : "";
    await this.salida.botones(ctx.tel, `¡Bienvenido a *${evento.nombre}*! ¿Cómo quieres pagar tu entrada?`, [
      { id: `puerta:yappy:${evento.id}`, titulo: "Pagar con Yappy" },
      { id: `puerta:efectivo:${evento.id}`, titulo: "Efectivo en puerta" },
    ]);
    if (precio) await this.salida.texto(ctx.tel, `En efectivo se paga al portero${precio}.`);
  }

  private efectivoAbierto(evento: Evento) {
    const limite = new Date(evento.efectivoHasta ?? evento.terminaEn);
    return this.ahora() <= limite;
  }

  private async qrPuerta(ctx: Contexto, eventoId: string) {
    const evento = await this.datos.evento(eventoId);
    if (!evento || !evento.publicado || !this.efectivoAbierto(evento)) {
      await this.salida.texto(ctx.tel, "La venta en efectivo para este evento ya cerró.");
      return;
    }
    const existente = await this.datos.qrPuertaVigente(ctx.cliente.id, evento.id);
    const qr = existente ?? (await this.datos.crearQrPuerta(ctx.cliente.id, evento));
    await this.guardar(ctx, { paso: "inicio", datos: {}, conHumano: false });
    await this.salida.qr(
      ctx.tel,
      qr.token,
      `Muestra este QR al portero y paga en efectivo. Sirve para ti y quienes vengan contigo: el portero anota cuántos son. ${evento.nombre}`,
    );
  }

  private async pasarAHumano(ctx: Contexto) {
    await this.guardar(ctx, { ...ctx.conv, conHumano: true });
    await this.salida.texto(
      ctx.tel,
      "Listo, te paso con una persona del equipo. Te responde por aquí mismo. Cuando quieras volver al menú automático, escribe *menu*.",
    );
  }
}
