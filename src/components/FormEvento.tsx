import { isoAInputPanama } from "@/lib/fechas";

type Evento = {
  nombre: string;
  lugar: string | null;
  inicia_en: string;
  termina_en: string;
  aforo: number | null;
  precio_puerta_efectivo: number | null;
  efectivo_hasta: string | null;
  tope_cortesias_por_portero: number | null;
  minutos_reserva: number;
  numero_yappy: string;
  nombre_destinatario_yappy: string;
};

function Campo(props: { label: string; ayuda?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="font-medium">{props.label}</span>
      {props.children}
      {props.ayuda && <span className="text-xs text-gray-500">{props.ayuda}</span>}
    </label>
  );
}

const input = "rounded border p-2";

export function FormEvento(props: {
  action: (formData: FormData) => Promise<void>;
  evento?: Evento;
  boton: string;
}) {
  const e = props.evento;
  return (
    <form action={props.action} className="grid gap-4 sm:grid-cols-2">
      <Campo label="Nombre">
        <input name="nombre" required defaultValue={e?.nombre} className={input} />
      </Campo>
      <Campo label="Lugar">
        <input name="lugar" defaultValue={e?.lugar ?? ""} className={input} />
      </Campo>
      <Campo label="Empieza (hora de Panamá)">
        <input name="inicia_en" type="datetime-local" required defaultValue={e ? isoAInputPanama(e.inicia_en) : ""} className={input} />
      </Campo>
      <Campo label="Termina (hora de Panamá)">
        <input name="termina_en" type="datetime-local" required defaultValue={e ? isoAInputPanama(e.termina_en) : ""} className={input} />
      </Campo>
      <Campo label="Aforo" ayuda="Vacío = sin límite">
        <input name="aforo" type="number" min={1} defaultValue={e?.aforo ?? ""} className={input} />
      </Campo>
      <Campo label="Precio en efectivo en la puerta (USD)">
        <input name="precio_puerta_efectivo" type="number" step="0.01" min={0} defaultValue={e?.precio_puerta_efectivo ?? ""} className={input} />
      </Campo>
      <Campo label="Efectivo en puerta hasta" ayuda="Vacío = hasta que termine el evento">
        <input name="efectivo_hasta" type="datetime-local" defaultValue={e?.efectivo_hasta ? isoAInputPanama(e.efectivo_hasta) : ""} className={input} />
      </Campo>
      <Campo label="Tope de cortesías por portero" ayuda="Vacío = sin tope">
        <input name="tope_cortesias_por_portero" type="number" min={0} defaultValue={e?.tope_cortesias_por_portero ?? ""} className={input} />
      </Campo>
      <Campo label="Minutos para pagar una reserva">
        <input name="minutos_reserva" type="number" min={1} max={120} defaultValue={e?.minutos_reserva ?? 10} className={input} />
      </Campo>
      <Campo label="Número Yappy que recibe">
        <input name="numero_yappy" required defaultValue={e?.numero_yappy} className={input} />
      </Campo>
      <Campo label="Nombre del destinatario en el recibo" ayuda="Tal como aparece en el comprobante de Yappy">
        <input name="nombre_destinatario_yappy" required defaultValue={e?.nombre_destinatario_yappy} className={input} />
      </Campo>
      <div className="sm:col-span-2">
        <button className="rounded bg-black px-4 py-2 font-medium text-white">{props.boton}</button>
      </div>
    </form>
  );
}
