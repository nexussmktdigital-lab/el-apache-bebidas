-- =====================================================================
-- Caja diaria (pedido del cliente, 15/12/2026).
--
-- Se abre con el efectivo que hay y se cierra contando lo que quedó. El
-- sistema calcula cuánto tendría que haber y guarda la diferencia.
--
-- caja_movimientos es un libro: cada venta, anulación, corrección de forma de
-- pago, cobro y gasto deja solo su renglón, en la caja que está abierta en ese
-- momento. No se modifica ni se borra.
-- Sin caja abierta se puede vender y cobrar igual: el renglón queda sin caja y
-- se tiene en cuenta para proponer el efectivo de la próxima apertura.
--
-- Permisos: superusuario y administración abren, cierran, cargan movimientos y
-- ven el historial. Ventas y cobros solo ve la caja que está abierta.
-- =====================================================================

create type public.origen_caja as enum ('venta', 'correccion', 'anulacion', 'cobro', 'gasto', 'gasto_anulado', 'entrada', 'salida');

create table public.cajas (
  id                uuid primary key default gen_random_uuid(),
  dia               date not null default public.hoy_ar(),
  efectivo_inicial  bigint not null check (efectivo_inicial >= 0),
  abierta_en        timestamptz not null default clock_timestamp(),
  abierta_por       uuid,
  efectivo_esperado bigint,
  efectivo_contado  bigint check (efectivo_contado >= 0),
  diferencia        bigint generated always as (efectivo_contado - efectivo_esperado) stored,
  nota_cierre       text not null default '',
  cerrada_en        timestamptz,
  cerrada_por       uuid,
  constraint cajas_cierre_completo check ((cerrada_en is null) = (efectivo_contado is null) and (cerrada_en is null) = (efectivo_esperado is null))
);
create unique index cajas_una_abierta on public.cajas ((true)) where cerrada_en is null;
create index cajas_abierta_en_idx on public.cajas (abierta_en desc);
comment on table public.cajas is 'Caja diaria. Una sola abierta a la vez; cerrada no se modifica.';

create table public.caja_movimientos (
  id               bigint generated always as identity primary key,
  caja_id          uuid references public.cajas (id),
  fecha            timestamptz not null default clock_timestamp(),
  origen           public.origen_caja not null,
  medio            public.forma_pago not null,
  importe          bigint not null check (importe <> 0),  -- positivo: entra; negativo: sale
  venta_id         uuid references public.ventas (id),
  gasto_id         uuid references public.gastos (id),
  cc_movimiento_id bigint references public.cc_movimientos (id),
  motivo           text not null default '',
  usuario_id       uuid default auth.uid(),
  constraint caja_a_mano_completo check (origen not in ('entrada', 'salida') or (medio = 'efectivo' and caja_id is not null and trim(motivo) <> ''))
);
create index caja_movimientos_caja_idx on public.caja_movimientos (caja_id, id);
create index caja_movimientos_venta_idx on public.caja_movimientos (venta_id);
create index caja_movimientos_gasto_idx on public.caja_movimientos (gasto_id);
comment on column public.caja_movimientos.caja_id is 'Nulo: no había ninguna caja abierta.';

create or replace function public.tg_caja_proteger()
returns trigger
language plpgsql
as $$
begin
  if tg_table_name = 'caja_movimientos' then
    raise exception 'Los movimientos de caja no se modifican ni se borran: cargá el movimiento contrario.' using errcode = 'check_violation';
  end if;
  if tg_op = 'DELETE' or old.cerrada_en is not null then
    raise exception 'Una caja cerrada no se modifica.' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger caja_movimientos_inmutables before update or delete on public.caja_movimientos for each row execute function public.tg_caja_proteger();
create trigger cajas_proteger before update or delete on public.cajas for each row execute function public.tg_caja_proteger();
create trigger caja_movimientos_mayusculas before insert on public.caja_movimientos for each row execute function public.tg_mayusculas('motivo');
create trigger cajas_auditoria after insert or update on public.cajas for each row execute function public.tg_auditar();

-- ---------------------------------------------------------------------
-- Uso interno
-- ---------------------------------------------------------------------

-- Caja abierta, o nulo. La deja tomada hasta el final de la transacción: un cierre
-- simultáneo espera, así ninguna venta queda fuera de la cuenta del cierre.
create or replace function public.caja_tomar()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.cajas where cerrada_en is null for share;
  return v_id;
end
$$;

-- ¿La venta o el gasto se anotó en la caja actual? (o, si no hay caja, después del último cierre)
create or replace function public.caja_es_de_esta(p_caja uuid, p_venta uuid, p_gasto uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.caja_movimientos m
     where (m.venta_id = p_venta or m.gasto_id = p_gasto)
       and m.origen in ('venta', 'gasto')
       and m.caja_id is not distinct from p_caja
       and (p_caja is not null or m.fecha > coalesce((select max(cerrada_en) from public.cajas), '-infinity'))
  )
$$;

-- Ventas: al confirmar, al anular y al corregir la forma de pago.
create or replace function public.tg_caja_venta()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caja uuid;
  v_origen public.origen_caja := 'venta';
  v_forma_antes public.forma_pago := new.forma_pago;
  v_antes bigint := 0;
  v_ahora bigint := case when new.estado = 'confirmada' then new.total else 0 end;
begin
  if tg_op = 'UPDATE' then
    v_forma_antes := old.forma_pago;
    v_antes := case when old.estado = 'confirmada' then old.total else 0 end;
    if old.estado = 'confirmada' and new.estado = 'anulada' then
      v_origen := 'anulacion';
    elsif old.forma_pago is distinct from new.forma_pago then
      v_origen := 'correccion';
    end if;
  end if;
  if v_antes = v_ahora and v_forma_antes = new.forma_pago then
    return null;
  end if;

  v_caja := public.caja_tomar();
  -- De una venta de otra caja, solo la devolución de efectivo mueve la caja de hoy.
  -- Corregir la forma de pago de una venta vieja no mueve plata.
  if v_origen <> 'venta' and not public.caja_es_de_esta(v_caja, new.id, null)
     and not (v_origen = 'anulacion' and v_forma_antes = 'efectivo') then
    return null;
  end if;

  if v_forma_antes = new.forma_pago then
    insert into public.caja_movimientos (caja_id, origen, medio, importe, venta_id)
    values (v_caja, v_origen, new.forma_pago, v_ahora - v_antes, new.id);
  else
    insert into public.caja_movimientos (caja_id, origen, medio, importe, venta_id)
    select v_caja, v_origen, x.medio, x.importe, new.id
      from (values (v_forma_antes, -v_antes), (new.forma_pago, v_ahora)) as x (medio, importe)
     where x.importe <> 0;
  end if;
  return null;
end
$$;
create trigger ventas_caja after insert or update on public.ventas for each row execute function public.tg_caja_venta();

-- Cobros de cuenta corriente.
create or replace function public.tg_caja_cobro()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.caja_movimientos (caja_id, origen, medio, importe, cc_movimiento_id)
  values (public.caja_tomar(), 'cobro', new.medio_pago, -new.importe, new.id);
  return null;
end
$$;
create trigger cc_movimientos_caja after insert on public.cc_movimientos for each row when (new.tipo = 'pago') execute function public.tg_caja_cobro();

-- Gastos en efectivo. Uno con fecha anterior a la apertura no sale de esta caja.
create or replace function public.tg_caja_gasto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caja uuid := public.caja_tomar();
begin
  if tg_op = 'INSERT' then
    if not new.anulado and new.fecha >= coalesce((select public.fecha_ar(abierta_en) from public.cajas where id = v_caja), public.hoy_ar()) then
      insert into public.caja_movimientos (caja_id, origen, medio, importe, gasto_id) values (v_caja, 'gasto', 'efectivo', -new.monto, new.id);
    end if;
  elsif new.anulado and not old.anulado and public.caja_es_de_esta(v_caja, null, new.id) then
    insert into public.caja_movimientos (caja_id, origen, medio, importe, gasto_id) values (v_caja, 'gasto_anulado', 'efectivo', new.monto, new.id);
  end if;
  return null;
end
$$;
create trigger gastos_caja after insert or update on public.gastos for each row when (new.medio_pago = 'efectivo') execute function public.tg_caja_gasto();

-- ---------------------------------------------------------------------
-- Abrir, mover y cerrar
-- ---------------------------------------------------------------------
create or replace function public.abrir_caja(p_efectivo_inicial bigint)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para abrir la caja.' using errcode = 'insufficient_privilege';
  end if;
  if p_efectivo_inicial is null or p_efectivo_inicial < 0 then
    raise exception 'Indicá con cuánto efectivo abre la caja (puede ser cero).' using errcode = 'check_violation';
  end if;
  insert into public.cajas (efectivo_inicial, abierta_por) values (p_efectivo_inicial, auth.uid()) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Ya hay una caja abierta: cerrala antes de abrir otra.' using errcode = 'check_violation';
end
$$;

-- Plata que entra o sale a mano (cambio, retiro, pago a un proveedor). Siempre con motivo.
create or replace function public.movimiento_caja(p_tipo text, p_monto bigint, p_motivo text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caja uuid;
  v_id bigint;
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para cargar movimientos de caja.' using errcode = 'insufficient_privilege';
  end if;
  if p_tipo is null or p_tipo not in ('entrada', 'salida') then
    raise exception 'Indicá si la plata entra o sale.' using errcode = 'check_violation';
  end if;
  if p_monto is null or p_monto <= 0 then
    raise exception 'El monto tiene que ser mayor a cero.' using errcode = 'check_violation';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Indicá el motivo.' using errcode = 'check_violation';
  end if;
  v_caja := public.caja_tomar();
  if v_caja is null then
    raise exception 'No hay ninguna caja abierta.' using errcode = 'check_violation';
  end if;
  insert into public.caja_movimientos (caja_id, origen, medio, importe, motivo)
  values (v_caja, p_tipo::public.origen_caja, 'efectivo', case when p_tipo = 'entrada' then p_monto else -p_monto end, trim(p_motivo))
  returning id into v_id;
  return v_id;
end
$$;

-- Devuelve la diferencia: positiva sobra, negativa falta.
create or replace function public.cerrar_caja(p_caja_id uuid, p_efectivo_contado bigint, p_nota text default '')
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.cajas%rowtype;
  v_esperado bigint;
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para cerrar la caja.' using errcode = 'insufficient_privilege';
  end if;
  if p_efectivo_contado is null or p_efectivo_contado < 0 then
    raise exception 'Escribí cuánto efectivo contaste.' using errcode = 'check_violation';
  end if;
  select * into v from public.cajas where id = p_caja_id for update;
  if v.id is null then
    raise exception 'La caja no existe.' using errcode = 'no_data_found';
  end if;
  if v.cerrada_en is not null then
    raise exception 'Esa caja ya está cerrada.' using errcode = 'check_violation';
  end if;
  select v.efectivo_inicial + coalesce(sum(importe), 0) into v_esperado
    from public.caja_movimientos where caja_id = v.id and medio = 'efectivo';
  if p_efectivo_contado <> v_esperado and coalesce(trim(p_nota), '') = '' then
    raise exception 'El efectivo contado no coincide con el que tendría que haber: escribí una nota.' using errcode = 'check_violation';
  end if;
  update public.cajas
     set efectivo_esperado = v_esperado, efectivo_contado = p_efectivo_contado, nota_cierre = public.mayus(coalesce(trim(p_nota), '')),
         cerrada_en = clock_timestamp(), cerrada_por = auth.uid()
   where id = v.id;
  return p_efectivo_contado - v_esperado;
end
$$;

revoke all on function public.caja_tomar() from public, anon, authenticated;
revoke all on function public.caja_es_de_esta(uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.abrir_caja(bigint) from public, anon;
revoke all on function public.movimiento_caja(text, bigint, text) from public, anon;
revoke all on function public.cerrar_caja(uuid, bigint, text) from public, anon;
grant execute on function public.abrir_caja(bigint) to authenticated;
grant execute on function public.movimiento_caja(text, bigint, text) to authenticated;
grant execute on function public.cerrar_caja(uuid, bigint, text) to authenticated;

-- ---------------------------------------------------------------------
-- Vistas
-- ---------------------------------------------------------------------

-- Cada caja con sus totales. esperado es el del momento, o el que quedó guardado al cerrar.
create or replace view public.v_cajas
with (security_invoker = true)
as
select
  c.id, c.dia, c.efectivo_inicial, c.abierta_en, ua.nombre as abierta_por_nombre,
  c.cerrada_en, uc.nombre as cerrada_por_nombre, c.efectivo_contado, c.diferencia, c.nota_cierre,
  coalesce(c.efectivo_esperado, c.efectivo_inicial + t.efectivo)::bigint as esperado,
  t.ventas, t.devoluciones, t.cobros, t.gastos, t.entradas, t.salidas,
  t.ventas_transferencia, t.cobros_transferencia, t.ventas_cuenta_corriente
from public.cajas c
left join public.perfiles ua on ua.id = c.abierta_por
left join public.perfiles uc on uc.id = c.cerrada_por
left join lateral (
  select
    coalesce(sum(m.importe) filter (where m.medio = 'efectivo'), 0)::bigint as efectivo,
    coalesce(sum(m.importe) filter (where m.medio = 'efectivo' and m.origen in ('venta', 'correccion')), 0)::bigint as ventas,
    coalesce(sum(m.importe) filter (where m.medio = 'efectivo' and m.origen = 'anulacion'), 0)::bigint as devoluciones,
    coalesce(sum(m.importe) filter (where m.medio = 'efectivo' and m.origen = 'cobro'), 0)::bigint as cobros,
    coalesce(sum(m.importe) filter (where m.origen in ('gasto', 'gasto_anulado')), 0)::bigint as gastos,
    coalesce(sum(m.importe) filter (where m.origen = 'entrada'), 0)::bigint as entradas,
    coalesce(sum(m.importe) filter (where m.origen = 'salida'), 0)::bigint as salidas,
    coalesce(sum(m.importe) filter (where m.medio = 'transferencia' and m.origen <> 'cobro'), 0)::bigint as ventas_transferencia,
    coalesce(sum(m.importe) filter (where m.medio = 'transferencia' and m.origen = 'cobro'), 0)::bigint as cobros_transferencia,
    coalesce(sum(m.importe) filter (where m.medio = 'cuenta_corriente'), 0)::bigint as ventas_cuenta_corriente
  from public.caja_movimientos m
  where m.caja_id = c.id
) t on true;

-- El detalle de los gastos lo ve solo quien ve los gastos: lo resuelve RLS.
create or replace view public.v_caja_movimientos
with (security_invoker = true)
as
select
  m.id, m.caja_id, m.fecha, m.origen, m.medio, m.importe, m.motivo, m.venta_id, v.numero as venta_numero,
  coalesce(cv.nombre, cc.nombre) as cliente,
  gc.nombre as gasto_categoria, g.pagado_a as gasto_pagado_a, g.detalle as gasto_detalle,
  u.nombre as usuario
from public.caja_movimientos m
left join public.ventas v on v.id = m.venta_id
left join public.clientes cv on cv.id = v.cliente_id
left join public.cc_movimientos mo on mo.id = m.cc_movimiento_id
left join public.clientes cc on cc.id = mo.cliente_id
left join public.gastos g on g.id = m.gasto_id
left join public.gasto_categorias gc on gc.id = g.categoria_id
left join public.perfiles u on u.id = m.usuario_id;

-- Para proponer el efectivo al abrir: lo contado en el último cierre y lo que se movió después sin caja.
create or replace view public.v_caja_apertura
with (security_invoker = true)
as
select
  c.cerrada_en, c.efectivo_contado,
  coalesce((select sum(m.importe) from public.caja_movimientos m
             where m.caja_id is null and m.medio = 'efectivo' and m.fecha > c.cerrada_en), 0)::bigint as sin_caja
from public.cajas c
where c.cerrada_en is not null and public.ve_costos()
order by c.cerrada_en desc
limit 1;

-- ---------------------------------------------------------------------
-- RLS: se lee según el rol y se escribe solo por las funciones
-- ---------------------------------------------------------------------
alter table public.cajas enable row level security;
alter table public.caja_movimientos enable row level security;
create policy cajas_select on public.cajas for select to authenticated
  using (public.ve_costos() or (public.usuario_activo() and cerrada_en is null));
create policy caja_movimientos_select on public.caja_movimientos for select to authenticated
  using (public.ve_costos() or exists (select 1 from public.cajas c where c.id = caja_id));

revoke all on public.cajas, public.caja_movimientos, public.v_cajas, public.v_caja_movimientos, public.v_caja_apertura from anon, authenticated;
grant select on public.cajas, public.caja_movimientos, public.v_cajas, public.v_caja_movimientos, public.v_caja_apertura to authenticated;
