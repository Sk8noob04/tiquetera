# Tiquetera

Tiquetera multi-evento que vende por WhatsApp, cobra con Yappy (validando el
recibo con IA) o en efectivo en la puerta, y entrega entradas con QR.
Plan completo: ver el documento "Tiquetera Bachata Panamá: cuestionario y plan".

Stack: Next.js 16 (App Router) en Vercel + Supabase (Postgres, Auth, Storage).

## Estado

- [x] Fase 1: esquema, roles con RLS, login del equipo, panel de eventos y tipos de entrada, QR del cartel
- [x] Fase 2: bot de WhatsApp (Cloud API): compra, reserva con centavos únicos, recibo, cartel de puerta, paso a humano
- [ ] Fase 3: lectura de recibos Yappy con IA y revisión manual
- [ ] Fase 4: app de puerta (PWA offline, cortesía / efectivo + cantidad)
- [ ] Fase 5: CRM, paquetes y reportes

## Puesta en marcha

1. Crea un proyecto en Supabase (región East US, Data API activo, **sin** "Grant API access to new tables automatically": la migración otorga los permisos) y aplica la migración:
   ```bash
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
2. Copia `.env.example` a `.env.local` y llena las variables.
3. Crea tu usuario en Supabase Auth (Authentication → Users → Add user) y
   dale rol de admin desde el SQL editor:
   ```sql
   insert into perfiles (id, nombre, rol)
   values ('<uuid del usuario>', 'Dany', 'admin');
   ```
4. `npm install && npm run dev` y entra a http://localhost:3000/login.

## Bot de WhatsApp

1. En [developers.facebook.com](https://developers.facebook.com) crea una app tipo Business con el producto WhatsApp y registra el número nuevo.
2. Crea un System User en el Business Manager con permiso `whatsapp_business_messaging` y genera un token permanente.
3. Llena las variables `WHATSAPP_*` de `.env.example` y genera las llaves de los QR con `npm run claves-qr`.
4. Despliega en Vercel y en Meta configura el webhook:
   - URL: `https://TU-DOMINIO/api/whatsapp/webhook`
   - Verify token: el mismo valor de `WHATSAPP_VERIFY_TOKEN`
   - Suscríbete al campo `messages`.

Flujo: *hola* muestra las entradas → tipo → cantidad → nombre → reserva con monto exacto (centavos únicos) por los minutos que configures → el cliente manda la captura del Yappy. El mensaje `ENTRADA <código>` del cartel ofrece Yappy o efectivo; efectivo manda un QR de puerta firmado. *humano* pasa la conversación a una persona y *menu* la regresa al bot.

## Pruebas

```bash
npm test
```

## Roles

| Rol | Puede |
| --- | --- |
| admin | Todo: eventos, precios, cortesías, revisión de recibos, auditoría |
| vendedor | Clientes, órdenes y entradas |
| portero | Ver entradas y registrar cobros de puerta a su nombre |
| promotor | Ver eventos y sus propios códigos de descuento |

Las reglas viven en la base (Row Level Security), no solo en la interfaz.
El bot de WhatsApp usa la service role en el servidor.
