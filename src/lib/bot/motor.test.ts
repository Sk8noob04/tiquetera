import { beforeEach, describe, expect, it } from "vitest";
import { MotorBot } from "./motor";
import type { MensajeEntrante } from "@/lib/whatsapp/entrante";
import type { Conversacion, Datos, Evento, Salida, TipoEnVenta } from "./tipos";

const TEL = "50760000001";

const evento: Evento = {
  id: "ev1",
  nombre: "Bachata Diciembre",
  publicado: true,
  terminaEn: "2026-12-13T08:00:00Z",
  efectivoHasta: null,
  precioPuertaEfectivo: 10,
  numeroYappy: "6000-0000",
  destinatarioYappy: "Omar",
  minutosReserva: 10,
};
const general: TipoEnVenta = { id: "t1", nombre: "General", precio: 10, eventoId: "ev1", eventoNombre: evento.nombre };

class DatosFalsos implements Datos {
  vistos = new Set<string>();
  conv: Conversacion = { paso: "inicio", datos: {}, conHumano: false };
  nombre: string | null = null;
  ordenEstado = "reservada";
  reservaError: string | null = null;
  qrsCreados = 0;
  comprobante: "registrado" | "duplicado" = "registrado";
  qrExistente: { id: string; token: string } | null = null;

  async registrarMensaje(wamid: string) {
    if (this.vistos.has(wamid)) return false;
    this.vistos.add(wamid);
    return true;
  }
  async cliente() { return { id: "c1", nombre: this.nombre, bloqueado: false }; }
  async actualizarNombreCliente(_: string, n: string) { this.nombre = n; }
  async conversacion() { return this.conv; }
  async guardarConversacion(_t: string, _c: string, c: Conversacion) { this.conv = c; }
  async tiposEnVenta() { return [general]; }
  async tipo(id: string) { return id === "t1" ? general : null; }
  async evento(id: string) { return id === "ev1" ? evento : null; }
  async eventoPorCodigoPuerta(c: string) { return c === "AB12CD34" ? evento : null; }
  async crearReserva() {
    if (this.reservaError) throw new Error(this.reservaError);
    return { ordenId: "o1", monto: 20.03, venceEn: "2026-12-12T03:10:00Z" };
  }
  async orden(id: string) { return { id, estado: this.ordenEstado, monto: 20.03, eventoId: "ev1" }; }
  async qrPuertaVigente() { return this.qrExistente; }
  async crearQrPuerta() { this.qrsCreados++; return { id: "q1", token: "TOKEN" }; }
  async registrarComprobante() { return this.comprobante; }
}

type Enviado = { tipo: string; texto: string; ids?: string[]; token?: string };

class SalidaFalsa implements Salida {
  enviados: Enviado[] = [];
  async texto(_: string, texto: string) { this.enviados.push({ tipo: "texto", texto }); }
  async botones(_: string, texto: string, b: { id: string }[]) { this.enviados.push({ tipo: "botones", texto, ids: b.map((x) => x.id) }); }
  async lista(_: string, texto: string, _b: string, _s: string, f: { id: string }[]) { this.enviados.push({ tipo: "lista", texto, ids: f.map((x) => x.id) }); }
  async qr(_: string, token: string, texto: string) { this.enviados.push({ tipo: "qr", texto, token }); }
  ultimo() { return this.enviados.at(-1)!; }
}

let n = 0;
const texto = (t: string): MensajeEntrante => ({ wamid: `w${++n}`, telefono: TEL, timestamp: 0, nombrePerfil: "Ana", tipo: "texto", texto: t });
const opcion = (id: string): MensajeEntrante => ({ wamid: `w${++n}`, telefono: TEL, timestamp: 0, nombrePerfil: "Ana", tipo: "opcion", id, titulo: id });
const imagen = (): MensajeEntrante => ({ wamid: `w${++n}`, telefono: TEL, timestamp: 0, tipo: "imagen", mediaId: "m1" });

let datos: DatosFalsos;
let salida: SalidaFalsa;
let motor: MotorBot;

beforeEach(() => {
  datos = new DatosFalsos();
  salida = new SalidaFalsa();
  motor = new MotorBot(datos, salida, () => new Date("2026-12-12T23:00:00Z"));
});

describe("compra con Yappy", () => {
  it("lleva de hola a la reserva con monto exacto", async () => {
    await motor.procesar(texto("hola"));
    expect(salida.ultimo().tipo).toBe("lista");
    expect(salida.ultimo().ids).toContain("tipo:t1");

    await motor.procesar(opcion("tipo:t1"));
    expect(salida.ultimo().ids).toEqual(["cant:1", "cant:2", "cant:3"]);

    await motor.procesar(opcion("cant:2"));
    expect(datos.conv.paso).toBe("nombre");
    expect(salida.ultimo().ids).toEqual(["nombre:perfil"]);

    await motor.procesar(opcion("nombre:perfil"));
    expect(datos.nombre).toBe("Ana");
    expect(datos.conv).toMatchObject({ paso: "esperando_recibo", datos: { ordenId: "o1" } });
    expect(salida.ultimo().texto).toContain("$20.03");
    expect(salida.ultimo().texto).toContain("6000-0000");
  });

  it("acepta la cantidad escrita y salta el nombre si ya lo tiene", async () => {
    datos.nombre = "Luis";
    await motor.procesar(opcion("tipo:t1"));
    await motor.procesar(texto("4"));
    expect(datos.conv.paso).toBe("esperando_recibo");
  });

  it("rechaza cantidades fuera de rango", async () => {
    await motor.procesar(opcion("tipo:t1"));
    await motor.procesar(texto("25"));
    expect(datos.conv.paso).toBe("cantidad");
    expect(salida.ultimo().texto).toMatch(/de 1 a 10/);
  });

  it("explica cuando no hay cupo y vuelve al menú", async () => {
    datos.nombre = "Luis";
    datos.reservaError = 'P0001: SIN_CUPO';
    await motor.procesar(opcion("tipo:t1"));
    await motor.procesar(opcion("cant:3"));
    expect(salida.enviados.some((e) => e.texto.includes("no quedan suficientes"))).toBe(true);
    expect(salida.ultimo().tipo).toBe("lista");
  });

  it("registra el comprobante y avisa", async () => {
    datos.conv = { paso: "esperando_recibo", datos: { ordenId: "o1" }, conHumano: false };
    await motor.procesar(imagen());
    expect(salida.ultimo().texto).toMatch(/Recibido/);
    expect(datos.conv.paso).toBe("inicio");
  });

  it("no acepta comprobante repetido", async () => {
    datos.conv = { paso: "esperando_recibo", datos: { ordenId: "o1" }, conHumano: false };
    datos.comprobante = "duplicado";
    await motor.procesar(imagen());
    expect(salida.ultimo().texto).toMatch(/ya fue usado/);
  });

  it("no acepta comprobante si la reserva venció", async () => {
    datos.conv = { paso: "esperando_recibo", datos: { ordenId: "o1" }, conHumano: false };
    datos.ordenEstado = "vencida";
    await motor.procesar(imagen());
    expect(salida.ultimo().texto).toMatch(/venció/);
  });
});

describe("cartel de la puerta", () => {
  it("ofrece Yappy o efectivo", async () => {
    await motor.procesar(texto("ENTRADA AB12CD34"));
    const botones = salida.enviados.find((e) => e.tipo === "botones")!;
    expect(botones.ids).toEqual(["puerta:yappy:ev1", "puerta:efectivo:ev1"]);
  });

  it("efectivo genera un QR de puerta, y no duplica si ya tiene uno", async () => {
    await motor.procesar(opcion("puerta:efectivo:ev1"));
    expect(salida.ultimo()).toMatchObject({ tipo: "qr", token: "TOKEN" });
    expect(datos.qrsCreados).toBe(1);

    datos.qrExistente = { id: "q1", token: "TOKEN" };
    await motor.procesar(opcion("puerta:efectivo:ev1"));
    expect(datos.qrsCreados).toBe(1);
  });

  it("Yappy muestra los tipos de ese evento", async () => {
    await motor.procesar(opcion("puerta:yappy:ev1"));
    expect(salida.ultimo().tipo).toBe("lista");
  });

  it("rechaza código inválido o evento cerrado", async () => {
    await motor.procesar(texto("ENTRADA ZZZZ9999"));
    expect(salida.ultimo().texto).toMatch(/no es válido/);
    const cerrado = new MotorBot(datos, salida, () => new Date("2026-12-14T00:00:00Z"));
    await cerrado.procesar(texto("ENTRADA AB12CD34"));
    expect(salida.ultimo().texto).toMatch(/no es válido|cerró/);
  });
});

describe("paso a humano y reintentos", () => {
  it("se calla con humano hasta que escriben menu", async () => {
    await motor.procesar(texto("humano"));
    expect(datos.conv.conHumano).toBe(true);
    const antes = salida.enviados.length;
    await motor.procesar(texto("cuánto cuesta?"));
    expect(salida.enviados.length).toBe(antes);
    await motor.procesar(texto("menu"));
    expect(datos.conv.conHumano).toBe(false);
    expect(salida.ultimo().tipo).toBe("lista");
  });

  it("ignora el mismo mensaje reenviado por Meta", async () => {
    const m = texto("hola");
    await motor.procesar(m);
    await motor.procesar(m);
    expect(salida.enviados.length).toBe(1);
  });
});
