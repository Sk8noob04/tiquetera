"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function iniciarSesion(formData: FormData) {
  const correo = String(formData.get("correo") ?? "").trim();
  const clave = String(formData.get("clave") ?? "");
  const siguiente = String(formData.get("siguiente") ?? "/panel");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email: correo, password: clave });
  if (error) redirect("/login?error=credenciales");

  // Solo rutas internas, para no redirigir a otro sitio.
  redirect(siguiente.startsWith("/panel") ? siguiente : "/panel");
}

export async function cerrarSesion() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
