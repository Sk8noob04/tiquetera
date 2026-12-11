/** Mensaje que el QR del cartel escribe en WhatsApp. El bot lo reconoce. */
export function mensajePuerta(codigoPuerta: string): string {
  return `ENTRADA ${codigoPuerta}`;
}

/** Enlace wa.me que va dentro del QR del cartel de la puerta. */
export function enlacePuerta(numero: string, codigoPuerta: string): string {
  return `https://wa.me/${numero}?text=${encodeURIComponent(mensajePuerta(codigoPuerta))}`;
}
