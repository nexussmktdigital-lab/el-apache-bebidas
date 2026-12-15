-- =====================================================================
-- Corregir la forma de pago de una venta (pedido del cliente, 15/12/2026).
--
-- Para cuando una venta de cuenta corriente quedó como contado, o al revés.
-- La venta mantiene número, fecha, precios y stock. La deuda del cliente se
-- acomoda con un movimiento nuevo: los que ya están no se tocan.
-- Permisos, iguales a anular: superusuario cualquier venta, administración
-- solo las del día, ventas y cobros ninguna.
-- =====================================================================

alter table public.ventas
  add column forma_pago_anterior public.forma_pago,
  add column forma_pago_motivo text,
  add column forma_pago_corregida_en timestamptz,
  add column forma_pago_corregida_por uuid;
comment on column public.ventas.forma_pago_anterior is 'Forma de pago que tenía antes de la última corrección. Nulo: nunca se corrigió.';

-- p_cliente_id: solo si la venta se hizo sin cliente y pasa a cuenta corriente.
create or replace function public.corregir_forma_pago(
  p_venta_id uuid,
  p_forma public.forma_pago,
  p_motivo text,
  p_cliente_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public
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
  if p_forma is null then
    raise exception 'Elegí la forma de pago: efectivo, transferencia o cuenta corriente.' using errcode = 'check_violation';
  end if;
  if v_motivo = '' then
    raise exception 'Indicá el motivo de la corrección.' using errcode = 'check_violation';
  end if;

  select * into v from public.ventas where id = p_venta_id for update;
  if v.id is null then
    raise exception 'La venta no existe.' using errcode = 'no_data_found';
  end if;
  if v.estado = 'anulada' then
    raise exception 'Esa venta está anulada: no se puede corregir.' using errcode = 'check_violation';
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
revoke all on function public.corregir_forma_pago(uuid, public.forma_pago, text, uuid) from public, anon;
grant execute on function public.corregir_forma_pago(uuid, public.forma_pago, text, uuid) to authenticated;

create or replace view public.v_ventas
with (security_invoker = true)
as
select
  v.id, v.numero, v.fecha, public.fecha_ar(v.fecha) as dia,
  v.cliente_id, cl.nombre as cliente,
  v.forma_pago, v.estado, v.total, v.vence_el, v.nota,
  v.anulada_en, v.anulada_por, v.motivo_anulacion,
  v.creado_por, u.nombre as usuario, ua.nombre as anulada_por_nombre,
  (select count(*) from public.venta_items i where i.venta_id = v.id)::integer as items,
  (select string_agg(i.cantidad || ' x ' || i.descripcion, ' · ' order by i.descripcion) from public.venta_items i where i.venta_id = v.id) as detalle,
  co.costo_total,
  case when co.costo_total is null then null else v.total - co.costo_total end as ganancia,
  v.forma_pago_anterior, v.forma_pago_motivo, v.forma_pago_corregida_en, uc.nombre as forma_pago_corregida_por_nombre
from public.ventas v
left join public.clientes cl on cl.id = v.cliente_id
left join public.perfiles u on u.id = v.creado_por
left join public.perfiles ua on ua.id = v.anulada_por
left join public.perfiles uc on uc.id = v.forma_pago_corregida_por
left join lateral (
  select sum(i.cantidad * c.costo_unitario)::bigint as costo_total
    from public.venta_items i
    join public.venta_item_costos c on c.venta_item_id = i.id
   where i.venta_id = v.id
) co on true;
