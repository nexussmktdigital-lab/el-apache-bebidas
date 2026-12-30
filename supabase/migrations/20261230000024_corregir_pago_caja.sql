-- =====================================================================
-- Corregir la forma de pago: todos los que manejan la caja
--
-- Hasta ahora corregían el superusuario (cualquier venta) y administración
-- (las del día). Ahora también corrige "Ventas, caja y gastos", que es
-- quien cobra en el mostrador y carga los pagos de lo que sale a definir.
--
-- Reglas que no cambian:
--   - Cada uno corrige solo ventas de su sucursal (sucursal_operacion).
--   - Las de días anteriores, solo el superusuario.
--   - Pide motivo y queda quién corrigió, cuándo y qué forma tenía antes.
--   - "Ventas y cobros" (reparto) sigue sin corregir: tampoco carga pagos.
--
-- La función es la misma de la migración 22; cambian las dos condiciones
-- de permiso.
-- =====================================================================

create or replace function public.corregir_forma_pago(
  p_venta_id uuid,
  p_forma public.forma_pago,
  p_motivo text,
  p_cliente_id uuid default null,
  p_pagos jsonb default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v public.ventas%rowtype;
  v_pago record;
  v_cliente uuid;
  v_activo boolean;
  v_vence date;
  v_motivo text := upper(trim(coalesce(p_motivo, '')));
begin
  if not public.maneja_caja() then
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
  if not public.es_superusuario() and public.fecha_ar(v.fecha) <> public.hoy_ar() then
    raise exception 'Solo el superusuario puede corregir ventas de días anteriores.' using errcode = 'insufficient_privilege';
  end if;
  if v.forma_pago = p_forma and p_forma <> 'combinado' then
    raise exception 'La venta ya tiene esa forma de pago.' using errcode = 'check_violation';
  end if;
  if v.cliente_id is not null and p_cliente_id is not null and p_cliente_id <> v.cliente_id then
    raise exception 'La venta ya tiene un cliente: no se puede cambiar.' using errcode = 'check_violation';
  end if;

  select * into v_pago from public.repartir_pago(p_forma, v.total, p_pagos);
  if v.forma_pago = p_forma and v_pago.efectivo = v.pago_efectivo and v_pago.transferencia = v.pago_transferencia
     and v_pago.cuenta_corriente = v.pago_cuenta_corriente then
    raise exception 'La venta ya tiene esos importes.' using errcode = 'check_violation';
  end if;

  v_cliente := v.cliente_id;
  if p_forma = 'cuenta_corriente' or v_pago.cuenta_corriente > 0 then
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
         pago_efectivo = v_pago.efectivo,
         pago_transferencia = v_pago.transferencia,
         pago_cuenta_corriente = v_pago.cuenta_corriente,
         cliente_id = v_cliente,
         vence_el = v_vence,
         forma_pago_anterior = v.forma_pago,
         forma_pago_motivo = v_motivo,
         forma_pago_corregida_en = now(),
         forma_pago_corregida_por = auth.uid()
   where id = p_venta_id;
  perform set_config('app.permitir_venta', '0', true);

  -- Cuenta corriente: sale lo que estaba y entra lo que queda, cada cosa en su renglón.
  if v.pago_cuenta_corriente <> v_pago.cuenta_corriente then
    if v.pago_cuenta_corriente > 0 then
      perform public.mover_cc(v.cliente_id, 'ajuste', -v.pago_cuenta_corriente, p_venta_id, null, null,
        'Venta N.º ' || v.numero || ' pasó a ' || p_forma || ': ' || v_motivo);
    end if;
    if v_pago.cuenta_corriente > 0 then
      perform public.mover_cc(v_cliente, 'venta', v_pago.cuenta_corriente, p_venta_id, null, v_vence,
        'Venta N.º ' || v.numero || ', estaba en ' || v.forma_pago || ': ' || v_motivo);
    end if;
  end if;
end
$$;
