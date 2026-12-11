-- Fase 2: estado de las conversaciones del bot y reservas atómicas.

-- Una fila por número de WhatsApp: en qué paso va y qué eligió.
create table conversaciones (
  telefono text primary key,
  cliente_id uuid references clientes (id),
  paso text not null default 'inicio',
  datos jsonb not null default '{}',
  -- true = una persona del equipo atiende; el bot no responde.
  con_humano boolean not null default false,
  actualizado_en timestamptz not null default now()
);

-- Meta reintenta webhooks: guardamos los IDs para no procesar dos veces.
create table mensajes_recibidos (
  wamid text primary key,
  telefono text not null,
  tipo text not null,
  cuerpo jsonb not null,
  recibido_en timestamptz not null default now()
);

alter table conversaciones enable row level security;
alter table mensajes_recibidos enable row level security;

create policy conversaciones_ventas on conversaciones for all
  using (es_rol('admin', 'vendedor')) with check (es_rol('admin', 'vendedor'));
create policy mensajes_ventas_leer on mensajes_recibidos for select
  using (es_rol('admin', 'vendedor'));

grant select, insert, update, delete on conversaciones to authenticated;
grant select on mensajes_recibidos to authenticated;
grant all on conversaciones, mensajes_recibidos to service_role;

-- ---------------------------------------------------------------------------
-- Vence las reservas Yappy que pasaron su tiempo y libera sus entradas.
-- ---------------------------------------------------------------------------
create or replace function public.vencer_reservas()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  with vencidas as (
    update ordenes
       set estado = 'vencida'
     where estado = 'reservada'
       and vence_en is not null
       and vence_en < now()
    returning id
  )
  update entradas e
     set estado = 'vencida'
    from vencidas v
   where e.orden_id = v.id and e.estado = 'reservada';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Crea una reserva Yappy: valida venta, cupo y aforo con bloqueo, y asigna
-- un monto con centavos únicos entre las órdenes abiertas del evento.
-- Devuelve la orden con su monto y vencimiento.
-- ---------------------------------------------------------------------------
create or replace function public.crear_reserva_yappy(
  p_tipo_entrada_id uuid,
  p_cliente_id uuid,
  p_cantidad integer
)
returns table (orden_id uuid, monto numeric, vence_en timestamptz)
language plpgsql
security definer
set search_path = public
as $$
declare
  t tipos_entrada%rowtype;
  ev eventos%rowtype;
  usados integer;
  ocupados_evento integer;
  base numeric(10, 2);
  centavos integer;
  nueva_orden uuid;
  vence timestamptz;
  i integer;
begin
  if p_cantidad < 1 or p_cantidad > 10 then
    raise exception 'CANTIDAD_INVALIDA';
  end if;

  perform vencer_reservas();

  select * into t from tipos_entrada where id = p_tipo_entrada_id for update;
  if not found or not t.activo then raise exception 'TIPO_NO_DISPONIBLE'; end if;

  select * into ev from eventos where id = t.evento_id for update;
  if not ev.publicado then raise exception 'EVENTO_NO_PUBLICADO'; end if;
  if (t.venta_desde is not null and now() < t.venta_desde)
     or (t.venta_hasta is not null and now() > t.venta_hasta)
     or now() > ev.termina_en then
    raise exception 'FUERA_DE_VENTA';
  end if;

  if t.cupo is not null then
    select count(*) into usados from entradas
     where tipo_entrada_id = t.id
       and estado in ('reservada', 'en_revision', 'confirmada', 'escaneada');
    if usados + p_cantidad > t.cupo then raise exception 'SIN_CUPO'; end if;
  end if;

  if ev.aforo is not null then
    select coalesce(sum(coalesce(te.personas_por_entrada, 1)), 0) into ocupados_evento
      from entradas e left join tipos_entrada te on te.id = e.tipo_entrada_id
     where e.evento_id = ev.id
       and e.estado in ('reservada', 'en_revision', 'confirmada', 'escaneada');
    if ocupados_evento + p_cantidad * t.personas_por_entrada > ev.aforo then
      raise exception 'SIN_AFORO';
    end if;
  end if;

  base := t.precio * p_cantidad;

  -- Primer valor de centavos (1..99) que ninguna orden abierta del evento use.
  select c into centavos
    from generate_series(1, 99) as c
   where not exists (
     select 1 from ordenes o
      where o.evento_id = ev.id
        and o.metodo = 'yappy'
        and o.estado in ('reservada', 'en_revision')
        and o.monto_esperado = base + c / 100.0
   )
   order by c
   limit 1;
  if centavos is null then raise exception 'SIN_MONTOS_LIBRES'; end if;

  vence := now() + make_interval(mins => ev.minutos_reserva);

  insert into ordenes (evento_id, cliente_id, metodo, monto_esperado, estado, vence_en)
  values (ev.id, p_cliente_id, 'yappy', base + centavos / 100.0, 'reservada', vence)
  returning id into nueva_orden;

  for i in 1..p_cantidad loop
    insert into entradas (orden_id, evento_id, tipo_entrada_id, clase, estado, token)
    values (nueva_orden, ev.id, t.id, 'pagada', 'reservada', 'pendiente-' || gen_random_uuid());
  end loop;

  return query select nueva_orden, (base + centavos / 100.0)::numeric(10, 2), vence;
end;
$$;

-- Solo el servidor (service role) reserva.
revoke all on function public.crear_reserva_yappy(uuid, uuid, integer) from public, authenticated;
revoke all on function public.vencer_reservas() from public, authenticated;
grant execute on function public.crear_reserva_yappy(uuid, uuid, integer) to service_role;
grant execute on function public.vencer_reservas() to service_role;
