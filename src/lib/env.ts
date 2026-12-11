import "server-only";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Falta la variable de entorno ${name}`);
  return value;
}

export const env = {
  supabaseUrl: () => required("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  /** Número del bot en formato internacional sin "+", p. ej. 5076XXXXXXX. */
  whatsappNumero: () => process.env.WHATSAPP_NUMERO ?? "",
  whatsappPhoneNumberId: () => required("WHATSAPP_PHONE_NUMBER_ID"),
  whatsappAccessToken: () => required("WHATSAPP_ACCESS_TOKEN"),
  whatsappAppSecret: () => required("WHATSAPP_APP_SECRET"),
  whatsappVerifyToken: () => required("WHATSAPP_VERIFY_TOKEN"),
  whatsappApiVersion: () => process.env.WHATSAPP_API_VERSION ?? "v26.0",
  qrPrivateKey: () => required("QR_PRIVATE_KEY"),
  qrPublicKey: () => required("NEXT_PUBLIC_QR_PUBLIC_KEY"),
};
