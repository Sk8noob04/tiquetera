-- Esquema inicial de la tiquetera.
-- Multi-evento: todo cuelga de `eventos`. Los clientes no tienen cuenta;
-- se identifican por su número de WhatsApp. El equipo usa Supabase Auth.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type rol_equipo as enum ('admin', 'vendedor', 'portero', 'promotor');
create type metodo_pago as enum ('yappy', 'efectivo', 'cortesia', 'paquete');
create type estado_orden as enum ('reservada', 'en_revision', 'confirmada', 'rechazada', 'vencida', 'anulada');
create type estado_entrada as enum ('reservada', 'en_revision', 'confirmada', 'rechazada', 'vencida', 'escaneada', 'anulada');
create type clase_entrada as enum ('pagada', 'puerta');
create type resultado_comprobante as enum ('aceptado', 'en_revision', 'rechazado');
create type tipo_cobro_puerta as enum ('efectivo', 'cortesia');

-- ---------------------------------------------------------------------------
-- Equipo
-- ---------------------------------------------------------------------------
create table perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null,
  rol rol_equipo not null,
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- Rol del usuario actual. security definer para que las políticas de RLS
-- puedan leer `perfiles` sin recursión.
create or replace function public.rol_actual()
returns rol_equipo
language sql
stable
security definer
set search_path = public
as $$
  select rol from perfiles where id = auth.uid() and activo
$$;

create or replace function public.es_rol(variadic roles rol_equipo[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.rol_actual() = any (roles), false)
$$;

-- ---------------------------------------------------------------------------
-- Eventos y catálogo
-- ---------------------------------------------------------------------------
create table eventos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  lugar text,
  inicia_en timestamptz not null,
  termina_en timestamptz not null,
  aforo integer check (aforo is null or aforo > 0),
  -- Código que va en el mensaje del QR del cartel de la puerta.
  codigo_puerta text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  precio_puerta_efectivo numeric(10, 2) check (precio_puerta_efectivo is null or precio_puerta_efectivo >= 0),
  -- Hasta cuándo se acepta efectivo / QR de puerta (por defecto, fin del evento).
  efectivo_hasta timestamptz,
  tope_cortesias_por_portero integer check (tope_cortesias_por_portero is null or tope_cortesias_por_portero >= 0),
  minutos_reserva integer not null default 10 check (minutos_reserva between 1 and 120),
  numero_yappy text not null,
  nombre_destinatario_yappy text not null,
  publicado boolean not null default false,
  creado_en timestamptz not null default now(),
  check (termina_en > inicia_en)
);

create table tipos_entrada (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references eventos (id) on delete cascade,
  nombre text not null,
  precio numeric(10, 2) not null check (precio >= 0),
  cupo integer check (cupo is null or cupo > 0),
  personas_por_entrada integer not null default 1 check (personas_por_entrada > 0),
  venta_desde timestamptz,
  venta_hasta timestamptz,
  orden integer not null default 0,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (evento_id, nombre)
);

create table codigos_descuento (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid references eventos (id) on delete cascade,
  codigo text not null,
  promotor_id uuid references perfiles (id),
  descuento_pct numeric(5, 2) check (descuento_pct is null or descuento_pct between 0 and 100),
  descuento_monto numeric(10, 2) check (descuento_monto is null or descuento_monto >= 0),
  usos_maximos integer check (usos_maximos is null or usos_maximos > 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (evento_id, codigo)
);

-- Paquetes (por ejemplo, 4 clases para estudiantes).
create table paquetes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  usos integer not null check (usos > 0),
  precio numeric(10, 2) not null check (precio >= 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- CRM
-- ---------------------------------------------------------------------------
create table clientes (
  id uuid primary key default gen_random_uuid(),
  telefono text not null unique check (telefono ~ '^\+?[0-9]{7,15}$'),
  nombre text,
  correo text,
  etiquetas text[] not null default '{}',
  notas text,
  bloqueado boolean not null default false,
  consentimiento_en timestamptz,
  creado_en timestamptz not null default now()
);

create table paquetes_cliente (
  id uuid primary key default gen_random_uuid(),
  paquete_id uuid not null references paquetes (id),
  cliente_id uuid not null references clientes (id),
  usos_restantes integer not null check (usos_restantes >= 0),
  token text not null unique,
  vence_en timestamptz,
  creado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Ventas
-- ---------------------------------------------------------------------------
create table ordenes (
  id uuid primary key default gen_random_uuid(),
  evento_id uuid not null references eventos (id),
  cliente_id uuid not null references clientes (id),
  metodo metodo_pago not null,
  -- Monto exacto a pagar, con centavos únicos por orden para Yappy.
  monto_esperado numeric(10, 2) not null check (monto_esperado >= 0),
  codigo_descuento_id uuid references codigos_descuento (id),
  estado estado_orden not null default 'reservada',
  vence_en timestamptz,
  creado_en timestamptz not null default now()
);

-- Dos órdenes Yappy abiertas del mismo evento no pueden pedir el mismo monto.
create unique index ordenes_monto_unico_abiertas
  on ordenes (evento_id, monto_esperado)
  where metodo = 'yappy' and estado in ('reservada', 'en_revision');

create table entradas (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid references ordenes (id),
  evento_id uuid not null references eventos (id),
  tipo_entrada_id uuid references tipos_entrada (id),
  paquete_cliente_id uuid references paquetes_cliente (id),
  clase clase_entrada not null default 'pagada',
  estado estado_entrada not null default 'reservada',
  -- Token firmado que va en el QR. Se guarda para poder anularlo.
  token text not null unique,
  escaneada_en timestamptz,
  escaneada_por uuid references perfiles (id),
  creado_en timestamptz not null default now()
);

create table comprobantes (
  id uuid primary key default gen_random_uuid(),
  orden_id uuid not null references ordenes (id),
  imagen_path text not null,
  imagen_sha256 text not null unique,
  transaccion_id text unique,
  monto_leido numeric(10, 2),
  fecha_leida timestamptz,
  destinatario_leido text,
  lectura_cruda jsonb,
  resultado resultado_comprobante not null,
  motivo text,
  revisado_por uuid references perfiles (id),
  revisado_en timestamptz,
  creado_en timestamptz not null default now()
);

-- Lo que pasa en la puerta con un QR de puerta: cortesía o efectivo y cuántos.
create table cobros_puerta (
  id uuid primary key default gen_random_uuid(),
  entrada_id uuid not null references entradas (id),
  evento_id uuid not null references eventos (id),
  tipo tipo_cobro_puerta not null,
  cantidad integer not null check (cantidad > 0),
  monto numeric(10, 2) not null check (monto >= 0),
  portero_id uuid not null references perfiles (id),
  dispositivo text,
  -- Hora real del escaneo (puede venir de un teléfono sin señal).
  escaneado_en timestamptz not null,
  sincronizado_en timestamptz not null default now(),
  -- Un QR de puerta solo se cobra una vez.
  unique (entrada_id),
  check (tipo = 'efectivo' or monto = 0)
);

-- Al registrar un cobro de puerta, el QR pasa a escaneado. El portero no puede
-- editar `entradas` directamente; este trigger lo hace por él.
create or replace function public.marcar_qr_puerta_escaneado()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  e entradas%rowtype;
begin
  select * into e from entradas where id = new.entrada_id for update;
  if e.clase <> 'puerta' then
    raise exception 'La entrada % no es un QR de puerta', new.entrada_id;
  end if;
  if e.evento_id <> new.evento_id then
    raise exception 'El QR no es de este evento';
  end if;
  if e.estado in ('escaneada', 'anulada', 'vencida') then
    raise exception 'El QR ya está %', e.estado;
  end if;
  update entradas
     set estado = 'escaneada', escaneada_en = new.escaneado_en, escaneada_por = new.portero_id
   where id = new.entrada_id;
  return new;
end;
$$;

create trigger cobros_puerta_marca_escaneado before insert on cobros_puerta
  for each row execute function marcar_qr_puerta_escaneado();

-- ---------------------------------------------------------------------------
-- Auditoría
-- ---------------------------------------------------------------------------
create table auditoria (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro_id text,
  accion text not null,
  actor uuid,
  antes jsonb,
  despues jsonb,
  creado_en timestamptz not null default now()
);

create or replace function public.registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into auditoria (tabla, registro_id, accion, actor, antes, despues)
  values (
    tg_table_name,
    coalesce((case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end) ->> 'id', null),
    lower(tg_op),
    auth.uid(),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger auditoria_eventos after insert or update or delete on eventos
  for each row execute function registrar_auditoria();
create trigger auditoria_tipos_entrada after insert or update or delete on tipos_entrada
  for each row execute function registrar_auditoria();
create trigger auditoria_codigos after insert or update or delete on codigos_descuento
  for each row execute function registrar_auditoria();
create trigger auditoria_entradas after update or delete on entradas
  for each row execute function registrar_auditoria();
create trigger auditoria_comprobantes after update on comprobantes
  for each row execute function registrar_auditoria();
create trigger auditoria_cobros_puerta after insert or update or delete on cobros_puerta
  for each row execute function registrar_auditoria();
create trigger auditoria_perfiles after insert or update or delete on perfiles
  for each row execute function registrar_auditoria();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- El bot y la lectura de comprobantes usan la service role (salta RLS).
-- Estas políticas son para el panel y la app de puerta.
-- ---------------------------------------------------------------------------
alter table perfiles enable row level security;
alter table eventos enable row level security;
alter table tipos_entrada enable row level security;
alter table codigos_descuento enable row level security;
alter table paquetes enable row level security;
alter table clientes enable row level security;
alter table paquetes_cliente enable row level security;
alter table ordenes enable row level security;
alter table entradas enable row level security;
alter table comprobantes enable row level security;
alter table cobros_puerta enable row level security;
alter table auditoria enable row level security;

-- perfiles
create policy perfiles_leer_propio on perfiles for select
  using (id = auth.uid() or es_rol('admin'));
create policy perfiles_admin on perfiles for all
  using (es_rol('admin')) with check (es_rol('admin'));

-- catálogo: todo el equipo lee, solo admin escribe
create policy eventos_leer on eventos for select
  using (es_rol('admin', 'vendedor', 'portero', 'promotor'));
create policy eventos_admin on eventos for all
  using (es_rol('admin')) with check (es_rol('admin'));

create policy tipos_leer on tipos_entrada for select
  using (es_rol('admin', 'vendedor', 'portero', 'promotor'));
create policy tipos_admin on tipos_entrada for all
  using (es_rol('admin')) with check (es_rol('admin'));

create policy codigos_leer on codigos_descuento for select
  using (es_rol('admin', 'vendedor') or promotor_id = auth.uid());
create policy codigos_admin on codigos_descuento for all
  using (es_rol('admin')) with check (es_rol('admin'));

create policy paquetes_leer on paquetes for select
  using (es_rol('admin', 'vendedor', 'portero', 'promotor'));
create policy paquetes_admin on paquetes for all
  using (es_rol('admin')) with check (es_rol('admin'));

-- CRM: admin y vendedor
create policy clientes_ventas on clientes for all
  using (es_rol('admin', 'vendedor')) with check (es_rol('admin', 'vendedor'));
create policy paquetes_cliente_ventas on paquetes_cliente for all
  using (es_rol('admin', 'vendedor')) with check (es_rol('admin', 'vendedor'));
create policy ordenes_ventas on ordenes for all
  using (es_rol('admin', 'vendedor')) with check (es_rol('admin', 'vendedor'));

-- entradas: ventas gestiona; portero lee para validar en la puerta
create policy entradas_ventas on entradas for all
  using (es_rol('admin', 'vendedor')) with check (es_rol('admin', 'vendedor'));
create policy entradas_portero_leer on entradas for select
  using (es_rol('portero'));

-- comprobantes: solo admin (revisión manual)
create policy comprobantes_admin on comprobantes for all
  using (es_rol('admin')) with check (es_rol('admin'));

-- cobros de puerta: el portero registra a su nombre y ve los suyos
create policy cobros_portero_insertar on cobros_puerta for insert
  with check (es_rol('portero', 'admin') and portero_id = auth.uid());
create policy cobros_leer on cobros_puerta for select
  using (es_rol('admin') or portero_id = auth.uid());

-- auditoría: solo lectura para admin
create policy auditoria_admin_leer on auditoria for select
  using (es_rol('admin'));

-- ---------------------------------------------------------------------------
-- Permisos del Data API
-- El proyecto no da acceso automático a tablas nuevas, así que se otorga aquí.
-- `anon` no recibe nada: los clientes de WhatsApp nunca hablan con la base.
-- `authenticated` (el equipo) queda limitado además por las políticas de RLS.
-- ---------------------------------------------------------------------------
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function public.rol_actual(), public.es_rol(rol_equipo[]) to authenticated;
revoke all on auditoria from authenticated;
grant select on auditoria to authenticated;

-- Recibos en Storage privado (solo service role y admin)
insert into storage.buckets (id, name, public)
values ('comprobantes', 'comprobantes', false)
on conflict (id) do nothing;

create policy comprobantes_storage_admin on storage.objects for select
  using (bucket_id = 'comprobantes' and es_rol('admin'));
