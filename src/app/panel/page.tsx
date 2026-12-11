import Link from "next/link";
import { requerirPerfil } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatoPanama } from "@/lib/fechas";

export default async function PanelPage() {
  const perfil = await requerirPerfil();
  const supabase = await createClient();
  const { data: eventos, error } = await supabase
    .from("eventos")
    .select("id, nombre, lugar, inicia_en, publicado")
    .order("inicia_en", { ascending: false });

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Eventos</h1>
        {perfil.rol === "admin" && (
          <Link href="/panel/eventos/nuevo" className="rounded bg-black px-3 py-2 text-sm text-white">
            Nuevo evento
          </Link>
        )}
      </div>
      {error && <p className="text-red-700">{error.message}</p>}
      {eventos?.length === 0 && <p className="text-gray-600">Todavía no hay eventos.</p>}
      <ul className="divide-y rounded border">
        {eventos?.map((e) => (
          <li key={e.id}>
            <Link href={`/panel/eventos/${e.id}`} className="flex justify-between p-3 hover:bg-gray-50">
              <span>
                <span className="font-medium">{e.nombre}</span>
                {e.lugar && <span className="text-gray-500"> · {e.lugar}</span>}
              </span>
              <span className="text-sm text-gray-600">
                {formatoPanama(e.inicia_en)} · {e.publicado ? "Publicado" : "Borrador"}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
