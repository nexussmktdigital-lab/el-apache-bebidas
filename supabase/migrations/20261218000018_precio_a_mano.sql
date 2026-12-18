-- =====================================================================
-- Precio a mano al vender (pedido del cliente, 18/12/2026).
--
-- Al armar una venta, el superusuario (Lorenzo) puede:
--   · cambiar el precio de un renglón, solo para esa venta;
--   · cambiar el total: la diferencia queda como descuento o recargo.
-- Nadie más puede: lo controla confirmar_venta, no la pantalla.
-- El precio del producto no cambia. Lo cobrado de verdad es lo que va a la
-- cuenta corriente, a la caja y a los informes.
-- =====================================================================

alter table public.venta_items
  add column precio_lista bigint check (precio_lista is null or precio_lista >= 0);
comment on column public.venta_items.precio_lista is 'Precio que correspondía (normal o especial) cuando el superusuario puso otro a mano. Nulo: se cobró el que correspondía.';

alter table public.ventas
  add column ajuste bigint not null default 0,
  add column precio_a_mano boolean not null default false;
comment on column public.ventas.ajuste is 'Total cobrado menos la suma de los renglones, puesto a mano por el superusuario. Negativo: descuento. Positivo: recargo.';
comment on column public.ventas.precio_a_mano is 'El superusuario cambió el precio de algún renglón o el total.';

-- Lo cobrado por un renglón: su subtotal con la parte del descuento o recargo que le toca.
create function public.cobrado_renglon(p_subtotal bigint, p_total bigint, p_ajuste bigint)
returns numeric
language sql immutable
as $$
  select case
    when p_ajuste = 0 or p_total = p_ajuste then p_subtotal::numeric
    else p_subtotal * p_total::numeric / (p_total - p_ajuste)
  end
$$;

-- ---------------------------------------------------------------------
-- Confirmar venta: acepta "precio" en un renglón y "total" en la venta,
-- solo del superusuario.
-- ---------------------------------------------------------------------
create or replace function public.confirmar_venta(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_sucursal uuid;
  v_venta uuid;
  v_cliente uuid := nullif(p ->> 'cliente_id', '')::uuid;
  v_forma public.forma_pago;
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
  if v_forma = 'cuenta_corriente' and v_cliente is null then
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

  if v_forma = 'cuenta_corriente' then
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

  update public.ventas set total = v_total, ajuste = v_ajuste, precio_a_mano = v_a_mano where id = v_venta;

  if v_forma = 'cuenta_corriente' then
    perform public.mover_cc(v_cliente, 'venta', v_total, v_venta, null, v_vence, 'Venta N.º ' || (select numero from public.ventas where id = v_venta));
  end if;

  perform set_config('app.permitir_venta', '0', true);
  return v_venta;
end
$$;

-- ---------------------------------------------------------------------
-- Informes por producto y por categoría: toman lo cobrado, con el
-- descuento o recargo repartido entre los renglones de la venta.
-- ---------------------------------------------------------------------
create or replace function public.productos_mas_vendidos(p_desde date, p_hasta date, p_limite integer default 5, p_sucursal_id uuid default null)
returns table (
  producto_id uuid,
  producto text,
  unidad text,
  cantidad bigint,
  ventas bigint,
  ganancia bigint,
  stock_actual integer,
  stock_bajo boolean
)
language sql stable security definer set search_path = public
as $$
  with s as (
    select id from public.sucursales where public.entra_en_consulta(id, p_sucursal_id)
  ),
  vendido as (
    select i.producto_id, sum(i.cantidad)::bigint as cantidad,
           round(sum(public.cobrado_renglon(i.subtotal, v.total, v.ajuste)))::bigint as ventas,
           round(sum(public.cobrado_renglon(i.subtotal, v.total, v.ajuste) - i.cantidad * c.costo_unitario))::bigint as ganancia
      from public.venta_items i
      join public.ventas v on v.id = i.venta_id and v.estado = 'confirmada'
      left join public.venta_item_costos c on c.venta_item_id = i.id
     where v.sucursal_id in (select id from s)
       and public.fecha_ar(v.fecha) between p_desde and p_hasta
     group by i.producto_id
  )
  select
    d.producto_id,
    p.nombre,
    case when p.unidad_venta = 'unidad' or p.unidades_por_bulto <= 1 then p.unidad_venta::text else p.unidad_venta::text || ' x' || p.unidades_por_bulto end,
    d.cantidad,
    d.ventas,
    case when public.ve_ganancias() then d.ganancia end,
    st.actual,
    st.bajo
  from vendido d
  join public.productos p on p.id = d.producto_id
  cross join lateral (
    select sum(x.stock_actual)::integer as actual, bool_or(x.stock_actual <= x.stock_minimo and x.stock_minimo > 0) as bajo
      from public.stock_sucursal x where x.producto_id = p.id and x.sucursal_id in (select id from s)
  ) st
  order by d.ventas desc
  limit greatest(1, least(coalesce(p_limite, 5), 50))
$$;

create or replace function public.ventas_por_categoria(p_desde date, p_hasta date, p_sucursal_id uuid default null)
returns table (categoria text, ventas bigint, porcentaje numeric)
language sql stable security definer set search_path = public
as $$
  with s as (
    select id from public.sucursales where public.entra_en_consulta(id, p_sucursal_id)
  ),
  t as (
    select coalesce(cat.nombre, 'Sin categoría') as categoria,
           round(sum(public.cobrado_renglon(i.subtotal, v.total, v.ajuste)))::bigint as ventas
      from public.venta_items i
      join public.ventas v on v.id = i.venta_id and v.estado = 'confirmada'
      join public.productos p on p.id = i.producto_id
      left join public.categorias cat on cat.id = p.categoria_id
     where v.sucursal_id in (select id from s)
       and public.fecha_ar(v.fecha) between p_desde and p_hasta
     group by 1
  )
  select categoria, ventas, round(ventas * 100.0 / nullif(sum(ventas) over (), 0), 1)
  from t
  order by ventas desc
$$;

-- ---------------------------------------------------------------------
-- Ventas: suma el descuento o recargo y la marca de precio a mano.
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
  v.ajuste, v.precio_a_mano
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

revoke all on function public.cobrado_renglon(bigint, bigint, bigint) from public, anon;
grant execute on function public.cobrado_renglon(bigint, bigint, bigint) to authenticated;
