-- =====================================================================
-- Caja: retiro al cerrar y ventas con el pago a definir
-- (pedidos del cliente, 19 y 21/12/2026).
--
-- 1. Retiro al cerrar. La caja abría cada día con todo el efectivo acumulado
--    porque nadie cargaba lo que se retiraba. Ahora el cierre pregunta cuánto
--    efectivo queda en la caja: la diferencia con lo contado es el retiro y
--    la apertura siguiente propone lo que quedó.
--
-- 2. Pago a definir. Una venta que sale al reparto sin saber cómo paga el
--    cliente se confirma "a definir": baja el stock y sale el comprobante,
--    pero no entra en la caja ni en la cuenta corriente. Cuando vuelve el
--    reparto, quien maneja la caja carga cómo pagó y recién ahí entra en la
--    caja que esté abierta.
--
-- Permisos: el retiro lo carga quien cierra la caja. El pago de una venta a
-- definir lo carga quien maneja la caja (superusuario, administración y
-- ventas-caja), en su sucursal y sin límite de días. Vender "a definir"
-- puede cualquiera que vende.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Retiro al cerrar
-- ---------------------------------------------------------------------
alter table public.cajas add column efectivo_retirado bigint not null default 0;
alter table public.cajas add constraint cajas_retiro_valido
  check (efectivo_retirado >= 0 and efectivo_retirado <= coalesce(efectivo_contado, 0));
comment on column public.cajas.efectivo_retirado is 'Efectivo que se sacó de la caja al cerrarla. Lo contado menos esto es lo que queda para la apertura siguiente.';

-- p_efectivo_queda: lo que se deja en la caja. Nulo: queda todo lo contado (no se retira nada).
drop function public.cerrar_caja(uuid, bigint, text);
create function public.cerrar_caja(p_caja_id uuid, p_efectivo_contado bigint, p_nota text default '', p_efectivo_queda bigint default null)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v public.cajas%rowtype;
  v_esperado bigint;
  v_queda bigint := coalesce(p_efectivo_queda, p_efectivo_contado);
begin
  if not public.maneja_caja() then
    raise exception 'No tenés permiso para cerrar la caja.' using errcode = 'insufficient_privilege';
  end if;
  if p_efectivo_contado is null or p_efectivo_contado < 0 then
    raise exception 'Escribí cuánto efectivo contaste.' using errcode = 'check_violation';
  end if;
  if v_queda < 0 then
    raise exception 'Lo que queda en la caja no puede ser negativo.' using errcode = 'check_violation';
  end if;
  if v_queda > p_efectivo_contado then
    raise exception 'No puede quedar en la caja más efectivo del que contaste.' using errcode = 'check_violation';
  end if;
  select * into v from public.cajas where id = p_caja_id for update;
  if v.id is null then
    raise exception 'La caja no existe.' using errcode = 'no_data_found';
  end if;
  perform public.sucursal_operacion(v.sucursal_id);
  if v.cerrada_en is not null then
    raise exception 'Esa caja ya está cerrada.' using errcode = 'check_violation';
  end if;
  select v.efectivo_inicial + coalesce(sum(importe), 0) into v_esperado
    from public.caja_movimientos where caja_id = v.id and medio = 'efectivo';
  if p_efectivo_contado <> v_esperado and coalesce(trim(p_nota), '') = '' then
    raise exception 'El efectivo contado no coincide con el que tendría que haber: escribí una nota.' using errcode = 'check_violation';
  end if;
  update public.cajas
     set efectivo_esperado = v_esperado, efectivo_contado = p_efectivo_contado, efectivo_retirado = p_efectivo_contado - v_queda,
         nota_cierre = public.mayus(coalesce(trim(p_nota), '')),
         cerrada_en = clock_timestamp(), cerrada_por = auth.uid()
   where id = v.id;
  return p_efectivo_contado - v_esperado;
end
$$;
revoke all on function public.cerrar_caja(uuid, bigint, text, bigint) from public, anon;
grant execute on function public.cerrar_caja(uuid, bigint, text, bigint) to authenticated;

-- Las mismas columnas de antes, más el retiro al final.
create or replace view public.v_cajas
with (security_invoker = true)
as
select
  c.id, c.dia, c.efectivo_inicial, c.abierta_en, ua.nombre as abierta_por_nombre,
  c.cerrada_en, uc.nombre as cerrada_por_nombre, c.efectivo_contado, c.diferencia, c.nota_cierre,
  coalesce(c.efectivo_esperado, c.efectivo_inicial + t.efectivo)::bigint as esperado,
  t.ventas, t.devoluciones, t.cobros, t.gastos, t.entradas, t.salidas,
  t.ventas_transferencia, t.cobros_transferencia, t.ventas_cuenta_corriente,
  c.sucursal_id, s.nombre as sucursal,
  c.efectivo_retirado
from public.cajas c
join public.sucursales s on s.id = c.sucursal_id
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

-- Último cierre de cada sucursal: lo contado, lo retirado y lo que se movió después sin caja.
create or replace view public.v_caja_apertura
with (security_invoker = false)
as
select distinct on (c.sucursal_id)
  c.cerrada_en, c.efectivo_contado,
  coalesce((select sum(m.importe) from public.caja_movimientos m
             where m.sucursal_id = c.sucursal_id and m.caja_id is null and m.medio = 'efectivo' and m.fecha > c.cerrada_en), 0)::bigint as sin_caja,
  c.sucursal_id,
  c.efectivo_retirado
from public.cajas c
where c.cerrada_en is not null
  and (select public.maneja_caja())
  and ((select public.es_superusuario()) or c.sucursal_id = (select public.mi_sucursal()))
order by c.sucursal_id, c.cerrada_en desc;

-- ---------------------------------------------------------------------
-- 2. Pago a definir
-- ---------------------------------------------------------------------
-- "A definir" es solo de la venta: nunca es el medio de un movimiento de caja ni de cuenta corriente.
alter table public.caja_movimientos add constraint caja_movimientos_medio_real check (medio <> 'a_definir');
alter table public.cc_movimientos add constraint cc_movimientos_medio_real check (medio_pago is null or medio_pago <> 'a_definir');

create index ventas_pago_a_definir_idx on public.ventas (sucursal_id) where forma_pago = 'a_definir' and estado = 'confirmada';

-- Caja: una venta a definir no mueve nada. Cuando se le carga el pago entra como venta
-- en la caja que esté abierta en ese momento, que es cuando llega la plata.
create or replace function public.tg_caja_venta()
returns trigger
language plpgsql security definer set search_path = public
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
      v_origen := case when old.forma_pago = 'a_definir' then 'venta' else 'correccion' end;
    end if;
  end if;
  if v_antes = v_ahora and v_forma_antes = new.forma_pago then
    return null;
  end if;

  -- Siempre la caja de la sucursal de la venta, la haga o la anule quien sea.
  v_caja := public.caja_tomar(new.sucursal_id);
  -- De una venta de otra caja, solo la devolución de efectivo mueve la caja de hoy.
  -- Corregir la forma de pago de una venta vieja no mueve plata.
  if v_origen <> 'venta' and not public.caja_es_de_esta(new.sucursal_id, v_caja, new.id, null)
     and not (v_origen = 'anulacion' and v_forma_antes = 'efectivo') then
    return null;
  end if;

  if v_forma_antes = new.forma_pago then
    if new.forma_pago <> 'a_definir' then
      insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, venta_id)
      values (new.sucursal_id, v_caja, v_origen, new.forma_pago, v_ahora - v_antes, new.id);
    end if;
  else
    insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, venta_id)
    select new.sucursal_id, v_caja, v_origen, x.medio, x.importe, new.id
      from (values (v_forma_antes, -v_antes), (new.forma_pago, v_ahora)) as x (medio, importe)
     where x.importe <> 0 and x.medio <> 'a_definir';
  end if;
  return null;
end
$$;

-- Cargar cómo pagó una venta que salió "a definir".
-- p_cliente_id: solo si la venta se hizo sin cliente y va a cuenta corriente.
create function public.cargar_pago_venta(p_venta_id uuid, p_forma public.forma_pago, p_cliente_id uuid default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v public.ventas%rowtype;
  v_cliente uuid;
  v_activo boolean;
  v_vence date;
begin
  if not public.maneja_caja() then
    raise exception 'No tenés permiso para cargar el pago de una venta.' using errcode = 'insufficient_privilege';
  end if;
  if p_forma is null or p_forma = 'a_definir' then
    raise exception 'Elegí cómo pagó: efectivo, transferencia o cuenta corriente.' using errcode = 'check_violation';
  end if;

  select * into v from public.ventas where id = p_venta_id for update;
  if v.id is null then
    raise exception 'La venta no existe.' using errcode = 'no_data_found';
  end if;
  perform public.sucursal_operacion(v.sucursal_id);
  if v.estado = 'anulada' then
    raise exception 'Esa venta está anulada.' using errcode = 'check_violation';
  end if;
  if v.forma_pago <> 'a_definir' then
    raise exception 'Esa venta ya tiene el pago cargado.' using errcode = 'check_violation';
  end if;
  if v.cliente_id is not null and p_cliente_id is not null and p_cliente_id <> v.cliente_id then
    raise exception 'La venta ya tiene un cliente: no se puede cambiar.' using errcode = 'check_violation';
  end if;

  v_cliente := v.cliente_id;
  if p_forma = 'cuenta_corriente' then
    v_cliente := coalesce(v.cliente_id, p_cliente_id);
    if v_cliente is null then
      raise exception 'Para pasarla a cuenta corriente hay que elegir un cliente.' using errcode = 'check_violation';
    end if;
    select activo into v_activo from public.clientes where id = v_cliente;
    if v_activo is null then
      raise exception 'El cliente no existe.' using errcode = 'no_data_found';
    end if;
    if not v_activo then
      raise exception 'El cliente está desactivado.' using errcode = 'check_violation';
    end if;
    if v.total = 0 then
      raise exception 'Una venta en cuenta corriente no puede quedar en $ 0.' using errcode = 'check_violation';
    end if;
    -- El plazo corre desde el día de la venta, igual que al corregir.
    select public.fecha_ar(v.fecha) + coalesce(plazo_cc_dias, 15) into v_vence from public.configuracion limit 1;
    v_vence := coalesce(v_vence, public.fecha_ar(v.fecha) + 15);
  end if;

  perform set_config('app.permitir_venta', '1', true);
  update public.ventas
     set forma_pago = p_forma,
         cliente_id = v_cliente,
         vence_el = v_vence,
         forma_pago_anterior = 'a_definir',
         forma_pago_motivo = '',
         forma_pago_corregida_en = now(),
         forma_pago_corregida_por = auth.uid()
   where id = p_venta_id;
  perform set_config('app.permitir_venta', '0', true);

  if p_forma = 'cuenta_corriente' then
    perform public.mover_cc(v_cliente, 'venta', v.total, p_venta_id, null, v_vence, 'Venta N.º ' || v.numero);
  end if;
end
$$;
revoke all on function public.cargar_pago_venta(uuid, public.forma_pago, uuid) from public, anon;
grant execute on function public.cargar_pago_venta(uuid, public.forma_pago, uuid) to authenticated;

-- Corregir: no sirve para dejar una venta "a definir" ni para cargarle el pago a una que lo está.
create or replace function public.corregir_forma_pago(
  p_venta_id uuid,
  p_forma public.forma_pago,
  p_motivo text,
  p_cliente_id uuid default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v public.ventas%rowtype;
  v_cliente uuid;
  v_activo boolean;
  v_vence date;
  v_motivo text := upper(trim(coalesce(p_motivo, '')));
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para corregir la forma de pago.' using errcode = 'insufficient_privilege';
  end if;
  if p_forma is null or p_forma = 'a_definir' then
    raise exception 'Elegí la forma de pago: efectivo, transferencia o cuenta corriente.' using errcode = 'check_violation';
  end if;
  if v_motivo = '' then
    raise exception 'Indicá el motivo de la corrección.' using errcode = 'check_violation';
  end if;

  select * into v from public.ventas where id = p_venta_id for update;
  if v.id is null then
    raise exception 'La venta no existe.' using errcode = 'no_data_found';
  end if;
  perform public.sucursal_operacion(v.sucursal_id);
  if v.estado = 'anulada' then
    raise exception 'Esa venta está anulada: no se puede corregir.' using errcode = 'check_violation';
  end if;
  if v.forma_pago = 'a_definir' then
    raise exception 'Esa venta todavía no tiene el pago cargado: cargalo en vez de corregirla.' using errcode = 'check_violation';
  end if;
  if public.auth_rol() = 'administracion' and public.fecha_ar(v.fecha) <> public.hoy_ar() then
    raise exception 'Solo el superusuario puede corregir ventas de días anteriores.' using errcode = 'insufficient_privilege';
  end if;
  if v.forma_pago = p_forma then
    raise exception 'La venta ya tiene esa forma de pago.' using errcode = 'check_violation';
  end if;
  if v.cliente_id is not null and p_cliente_id is not null and p_cliente_id <> v.cliente_id then
    raise exception 'La venta ya tiene un cliente: no se puede cambiar.' using errcode = 'check_violation';
  end if;

  v_cliente := v.cliente_id;
  if p_forma = 'cuenta_corriente' then
    v_cliente := coalesce(v.cliente_id, p_cliente_id);
    if v_cliente is null then
      raise exception 'Para pasarla a cuenta corriente hay que elegir un cliente.' using errcode = 'check_violation';
    end if;
    select activo into v_activo from public.clientes where id = v_cliente;
    if v_activo is null then
      raise exception 'El cliente no existe.' using errcode = 'no_data_found';
    end if;
    if not v_activo then
      raise exception 'El cliente está desactivado.' using errcode = 'check_violation';
    end if;
    -- El plazo corre desde el día de la venta, no desde la corrección.
    select public.fecha_ar(v.fecha) + coalesce(plazo_cc_dias, 15) into v_vence from public.configuracion limit 1;
    v_vence := coalesce(v_vence, public.fecha_ar(v.fecha) + 15);
  end if;

  perform set_config('app.permitir_venta', '1', true);
  update public.ventas
     set forma_pago = p_forma,
         cliente_id = v_cliente,
         vence_el = v_vence,
         forma_pago_anterior = v.forma_pago,
         forma_pago_motivo = v_motivo,
         forma_pago_corregida_en = now(),
         forma_pago_corregida_por = auth.uid()
   where id = p_venta_id;
  perform set_config('app.permitir_venta', '0', true);

  if p_forma = 'cuenta_corriente' then
    perform public.mover_cc(v_cliente, 'venta', v.total, p_venta_id, null, v_vence,
      'Venta N.º ' || v.numero || ', estaba en ' || v.forma_pago || ': ' || v_motivo);
  elsif v.forma_pago = 'cuenta_corriente' then
    perform public.mover_cc(v.cliente_id, 'ajuste', -v.total, p_venta_id, null, null,
      'Venta N.º ' || v.numero || ' pasó a ' || p_forma || ': ' || v_motivo);
  end if;
end
$$;
