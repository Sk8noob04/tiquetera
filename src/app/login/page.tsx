import { iniciarSesion } from "./actions";

// Rutas del equipo: dependen de la sesión en cada request.
export const instant = false;

const ERRORES: Record<string, string> = {
  credenciales: "Correo o contraseña incorrectos.",
  "sin-acceso": "Tu usuario no tiene acceso al panel. Pídele a un admin que te active.",
};

export default async function LoginPage(props: PageProps<"/login">) {
  const sp = await props.searchParams;
  const error = typeof sp.error === "string" ? ERRORES[sp.error] : undefined;
  const siguiente = typeof sp.siguiente === "string" ? sp.siguiente : "/panel";

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center gap-6 p-6">
      <h1 className="text-2xl font-semibold">Tiquetera · Equipo</h1>
      {error && <p className="rounded bg-red-100 p-3 text-sm text-red-800">{error}</p>}
      <form action={iniciarSesion} className="flex flex-col gap-3">
        <input type="hidden" name="siguiente" value={siguiente} />
        <label className="flex flex-col gap-1 text-sm">
          Correo
          <input name="correo" type="email" required className="rounded border p-2" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Contraseña
          <input name="clave" type="password" required className="rounded border p-2" />
        </label>
        <button className="rounded bg-black p-2 font-medium text-white">Entrar</button>
      </form>
    </main>
  );
}
