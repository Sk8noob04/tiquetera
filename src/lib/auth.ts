import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Rol = "admin" | "vendedor" | "portero" | "promotor";

export type Perfil = { id: string; nombre: string; rol: Rol };

/** Devuelve el perfil del equipo o manda al login. */
export async function requerirPerfil(roles?: Rol[]): Promise<Perfil> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) redirect("/login");

  const { data: perfil } = await supabase
    .from("perfiles")
    .select("id, nombre, rol, activo")
    .eq("id", userId)
    .single();

  if (!perfil || !perfil.activo) redirect("/login?error=sin-acceso");
  if (roles && !roles.includes(perfil.rol as Rol)) {
    throw new Error("No tienes permiso para esta acción");
  }
  return { id: perfil.id, nombre: perfil.nombre, rol: perfil.rol as Rol };
}
