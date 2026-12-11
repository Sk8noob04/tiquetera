import Link from "next/link";
import { requerirPerfil } from "@/lib/auth";
import { cerrarSesion } from "@/app/login/actions";

// Rutas del equipo: dependen de la sesión en cada request.
export const instant = false;

export default async function PanelLayout({ children }: LayoutProps<"/panel">) {
  const perfil = await requerirPerfil();
  return (
    <div className="min-h-screen">
      <header className="flex items-center justify-between border-b px-6 py-3">
        <nav className="flex items-center gap-4 text-sm">
          <Link href="/panel" className="font-semibold">Tiquetera</Link>
          <Link href="/panel">Eventos</Link>
        </nav>
        <div className="flex items-center gap-3 text-sm">
          <span>{perfil.nombre} · {perfil.rol}</span>
          <form action={cerrarSesion}>
            <button className="underline">Salir</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-4xl p-6">{children}</main>
    </div>
  );
}
