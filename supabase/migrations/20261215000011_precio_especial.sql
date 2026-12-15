-- =====================================================================
-- Precio especial (pedido del cliente, 15/12/2026).
--
-- Cada producto puede tener, además del precio normal, un precio especial puesto a mano.
-- Los clientes marcados con precio especial pagan ese precio en todos los productos que
-- lo tengan; en los que no, pagan el normal. Lo decide confirmar_venta en el servidor.
-- El aumento masivo por porcentaje no toca los precios especiales.
-- =====================================================================

alter table public.productos
  add column precio_especial bigint check (precio_especial is null or precio_especial >= 0);
comment on column public.productos.precio_especial is 'Precio a mano para los clientes con precio especial. Nulo: esos clientes pagan el precio normal.';

alter table public.clientes
  add column precio_especial boolean not null default false;
comment on column public.clientes.precio_especial is 'Si está marcado, en cada venta se le cobra el precio especial de los productos que lo tengan.';

alter table public.venta_items
  add column precio_especial boolean not null default false;
comment on column public.venta_items.precio_especial is 'El renglón se cobró con el precio especial del producto.';

alter table public.precios_historial
  add column precio_especial bigint;

-- Cada cambio del precio especial queda en el historial de precios del producto.
create or replace function public.tg_precio_especial_historial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.precios_historial (producto_id, costo, margen_pct, precio_manual, precio_venta, precio_especial, motivo, usuario_id)
  select new.id, c.costo_actual, c.margen_pct, c.precio_manual, new.precio_venta, new.precio_especial, 'precio especial', auth.uid()
    from public.producto_costos c
   where c.producto_id = new.id;
  return new;
end
$$;

create trigger productos_precio_especial_historial
  after update of precio_especial on public.productos
  for each row when (new.precio_especial is distinct from old.precio_especial)
  execute function public.tg_precio_especial_historial();

-- Los cambios de costo o porcentaje también anotan el precio especial vigente.
create or replace function public.tg_costos_a_precio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_precio bigint;
  v_cambio boolean;
begin
  new.actualizado_en := now();
  new.actualizado_por := coalesce(auth.uid(), new.actualizado_por);
  v_precio := public.calcular_precio(new.costo_actual, new.margen_pct, new.precio_manual, public.redondeo_configurado());

  perform set_config('app.permitir_precio', '1', true);
  update public.productos set precio_venta = v_precio where id = new.producto_id and precio_venta is distinct from v_precio;
  perform set_config('app.permitir_precio', '0', true);

  v_cambio := tg_op = 'INSERT'
    or new.costo_actual is distinct from old.costo_actual
    or new.margen_pct is distinct from old.margen_pct
    or new.precio_manual is distinct from old.precio_manual;

  -- La fila inicial en cero (la crea el alta del producto) no se registra:
  -- el primer registro real llega con el costo y el margen cargados.
  if v_cambio and not (tg_op = 'INSERT' and new.costo_actual = 0 and new.margen_pct = 0 and new.precio_manual is null) then
    insert into public.precios_historial (producto_id, costo, margen_pct, precio_manual, precio_venta, precio_especial, motivo, usuario_id)
    values (
      new.producto_id, new.costo_actual, new.margen_pct, new.precio_manual, v_precio,
      (select precio_especial from public.productos where id = new.producto_id),
      coalesce(nullif(current_setting('app.motivo_precio', true), ''), case when tg_op = 'INSERT' then 'alta' else 'edicion' end),
      auth.uid()
    );
  end if;
  return new;
end
$$;

-- guardar_producto acepta precio_especial.
create or replace function public.guardar_producto(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_manual bigint := nullif(p ->> 'precio_manual', '')::bigint;
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para cargar o editar productos.' using errcode = 'insufficient_privilege';
  end if;

  if v_id is null then
    insert into public.productos (nombre, categoria_id, marca_id, proveedor_id, unidad_venta, unidades_por_bulto, codigo, stock_minimo, activo)
    values (
      p ->> 'nombre',
      nullif(p ->> 'categoria_id', '')::uuid,
      nullif(p ->> 'marca_id', '')::uuid,
      nullif(p ->> 'proveedor_id', '')::uuid,
      coalesce(nullif(p ->> 'unidad_venta', ''), 'unidad')::public.unidad_venta,
      coalesce((p ->> 'unidades_por_bulto')::integer, 1),
      p ->> 'codigo',
      coalesce((p ->> 'stock_minimo')::integer, 0),
      coalesce((p ->> 'activo')::boolean, true)
    )
    returning id into v_id;
  else
    update public.productos set
      nombre = p ->> 'nombre',
      categoria_id = nullif(p ->> 'categoria_id', '')::uuid,
      marca_id = nullif(p ->> 'marca_id', '')::uuid,
      proveedor_id = nullif(p ->> 'proveedor_id', '')::uuid,
      unidad_venta = coalesce(nullif(p ->> 'unidad_venta', ''), 'unidad')::public.unidad_venta,
      unidades_por_bulto = coalesce((p ->> 'unidades_por_bulto')::integer, 1),
      codigo = p ->> 'codigo',
      stock_minimo = coalesce((p ->> 'stock_minimo')::integer, 0),
      activo = coalesce((p ->> 'activo')::boolean, true)
    where id = v_id;
    if not found then
      raise exception 'El producto no existe.' using errcode = 'no_data_found';
    end if;
  end if;

  -- Precio especial: a mano. Solo se toca si viene en los datos; vacío = sin precio especial.
  if p ? 'precio_especial' then
    update public.productos set precio_especial = nullif(p ->> 'precio_especial', '')::bigint
     where id = v_id and precio_especial is distinct from nullif(p ->> 'precio_especial', '')::bigint;
  end if;

  perform set_config('app.motivo_precio', case when p ->> 'id' is null or p ->> 'id' = '' then 'alta' else '' end, true);
  update public.producto_costos set
    costo_actual = coalesce((p ->> 'costo_actual')::bigint, costo_actual),
    margen_pct = coalesce((p ->> 'margen_pct')::numeric, margen_pct),
    precio_manual = case when p ? 'precio_manual' then v_manual else precio_manual end
  where producto_id = v_id;
  perform set_config('app.motivo_precio', '', true);

  return v_id;
end
$$;

-- Vistas: columnas nuevas al final.
create or replace view public.v_productos
with (security_invoker = true)
as
select
  p.id, p.nombre, p.codigo, p.unidad_venta, p.unidades_por_bulto,
  p.categoria_id, cat.nombre as categoria,
  p.marca_id, m.nombre as marca,
  p.proveedor_id, pr.nombre as proveedor,
  p.stock_actual, p.stock_minimo, p.precio_venta, p.activo,
  (p.stock_actual <= p.stock_minimo and p.stock_minimo > 0) as stock_bajo,
  c.costo_actual, c.margen_pct, c.precio_manual,
  case when c.producto_id is null then null else p.precio_venta - c.costo_actual end as margen_pesos,
  case when c.producto_id is null or p.precio_venta = 0 then null
       else round((p.precio_venta - c.costo_actual)::numeric * 100 / p.precio_venta, 1) end as margen_real_pct,
  case when c.producto_id is null then null else (p.precio_venta < c.costo_actual) end as bajo_costo,
  p.actualizado_en,
  v.vence_proximo,
  p.precio_especial,
  case when c.producto_id is null or p.precio_especial is null then null else (p.precio_especial < c.costo_actual) end as especial_bajo_costo
from public.productos p
left join public.categorias cat on cat.id = p.categoria_id
left join public.marcas m on m.id = p.marca_id
left join public.proveedores pr on pr.id = p.proveedor_id
left join public.producto_costos c on c.producto_id = p.id
left join lateral (
  select min(l.fecha_vencimiento) as vence_proximo
  from public.lotes l
  where l.producto_id = p.id and l.cantidad_disponible > 0 and l.fecha_vencimiento is not null
) v on true;

create or replace view public.v_clientes
with (security_invoker = true)
as
with saldos as (
  select cliente_id,
         sum(importe) as saldo,
         sum(case when importe < 0 then -importe else 0 end) as pagado,
         max(case when tipo = 'pago' then fecha end) as ultimo_pago
    from public.cc_movimientos
   group by cliente_id
),
debitos as (
  select cliente_id, vence_el, importe,
         sum(importe) over (partition by cliente_id order by vence_el, id) as acumulado
    from public.cc_movimientos
   where importe > 0
),
pendientes as (
  select d.cliente_id, min(d.vence_el) as vence_el
    from debitos d
    join saldos s on s.cliente_id = d.cliente_id
   where d.acumulado > s.pagado
   group by d.cliente_id
)
select
  c.id, c.nombre, c.telefono, c.direccion, c.zona, c.cuit, c.notas, c.activo,
  coalesce(s.saldo, 0)::bigint as saldo,
  case when coalesce(s.saldo, 0) > 0 then p.vence_el end as vence_el,
  case when coalesce(s.saldo, 0) > 0 and p.vence_el is not null then (p.vence_el - public.hoy_ar()) end as dias,
  case
    when coalesce(s.saldo, 0) <= 0 then 'al_dia'
    when p.vence_el is null then 'al_dia'
    when p.vence_el < public.hoy_ar() then 'vencida'
    when p.vence_el <= public.hoy_ar() + (select aviso_cc_dias from public.configuracion limit 1) then 'por_vencer'
    else 'al_dia'
  end as estado,
  s.ultimo_pago,
  c.creado_en, c.actualizado_en,
  c.precio_especial
from public.clientes c
left join saldos s on s.cliente_id = c.id
left join pendientes p on p.cliente_id = c.id;

-- confirmar_venta: elige el precio según el cliente.
create or replace function public.confirmar_venta(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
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

  if v_forma = 'cuenta_corriente' then
    select plazo_cc_dias into v_plazo from public.configuracion limit 1;
    v_vence := public.hoy_ar() + coalesce(v_plazo, 15);
  end if;

  perform set_config('app.permitir_venta', '1', true);

  insert into public.ventas (cliente_id, forma_pago, nota, vence_el)
  values (v_cliente, v_forma, coalesce(p ->> 'nota', ''), v_vence)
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
    v_precio := case when v_es_especial then v_prod.precio_especial else v_prod.precio_venta end;

    -- Precio y costo del momento quedan guardados en la venta.
    insert into public.venta_items (venta_id, producto_id, descripcion, unidad, cantidad, precio_unitario, precio_especial)
    values (
      v_venta, v_prod.id, v_prod.nombre,
      case when v_prod.unidad_venta = 'unidad' or v_prod.unidades_por_bulto <= 1 then v_prod.unidad_venta::text
           else v_prod.unidad_venta::text || ' x' || v_prod.unidades_por_bulto end,
      v_cantidad, v_precio, v_es_especial
    )
    returning id into v_item_id;
    insert into public.venta_item_costos (venta_item_id, costo_unitario) values (v_item_id, v_prod.costo_actual);

    -- Descuenta stock: primero lo que vence antes. Si no alcanza, falla toda la venta.
    perform public.consumir_stock(v_prod.id, v_cantidad, 'venta', v_venta);

    v_total := v_total + v_cantidad * v_precio;
  end loop;

  update public.ventas set total = v_total where id = v_venta;

  if v_forma = 'cuenta_corriente' then
    perform public.mover_cc(v_cliente, 'venta', v_total, v_venta, null, v_vence, 'Venta N.º ' || (select numero from public.ventas where id = v_venta));
  end if;

  perform set_config('app.permitir_venta', '0', true);
  return v_venta;
end
$$;
