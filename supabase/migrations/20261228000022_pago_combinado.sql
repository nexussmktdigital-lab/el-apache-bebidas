-- =====================================================================
-- Pago combinado (pedido del cliente, 28/12/2026).
--
-- Una venta se puede cobrar con más de un medio: parte en efectivo, parte
-- por transferencia y/o parte a la cuenta corriente.
--
-- Cada venta guarda cuánto se pagó con cada medio. En una venta de un solo
-- medio, ese medio lleva el total; en una "a definir" los tres están en 0
-- hasta que se carga el pago; en una "combinado" los importes los escribe
-- quien cobra y tienen que sumar el total.
--
-- De esos importes salen la caja (cada parte entra por su medio) y la
-- cuenta corriente (solo la parte que queda debiendo el cliente).
--
-- Permisos: no cambian. Vender combinado puede cualquiera que vende; cargar
-- el pago de una venta a definir, quien maneja la caja; corregir, quien ya
-- podía corregir la forma de pago.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Cuánto se pagó con cada medio
-- ---------------------------------------------------------------------
alter table public.ventas
  add column pago_efectivo bigint not null default 0 check (pago_efectivo >= 0),
  add column pago_transferencia bigint not null default 0 check (pago_transferencia >= 0),
  add column pago_cuenta_corriente bigint not null default 0 check (pago_cuenta_corriente >= 0);
comment on column public.ventas.pago_efectivo is 'Parte de la venta que se cobró en efectivo.';
comment on column public.ventas.pago_transferencia is 'Parte de la venta que se cobró por transferencia.';
comment on column public.ventas.pago_cuenta_corriente is 'Parte de la venta que quedó en la cuenta corriente del cliente.';

-- Las ventas que ya existen: su medio lleva el total. Es completar un dato que ya estaba,
-- así que no pasa por la caja, la auditoría ni la fecha de modificación.
alter table public.ventas disable trigger user;
update public.ventas
   set pago_efectivo = case when forma_pago = 'efectivo' then total else 0 end,
       pago_transferencia = case when forma_pago = 'transferencia' then total else 0 end,
       pago_cuenta_corriente = case when forma_pago = 'cuenta_corriente' then total else 0 end;
alter table public.ventas enable trigger user;

-- Con el total en 0 (la venta recién creada, antes de cargarle los renglones) todavía no hay reparto.
alter table public.ventas add constraint ventas_pagos_suman check (
  case forma_pago
    when 'a_definir' then pago_efectivo = 0 and pago_transferencia = 0 and pago_cuenta_corriente = 0
    when 'efectivo' then pago_efectivo = total and pago_transferencia = 0 and pago_cuenta_corriente = 0
    when 'transferencia' then pago_transferencia = total and pago_efectivo = 0 and pago_cuenta_corriente = 0
    when 'cuenta_corriente' then pago_cuenta_corriente = total and pago_efectivo = 0 and pago_transferencia = 0
    else pago_efectivo + pago_transferencia + pago_cuenta_corriente = total
         and (total = 0 or (pago_efectivo > 0)::int + (pago_transferencia > 0)::int + (pago_cuenta_corriente > 0)::int >= 2)
  end
);
alter table public.ventas add constraint ventas_pago_cc_con_cliente check (pago_cuenta_corriente = 0 or cliente_id is not null);

-- "Combinado", igual que "a definir", es solo de la venta: nunca es el medio de un movimiento.
alter table public.caja_movimientos drop constraint caja_movimientos_medio_real;
alter table public.caja_movimientos add constraint caja_movimientos_medio_real check (medio not in ('a_definir', 'combinado'));
alter table public.cc_movimientos drop constraint cc_movimientos_medio_real;
alter table public.cc_movimientos add constraint cc_movimientos_medio_real check (medio_pago is null or medio_pago not in ('a_definir', 'combinado'));

-- Reparte el total de una venta entre los medios de pago.
-- p_pagos = { efectivo?, transferencia?, cuenta_corriente? }: solo se lee si la forma es "combinado".
-- p_total nulo: todavía no se conoce el total, así que valida los importes pero no la suma.
create function public.repartir_pago(
  p_forma public.forma_pago, p_total bigint, p_pagos jsonb,
  out efectivo bigint, out transferencia bigint, out cuenta_corriente bigint
)
language plpgsql immutable
as $$
begin
  efectivo := 0;
  transferencia := 0;
  cuenta_corriente := 0;
  if p_forma = 'efectivo' then
    efectivo := coalesce(p_total, 0);
  elsif p_forma = 'transferencia' then
    transferencia := coalesce(p_total, 0);
  elsif p_forma = 'cuenta_corriente' then
    cuenta_corriente := coalesce(p_total, 0);
  elsif p_forma = 'combinado' then
    begin
      efectivo := coalesce(nullif(p_pagos ->> 'efectivo', '')::bigint, 0);
      transferencia := coalesce(nullif(p_pagos ->> 'transferencia', '')::bigint, 0);
      cuenta_corriente := coalesce(nullif(p_pagos ->> 'cuenta_corriente', '')::bigint, 0);
    exception when others then
      raise exception 'Los importes del pago combinado no son válidos.' using errcode = 'check_violation';
    end;
    if efectivo < 0 or transferencia < 0 or cuenta_corriente < 0 then
      raise exception 'Los importes del pago combinado no pueden ser negativos.' using errcode = 'check_violation';
    end if;
    if (efectivo > 0)::int + (transferencia > 0)::int + (cuenta_corriente > 0)::int < 2 then
      raise exception 'Un pago combinado lleva al menos dos medios de pago. Si paga todo de una sola forma, elegí esa forma.' using errcode = 'check_violation';
    end if;
    if p_total is not null and efectivo + transferencia + cuenta_corriente <> p_total then
      raise exception 'Los importes del pago combinado suman $ % y el total de la venta es $ %.',
        replace(to_char(efectivo + transferencia + cuenta_corriente, 'FM999G999G999G990'), ',', '.'),
        replace(to_char(p_total, 'FM999G999G999G990'), ',', '.')
        using errcode = 'check_violation';
    end if;
  end if;
end
$$;
revoke all on function public.repartir_pago(public.forma_pago, bigint, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. Caja: cada parte de la venta entra por su medio
-- ---------------------------------------------------------------------
create or replace function public.tg_caja_venta()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_caja uuid;
  v_origen public.origen_caja := 'venta';
  v_viva boolean := new.estado = 'confirmada';
  -- Lo que cambia cada medio con esta operación.
  v_efectivo bigint := case when v_viva then new.pago_efectivo else 0 end;
  v_transferencia bigint := case when v_viva then new.pago_transferencia else 0 end;
  v_cuenta bigint := case when v_viva then new.pago_cuenta_corriente else 0 end;
begin
  if tg_op = 'UPDATE' then
    if old.estado = 'confirmada' then
      v_efectivo := v_efectivo - old.pago_efectivo;
      v_transferencia := v_transferencia - old.pago_transferencia;
      v_cuenta := v_cuenta - old.pago_cuenta_corriente;
    end if;
    if old.estado = 'confirmada' and new.estado = 'anulada' then
      v_origen := 'anulacion';
    elsif old.forma_pago <> 'a_definir' and old.total = new.total then
      -- Mismo total y otro reparto: es una corrección. Cargarle el pago a una "a definir" es la venta que entra.
      v_origen := 'correccion';
    end if;
  end if;
  if v_efectivo = 0 and v_transferencia = 0 and v_cuenta = 0 then
    return null;
  end if;

  -- Siempre la caja de la sucursal de la venta, la haga o la anule quien sea.
  v_caja := public.caja_tomar(new.sucursal_id);
  -- De una venta de otra caja, solo la devolución de efectivo mueve la caja de hoy.
  -- Corregir la forma de pago de una venta vieja no mueve plata.
  if v_origen <> 'venta' and not public.caja_es_de_esta(new.sucursal_id, v_caja, new.id, null) then
    if v_origen <> 'anulacion' or v_efectivo = 0 then
      return null;
    end if;
    v_transferencia := 0;
    v_cuenta := 0;
  end if;

  -- Primero lo que sale de un medio y después lo que entra en otro.
  insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, venta_id)
  select new.sucursal_id, v_caja, v_origen, x.medio, x.importe, new.id
    from (values (1, 'efectivo'::public.forma_pago, v_efectivo),
                 (2, 'transferencia'::public.forma_pago, v_transferencia),
                 (3, 'cuenta_corriente'::public.forma_pago, v_cuenta)) as x (orden, medio, importe)
   where x.importe <> 0
   order by (x.importe > 0), x.orden;
  return null;
end
$$;

-- ---------------------------------------------------------------------
-- 3. Confirmar venta: acepta "combinado" con sus importes en "pagos"
-- ---------------------------------------------------------------------
-- p = { sucursal_id?, cliente_id?, forma_pago, pagos?: { efectivo?, transferencia?, cuenta_corriente? },
--       nota?, total?, items: [{ producto_id, cantidad, precio? }] }
create or replace function public.confirmar_venta(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_sucursal uuid;
  v_venta uuid;
  v_cliente uuid := nullif(p ->> 'cliente_id', '')::uuid;
  v_forma public.forma_pago;
  v_pago record;
  v_lleva_cc boolean;
  v_item jsonb;
  v_prod record;
  v_cantidad integer;
  v_item_id uuid;
  v_total bigint := 0;
  v_plazo integer;
  v_vence date;
  v_cliente_activo boolean;
  v_especial boolean := false;
  v_precio bigint;
  v_es_especial boolean;
  v_cambia_precios boolean := public.es_superusuario();
  v_lista bigint;
  v_pedido bigint;
  v_ajuste bigint := 0;
  v_a_mano boolean := false;
begin
  if not public.usuario_activo() then
    raise exception 'No tenés permiso para registrar ventas.' using errcode = 'insufficient_privilege';
  end if;
  begin
    v_forma := (p ->> 'forma_pago')::public.forma_pago;
  exception when others then
    raise exception 'Elegí la forma de pago: efectivo, transferencia o cuenta corriente.' using errcode = 'check_violation';
  end;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'La venta tiene que tener al menos un producto.' using errcode = 'check_violation';
  end if;
  -- En un combinado ya se sabe si una parte va a la cuenta corriente, aunque falte el total.
  v_lleva_cc := v_forma = 'cuenta_corriente';
  if v_forma = 'combinado' then
    select r.cuenta_corriente > 0 into v_lleva_cc from public.repartir_pago(v_forma, null, p -> 'pagos') r;
  end if;
  if v_lleva_cc and v_cliente is null then
    raise exception 'Para vender en cuenta corriente hay que elegir un cliente.' using errcode = 'check_violation';
  end if;
  if v_cliente is not null then
    select activo, precio_especial into v_cliente_activo, v_especial from public.clientes where id = v_cliente;
    if v_cliente_activo is null then
      raise exception 'El cliente no existe.' using errcode = 'no_data_found';
    end if;
    if not v_cliente_activo then
      raise exception 'El cliente está desactivado.' using errcode = 'check_violation';
    end if;
  end if;
  v_sucursal := public.sucursal_operacion(nullif(p ->> 'sucursal_id', '')::uuid);

  if v_lleva_cc then
    select plazo_cc_dias into v_plazo from public.configuracion limit 1;
    v_vence := public.hoy_ar() + coalesce(v_plazo, 15);
  end if;

  perform set_config('app.permitir_venta', '1', true);

  insert into public.ventas (sucursal_id, cliente_id, forma_pago, nota, vence_el)
  values (v_sucursal, v_cliente, v_forma, coalesce(p ->> 'nota', ''), v_vence)
  returning id into v_venta;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    v_cantidad := (v_item ->> 'cantidad')::integer;
    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'La cantidad tiene que ser mayor a cero.' using errcode = 'check_violation';
    end if;

    select pr.id, pr.nombre, pr.activo, pr.precio_venta, pr.precio_especial, pr.unidad_venta, pr.unidades_por_bulto, c.costo_actual
      into v_prod
      from public.productos pr
      join public.producto_costos c on c.producto_id = pr.id
     where pr.id = (v_item ->> 'producto_id')::uuid;
    if v_prod.id is null then
      raise exception 'Uno de los productos no existe.' using errcode = 'no_data_found';
    end if;
    if not v_prod.activo then
      raise exception 'El producto % está desactivado.', v_prod.nombre using errcode = 'check_violation';
    end if;

    -- Cliente con precio especial: se cobra el precio especial del producto, si lo tiene.
    v_es_especial := coalesce(v_especial, false) and v_prod.precio_especial is not null;
    v_lista := case when v_es_especial then v_prod.precio_especial else v_prod.precio_venta end;
    v_precio := v_lista;

    -- Precio a mano: solo el superusuario, y solo para esta venta.
    v_pedido := nullif(v_item ->> 'precio', '')::bigint;
    if v_pedido is not null and v_pedido <> v_lista then
      if not v_cambia_precios then
        raise exception 'Solo el superusuario puede cambiar el precio en una venta.' using errcode = 'insufficient_privilege';
      end if;
      if v_pedido < 0 then
        raise exception 'El precio de % no puede ser negativo.', v_prod.nombre using errcode = 'check_violation';
      end if;
      v_precio := v_pedido;
      v_a_mano := true;
    end if;

    -- Precio y costo del momento quedan guardados en la venta.
    insert into public.venta_items (venta_id, producto_id, descripcion, unidad, cantidad, precio_unitario, precio_especial, precio_lista)
    values (
      v_venta, v_prod.id, v_prod.nombre,
      case when v_prod.unidad_venta = 'unidad' or v_prod.unidades_por_bulto <= 1 then v_prod.unidad_venta::text
           else v_prod.unidad_venta::text || ' x' || v_prod.unidades_por_bulto end,
      v_cantidad, v_precio,
      v_es_especial and v_precio = v_lista,
      case when v_precio <> v_lista then v_lista end
    )
    returning id into v_item_id;
    insert into public.venta_item_costos (venta_item_id, costo_unitario) values (v_item_id, v_prod.costo_actual);

    -- Descuenta stock de la sucursal: primero lo que vence antes. Si no alcanza, falla toda la venta.
    perform public.consumir_stock(v_sucursal, v_prod.id, v_cantidad, 'venta', v_venta);

    v_total := v_total + v_cantidad * v_precio;
  end loop;

  -- Total a mano: la diferencia con la suma de los renglones es el descuento o el recargo.
  v_pedido := nullif(p ->> 'total', '')::bigint;
  if v_pedido is not null and v_pedido <> v_total then
    if not v_cambia_precios then
      raise exception 'Solo el superusuario puede cambiar el total de una venta.' using errcode = 'insufficient_privilege';
    end if;
    if v_pedido < 0 then
      raise exception 'El total no puede ser negativo.' using errcode = 'check_violation';
    end if;
    v_ajuste := v_pedido - v_total;
    v_total := v_pedido;
    v_a_mano := true;
  end if;

  if v_forma = 'cuenta_corriente' and v_total = 0 then
    raise exception 'Una venta en cuenta corriente no puede quedar en $ 0.' using errcode = 'check_violation';
  end if;

  -- Los importes de un combinado tienen que sumar lo que de verdad se cobra.
  select * into v_pago from public.repartir_pago(v_forma, v_total, p -> 'pagos');

  update public.ventas
     set total = v_total, ajuste = v_ajuste, precio_a_mano = v_a_mano,
         pago_efectivo = v_pago.efectivo, pago_transferencia = v_pago.transferencia, pago_cuenta_corriente = v_pago.cuenta_corriente
   where id = v_venta;

  if v_pago.cuenta_corriente > 0 then
    perform public.mover_cc(v_cliente, 'venta', v_pago.cuenta_corriente, v_venta, null, v_vence, 'Venta N.º ' || (select numero from public.ventas where id = v_venta));
  end if;

  perform set_config('app.permitir_venta', '0', true);
  return v_venta;
end
$$;

-- ---------------------------------------------------------------------
-- 4. Anular: de la cuenta corriente sale solo la parte que estaba ahí
-- ---------------------------------------------------------------------
create or replace function public.anular_venta(p_venta_id uuid, p_motivo text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v public.ventas%rowtype;
  v_mov record;
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para anular ventas.' using errcode = 'insufficient_privilege';
  end if;
  if coalesce(trim(p_motivo), '') = '' then
    raise exception 'Indicá el motivo de la anulación.' using errcode = 'check_violation';
  end if;

  select * into v from public.ventas where id = p_venta_id for update;
  if v.id is null then
    raise exception 'La venta no existe.' using errcode = 'no_data_found';
  end if;
  perform public.sucursal_operacion(v.sucursal_id);
  if v.estado = 'anulada' then
    raise exception 'Esa venta ya está anulada.' using errcode = 'check_violation';
  end if;
  if public.auth_rol() = 'administracion' and public.fecha_ar(v.fecha) <> public.hoy_ar() then
    raise exception 'Solo el superusuario puede anular ventas de días anteriores.' using errcode = 'insufficient_privilege';
  end if;

  perform set_config('app.permitir_venta', '1', true);
  update public.ventas
     set estado = 'anulada', anulada_en = now(), anulada_por = auth.uid(), motivo_anulacion = trim(p_motivo)
   where id = p_venta_id;
  perform set_config('app.permitir_venta', '0', true);

  -- El stock vuelve a los mismos lotes de los que salió.
  for v_mov in
    select producto_id, lote_id, sucursal_id, -cantidad as cantidad
      from public.movimientos_stock
     where referencia_id = p_venta_id and tipo = 'venta'
  loop
    insert into public.movimientos_stock (sucursal_id, producto_id, lote_id, tipo, cantidad, referencia_id, nota)
    values (v_mov.sucursal_id, v_mov.producto_id, v_mov.lote_id, 'anulacion_venta', v_mov.cantidad, p_venta_id, 'Anulación: ' || trim(p_motivo));
  end loop;

  if v.pago_cuenta_corriente > 0 then
    perform public.mover_cc(v.cliente_id, 'anulacion_venta', -v.pago_cuenta_corriente, p_venta_id, null, null, 'Anulación venta N.º ' || v.numero || ': ' || trim(p_motivo));
  end if;
end
$$;

-- ---------------------------------------------------------------------
-- 5. Cargar el pago de una venta "a definir": también puede ser combinado
-- ---------------------------------------------------------------------
-- p_cliente_id: solo si la venta se hizo sin cliente y una parte va a cuenta corriente.
-- p_pagos: los importes de cada medio, solo si la forma es "combinado".
drop function public.cargar_pago_venta(uuid, public.forma_pago, uuid);
create function public.cargar_pago_venta(p_venta_id uuid, p_forma public.forma_pago, p_cliente_id uuid default null, p_pagos jsonb default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v public.ventas%rowtype;
  v_pago record;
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

  select * into v_pago from public.repartir_pago(p_forma, v.total, p_pagos);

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
         pago_efectivo = v_pago.efectivo,
         pago_transferencia = v_pago.transferencia,
         pago_cuenta_corriente = v_pago.cuenta_corriente,
         cliente_id = v_cliente,
         vence_el = v_vence,
         forma_pago_anterior = 'a_definir',
         forma_pago_motivo = '',
         forma_pago_corregida_en = now(),
         forma_pago_corregida_por = auth.uid()
   where id = p_venta_id;
  perform set_config('app.permitir_venta', '0', true);

  if v_pago.cuenta_corriente > 0 then
    perform public.mover_cc(v_cliente, 'venta', v_pago.cuenta_corriente, p_venta_id, null, v_vence, 'Venta N.º ' || v.numero);
  end if;
end
$$;
revoke all on function public.cargar_pago_venta(uuid, public.forma_pago, uuid, jsonb) from public, anon;
grant execute on function public.cargar_pago_venta(uuid, public.forma_pago, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Corregir la forma de pago: a combinado, desde combinado, o sus importes
-- ---------------------------------------------------------------------
drop function public.corregir_forma_pago(uuid, public.forma_pago, text, uuid);
create function public.corregir_forma_pago(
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
revoke all on function public.corregir_forma_pago(uuid, public.forma_pago, text, uuid, jsonb) from public, anon;
grant execute on function public.corregir_forma_pago(uuid, public.forma_pago, text, uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Ventas: las mismas columnas de antes, más lo pagado con cada medio
-- ---------------------------------------------------------------------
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
  v.forma_pago_anterior, v.forma_pago_motivo, v.forma_pago_corregida_en, uc.nombre as forma_pago_corregida_por_nombre,
  v.sucursal_id, s.nombre as sucursal,
  v.ajuste, v.precio_a_mano,
  v.pago_efectivo, v.pago_transferencia, v.pago_cuenta_corriente
from public.ventas v
join public.sucursales s on s.id = v.sucursal_id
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
