import { requerirPerfil } from "@/lib/auth";
import { FormEvento } from "@/components/FormEvento";
import { crearEvento } from "../actions";

export default async function NuevoEventoPage(props: PageProps<"/panel/eventos/nuevo">) {
  await requerirPerfil(["admin"]);
  const sp = await props.searchParams;
  const error = typeof sp.error === "string" ? sp.error : undefined;
  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">Nuevo evento</h1>
      {error && <p className="rounded bg-red-100 p-3 text-sm text-red-800">{error}</p>}
      <FormEvento action={crearEvento} boton="Crear evento" />
    </section>
  );
}
