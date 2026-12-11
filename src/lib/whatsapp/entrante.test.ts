import { describe, expect, it } from "vitest";
import { codigoPuertaDe, extraerMensajes } from "./entrante";

const envolver = (messages: unknown[]) => ({
  object: "whatsapp_business_account",
  entry: [{ changes: [{ field: "messages", value: { contacts: [{ wa_id: "50760000001", profile: { name: "Ana" } }], messages } }] }],
});

describe("extraerMensajes", () => {
  it("lee texto, botones, listas e imágenes", () => {
    const r = extraerMensajes(
      envolver([
        { id: "w1", from: "50760000001", timestamp: "1700000000", type: "text", text: { body: "hola" } },
        { id: "w2", from: "50760000001", timestamp: "1700000001", type: "interactive", interactive: { type: "button_reply", button_reply: { id: "cant:2", title: "2" } } },
        { id: "w3", from: "50760000001", timestamp: "1700000002", type: "interactive", interactive: { type: "list_reply", list_reply: { id: "tipo:x", title: "General" } } },
        { id: "w4", from: "50760000001", timestamp: "1700000003", type: "image", image: { id: "m1", mime_type: "image/jpeg" } },
        { id: "w5", from: "50760000001", timestamp: "1700000004", type: "sticker", sticker: {} },
      ]),
    );
    expect(r.map((m) => m.tipo)).toEqual(["texto", "opcion", "opcion", "imagen", "otro"]);
    expect(r[0]).toMatchObject({ texto: "hola", nombrePerfil: "Ana", telefono: "50760000001" });
    expect(r[1]).toMatchObject({ id: "cant:2" });
    expect(r[3]).toMatchObject({ mediaId: "m1" });
  });

  it("ignora estados y otros objetos", () => {
    expect(extraerMensajes({ object: "page" })).toEqual([]);
    expect(extraerMensajes({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { statuses: [{}] } }] }] })).toEqual([]);
  });
});

describe("codigoPuertaDe", () => {
  it("reconoce el mensaje del cartel", () => {
    expect(codigoPuertaDe("ENTRADA AB12CD34")).toBe("AB12CD34");
    expect(codigoPuertaDe("  entrada ab12cd34 ")).toBe("AB12CD34");
  });
  it("no confunde otros textos", () => {
    expect(codigoPuertaDe("quiero una entrada")).toBeNull();
    expect(codigoPuertaDe("ENTRADA")).toBeNull();
  });
});
