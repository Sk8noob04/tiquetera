// Panamá está en UTC-5 todo el año (sin horario de verano).
const OFFSET = "-05:00";

/** "2026-12-12T21:00" (input datetime-local, hora de Panamá) → ISO UTC. */
export function panamaAIso(valor: string): string {
  const fecha = new Date(`${valor}:00${OFFSET}`);
  if (Number.isNaN(fecha.getTime())) throw new Error(`Fecha inválida: ${valor}`);
  return fecha.toISOString();
}

/** ISO → texto legible en hora de Panamá. */
export function formatoPanama(iso: string): string {
  return new Intl.DateTimeFormat("es-PA", {
    timeZone: "America/Panama",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

/** ISO → valor para un input datetime-local en hora de Panamá. */
export function isoAInputPanama(iso: string): string {
  const d = new Date(new Date(iso).getTime() - 5 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}
