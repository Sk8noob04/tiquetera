import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { requerirPerfil } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { formatoPanama } from "@/lib/fechas";
import { enlacePuerta, mensajePuerta } from "@/lib/whatsapp-link";
import { FormEvento } from "@/components/FormEvento";
import {
  actualizarEvento,
  cambiarPublicado,
  cambiarTipoActivo,
  crearTipoEntrada,
  rotarCodigoPuerta,
} from "../actions";

const input = "rounded border p-2";

export default async function EventoPage(props: PageProps<"/panel/eventos/[id]">) {
  const perfil = await requerirPerfil();
  const { id } = await props.params;
  const sp = await props.searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  const esAdmin = perfil.rol === "admin";

  const supabase = await createClient();
  const { data: evento } = await supabase.from("eventos").select("*").eq("id", id).single();
  if (!evento) notFound();

  const { data: tipos } = await supabase
    .from("tipos_entrada")
    .select("*")
    .eq("evento_id", id)
    .order("orden")
    .order("creado_en");

  const numero = env.whatsappNumero();
  const enlace = numero ? enlacePuerta(numero, evento.codigo_puerta) : null;
  const qrSvg = enlace ? await QRCode.toString(enlace, { type: "svg", margin: 1, width: 240 }) : null;

  return (
    <section className="flex flex-col gap-8">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">{evento.nombre}</h1>
          <p className="text-sm text-gray-600">
            {formatoPanama(evento.inicia_en)} a {formatoPanama(evento.termina_en)}
            {evento.lugar && ` · ${evento.lugar}`}
          </p>
        </div>
        {esAdmin && (
          <form action={cambiarPublicado.bind(null, id, !evento.publicado)}>
            <button className="rounded border px-3 py-2 text-sm">
              {evento.publicado ? "Pasar a borrador" : "Publicar"}
            </button>
          </form>
        )}
      </div>

      {error && <p className="rounded bg-red-100 p-3 text-sm text-red-800">{error}</p>}
      {sp.ok === "guardado" && <p className="rounded bg-green-100 p-3 text-sm text-green-800">Cambios guardados.</p>}

      <div className="flex flex-col gap-3 rounded border p-4">
        <h2 className="font-semibold">QR del cartel de la puerta</h2>
        <p className="text-sm text-gray-600">
          Al escanearlo se abre WhatsApp con el mensaje <code>{mensajePuerta(evento.codigo_puerta)}</code>.
          El bot lo reconoce como este evento.
        </p>
        {qrSvg ? (
          <div className="w-60" dangerouslySetInnerHTML={{ __html: qrSvg }} />
        ) : (
          <p className="text-sm text-amber-700">Falta configurar WHATSAPP_NUMERO para generar el QR.</p>
        )}
        {esAdmin && (
          <form action={rotarCodigoPuerta.bind(null, id)}>
            <button className="text-sm underline">Cambiar código (invalida el QR anterior)</button>
          </form>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="font-semibold">Tipos de entrada</h2>
        <table className="w-full text-left text-sm">
          <thead className="border-b">
            <tr>
              <th className="py-2">Nombre</th>
              <th>Precio</th>
              <th>Cupo</th>
              <th>Personas</th>
              <th>Venta</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y">
            {tipos?.map((t) => (
              <tr key={t.id} className={t.activo ? "" : "text-gray-400"}>
                <td className="py-2">{t.nombre}</td>
                <td>${Number(t.precio).toFixed(2)}</td>
                <td>{t.cupo ?? "Sin límite"}</td>
                <td>{t.personas_por_entrada}</td>
                <td>
                  {t.venta_desde ? formatoPanama(t.venta_desde) : "Ya"} a{" "}
                  {t.venta_hasta ? formatoPanama(t.venta_hasta) : "fin"}
                </td>
                <td>
                  {esAdmin && (
                    <form action={cambiarTipoActivo.bind(null, id, t.id, !t.activo)}>
                      <button className="underline">{t.activo ? "Pausar" : "Activar"}</button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {esAdmin && (
          <form action={crearTipoEntrada.bind(null, id)} className="grid gap-2 rounded border p-3 sm:grid-cols-3">
            <input name="nombre" placeholder="Nombre (General, VIP, Pareja...)" required className={input} />
            <input name="precio" type="number" step="0.01" min={0} placeholder="Precio USD" required className={input} />
            <input name="cupo" type="number" min={1} placeholder="Cupo (vacío = sin límite)" className={input} />
            <input name="personas_por_entrada" type="number" min={1} defaultValue={1} title="Personas por entrada" className={input} />
            <input name="venta_desde" type="datetime-local" title="Venta desde" className={input} />
            <input name="venta_hasta" type="datetime-local" title="Venta hasta" className={input} />
            <button className="rounded bg-black px-3 py-2 text-white sm:col-span-3">Agregar tipo de entrada</button>
          </form>
        )}
      </div>

      {esAdmin && (
        <div className="flex flex-col gap-3">
          <h2 className="font-semibold">Configuración del evento</h2>
          <FormEvento action={actualizarEvento.bind(null, id)} evento={evento} boton="Guardar cambios" />
        </div>
      )}
    </section>
  );
}
