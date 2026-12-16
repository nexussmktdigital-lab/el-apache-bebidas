-- =====================================================================
-- Segunda sucursal: Liceo (presupuesto 2026-12-001).
--
-- Compartido: productos, precios, clientes y cuentas corrientes.
-- Por sucursal: stock, mínimos, lotes, ventas, compras, gastos y caja.
-- Todo lo que ya existe queda en Alta Córdoba; Liceo arranca en cero.
--
-- Quién elige la sucursal:
--  - Administración y Ventas y cobros trabajan siempre en la de su perfil. Lo
--    decide el servidor; si la pantalla manda otra, se rechaza.
--  - El superusuario manda en cuál opera. Si no manda ninguna, es la principal,
--    así una pantalla vieja sin recargar sigue funcionando como antes.
--
-- Solo el superusuario carga ingresos de mercadería y traslados.
-- =====================================================================

create table public.sucursales (
  id              uuid primary key default gen_random_uuid(),
  nombre          text not null check (length(trim(nombre)) between 1 and 40),
  direccion       text not null default '',
  telefono        text not null default '',
  principal       boolean not null default false,
  creado_en       timestamptz not null default now(),
  creado_por      uuid,
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid
);
create unique index sucursales_nombre_unico on public.sucursales (lower(trim(nombre)));
create unique index sucursales_una_principal on public.sucursales ((true)) where principal;
create trigger sucursales_sello before insert or update on public.sucursales for each row execute function public.tg_sello();
create trigger sucursales_auditoria after insert or update on public.sucursales for each row execute function public.tg_auditar();

-- Los ids son fijos para poder usarlos como valor inicial de las columnas nuevas.
insert into public.sucursales (id, nombre, direccion, telefono, principal)
select 'a17a0000-0000-4000-8000-000000000001', 'Alta Córdoba', direccion, telefono, true from public.configuracion;
insert into public.sucursales (id, nombre) values ('11ce0000-0000-4000-8000-000000000002', 'Liceo');

alter table public.sucursales enable row level security;
create policy sucursales_select on public.sucursales for select to authenticated using (public.usuario_activo());
create policy sucursales_update on public.sucursales for update to authenticated using (public.es_superusuario()) with check (public.es_superusuario());
revoke all on public.sucursales from anon, authenticated;
grant select, update (nombre, direccion, telefono) on public.sucursales to authenticated;

-- ---------------------------------------------------------------------
-- Sucursal de cada usuario
-- ---------------------------------------------------------------------
alter table public.perfiles add column sucursal_id uuid references public.sucursales (id);
update public.perfiles set sucursal_id = 'a17a0000-0000-4000-8000-000000000001' where rol <> 'superusuario';
alter table public.perfiles add constraint perfiles_con_sucursal check ((rol = 'superusuario') = (sucursal_id is null));
comment on column public.perfiles.sucursal_id is 'Dónde trabaja. Nulo solo para el superusuario, que ve todas.';

create or replace function public.sucursal_principal()
returns uuid
language sql stable security definer set search_path = public
as $$ select id from public.sucursales where principal $$;

-- Sucursal del usuario activo. Nulo: superusuario, desactivado o sin sesión.
create or replace function public.mi_sucursal()
returns uuid
language sql stable security definer set search_path = public
as $$ select sucursal_id from public.perfiles where id = auth.uid() and activo $$;

-- En qué sucursal se registra lo que se está haciendo.
create or replace function public.sucursal_operacion(p_pedida uuid)
returns uuid
language plpgsql stable security definer set search_path = public
as $$
declare
  v_mia uuid;
begin
  if auth.uid() is null or public.es_superusuario() then
    if p_pedida is not null and not exists (select 1 from public.sucursales where id = p_pedida) then
      raise exception 'La sucursal no existe.' using errcode = 'no_data_found';
    end if;
    return coalesce(p_pedida, public.sucursal_principal());
  end if;
  v_mia := public.mi_sucursal();
  if v_mia is null then
    raise exception 'Tu usuario no tiene una sucursal asignada. Avisale a Lorenzo.' using errcode = 'insufficient_privilege';
  end if;
  if p_pedida is not null and p_pedida <> v_mia then
    raise exception 'Tu usuario trabaja en otra sucursal.' using errcode = 'insufficient_privilege';
  end if;
  return v_mia;
end
$$;

-- Para los informes: ¿esta fila entra en lo que pidió quien consulta?
-- Superusuario: la que pida, o todas si no pide ninguna. El resto: solo la suya.
create or replace function public.entra_en_consulta(p_fila uuid, p_pedida uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(case when public.es_superusuario() then p_pedida is null or p_fila = p_pedida
                       else p_fila = public.mi_sucursal() end, false)
$$;

revoke all on function public.sucursal_principal() from public, anon, authenticated;
revoke all on function public.sucursal_operacion(uuid) from public, anon, authenticated;
revoke all on function public.entra_en_consulta(uuid, uuid) from public, anon, authenticated;
revoke all on function public.mi_sucursal() from public, anon;
grant execute on function public.mi_sucursal() to authenticated;

-- Al cambiar de rol: el superusuario queda sin sucursal y los demás siempre tienen una.
create or replace function public.tg_perfil_sucursal()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.rol = 'superusuario' then
    new.sucursal_id := null;
  elsif new.sucursal_id is null then
    new.sucursal_id := public.sucursal_principal();
  end if;
  return new;
end
$$;
create trigger perfiles_sucursal before insert or update on public.perfiles for each row execute function public.tg_perfil_sucursal();

-- Nadie se cambia de sucursal a sí mismo.
drop policy perfiles_update_propio on public.perfiles;
create policy perfiles_update_propio on public.perfiles
  for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and rol = (select p.rol from public.perfiles p where p.id = auth.uid())
    and activo = (select p.activo from public.perfiles p where p.id = auth.uid())
    and sucursal_id is not distinct from (select p.sucursal_id from public.perfiles p where p.id = auth.uid())
  );

-- Alta de usuarios: la sucursal también viene de raw_app_meta_data (solo la escribe el servidor).
create or replace function public.tg_nuevo_usuario()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_rol         public.rol_usuario;
  v_activo      boolean := true;
  v_nombre_suc  text := nullif(trim(new.raw_app_meta_data ->> 'sucursal'), '');
  v_sucursal    uuid;
begin
  begin
    v_rol := (new.raw_app_meta_data ->> 'rol')::public.rol_usuario;
  exception when others then
    v_rol := null;
  end;
  if v_rol is null then
    v_rol := 'reparto';
    v_activo := false;
  end if;
  if v_nombre_suc is not null then
    select id into v_sucursal from public.sucursales where lower(nombre) = lower(v_nombre_suc);
    if v_sucursal is null then
      raise exception 'La sucursal % no existe.', v_nombre_suc;
    end if;
  end if;

  insert into public.perfiles (id, nombre, rol, activo, sucursal_id)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_app_meta_data ->> 'nombre'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''),
      split_part(new.email, '@', 1)
    ),
    v_rol, v_activo, v_sucursal
  )
  on conflict (id) do nothing;
  return new;
end
$$;

-- ---------------------------------------------------------------------
-- Sucursal de cada registro. Lo existente queda en Alta Córdoba: el valor por
-- defecto completa las filas sin tocar los libros inmutables, y después se saca.
-- ---------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['lotes', 'movimientos_stock', 'compras', 'ventas', 'gastos', 'cajas', 'caja_movimientos', 'cc_movimientos'] loop
    execute format('alter table public.%I add column sucursal_id uuid not null default %L references public.sucursales (id)', t, 'a17a0000-0000-4000-8000-000000000001');
    execute format('alter table public.%I alter column sucursal_id drop default', t);
  end loop;
end
$$;
-- En la cuenta corriente dice dónde se vendió o se cobró; un ajuste no es de ninguna.
alter table public.cc_movimientos alter column sucursal_id drop not null;

create index ventas_sucursal_idx on public.ventas (sucursal_id, fecha desc);
create index gastos_sucursal_idx on public.gastos (sucursal_id, fecha desc);
create index compras_sucursal_idx on public.compras (sucursal_id, fecha desc);
create index movimientos_sucursal_idx on public.movimientos_stock (sucursal_id, id desc);
drop index public.lotes_producto_fefo_idx;
create index lotes_producto_fefo_idx on public.lotes (producto_id, sucursal_id, fecha_vencimiento nulls last, creado_en) where cantidad_disponible > 0;
create index lotes_producto_sucursal_idx on public.lotes (producto_id, sucursal_id);
drop index public.cajas_una_abierta;
create unique index cajas_una_abierta on public.cajas (sucursal_id) where cerrada_en is null;
comment on table public.cajas is 'Caja diaria. Una sola abierta a la vez por sucursal; cerrada no se modifica.';

-- ---------------------------------------------------------------------
-- Stock y mínimo por sucursal. productos.stock_actual pasa a ser el total.
-- Se lee entre sucursales; se escribe solo por las funciones.
-- ---------------------------------------------------------------------
create table public.stock_sucursal (
  producto_id   uuid not null references public.productos (id) on delete cascade,
  sucursal_id   uuid not null references public.sucursales (id),
  stock_actual  integer not null default 0 check (stock_actual >= 0),
  stock_minimo  integer not null default 0 check (stock_minimo >= 0),
  primary key (producto_id, sucursal_id)
);
comment on table public.stock_sucursal is 'stock_actual sale de los movimientos; stock_minimo se elige a mano con fijar_minimo.';
comment on column public.productos.stock_actual is 'Total de todas las sucursales. Lo mantienen los movimientos de stock; bloqueado para escritura directa.';

insert into public.stock_sucursal (producto_id, sucursal_id, stock_actual, stock_minimo)
select p.id, s.id, case when s.principal then p.stock_actual else 0 end, case when s.principal then p.stock_minimo else 0 end
  from public.productos p cross join public.sucursales s;

create or replace function public.tg_producto_stock_sucursal()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.stock_sucursal (producto_id, sucursal_id) select new.id, id from public.sucursales;
  return new;
end
$$;
create trigger productos_stock_sucursal after insert on public.productos for each row execute function public.tg_producto_stock_sucursal();
create trigger stock_sucursal_auditoria after update on public.stock_sucursal
  for each row when (new.stock_minimo is distinct from old.stock_minimo) execute function public.tg_auditar();

alter table public.stock_sucursal enable row level security;
create policy stock_sucursal_select on public.stock_sucursal for select to authenticated using (public.usuario_activo());
revoke all on public.stock_sucursal from anon, authenticated;
grant select on public.stock_sucursal to authenticated;

create or replace function public.fijar_minimo(p_producto_id uuid, p_minimo integer, p_sucursal_id uuid default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para cambiar el stock mínimo.' using errcode = 'insufficient_privilege';
  end if;
  if p_minimo is null or p_minimo < 0 then
    raise exception 'El mínimo no puede ser negativo.' using errcode = 'check_violation';
  end if;
  update public.stock_sucursal set stock_minimo = p_minimo
   where producto_id = p_producto_id and sucursal_id = public.sucursal_operacion(p_sucursal_id);
  if not found then
    raise exception 'El producto no existe.' using errcode = 'no_data_found';
  end if;
end
$$;
revoke all on function public.fijar_minimo(uuid, integer, uuid) from public, anon;
grant execute on function public.fijar_minimo(uuid, integer, uuid) to authenticated;

-- La sucursal de un movimiento es siempre la de su lote.
create or replace function public.tg_movimiento_aplicar()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  new.usuario_id := coalesce(new.usuario_id, auth.uid());
  if new.lote_id is not null then
    select sucursal_id into new.sucursal_id from public.lotes where id = new.lote_id;
  end if;
  perform set_config('app.permitir_stock', '1', true);
  update public.productos set stock_actual = stock_actual + new.cantidad where id = new.producto_id;
  if not found then
    raise exception 'El producto no existe.' using errcode = 'no_data_found';
  end if;
  update public.stock_sucursal set stock_actual = stock_actual + new.cantidad
   where producto_id = new.producto_id and sucursal_id = new.sucursal_id;
  if new.lote_id is not null then
    update public.lotes set cantidad_disponible = cantidad_disponible + new.cantidad where id = new.lote_id;
  end if;
  perform set_config('app.permitir_stock', '0', true);
  return new;
exception
  when check_violation then
    perform set_config('app.permitir_stock', '0', true);
    raise exception 'No alcanza el stock para ese movimiento.' using errcode = 'check_violation';
end
$$;

-- ---------------------------------------------------------------------
-- Ingreso y descuento de stock (uso interno): ahora piden la sucursal
-- ---------------------------------------------------------------------
drop function public.ingresar_stock(uuid, integer, bigint, date, public.tipo_movimiento, uuid, uuid, public.motivo_ajuste, text);
drop function public.consumir_stock(uuid, integer, public.tipo_movimiento, uuid, public.motivo_ajuste, text, uuid);

create function public.ingresar_stock(
  p_sucursal_id uuid,
  p_producto_id uuid,
  p_cantidad integer,
  p_costo_unitario bigint,
  p_fecha_vencimiento date,
  p_tipo public.tipo_movimiento,
  p_referencia_id uuid default null,
  p_compra_item_id uuid default null,
  p_motivo public.motivo_ajuste default null,
  p_nota text default ''
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_lote uuid;
begin
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad tiene que ser mayor a cero.' using errcode = 'check_violation';
  end if;
  insert into public.lotes (sucursal_id, producto_id, compra_item_id, fecha_vencimiento, cantidad_inicial, cantidad_disponible, costo_unitario, creado_por)
  values (p_sucursal_id, p_producto_id, p_compra_item_id, p_fecha_vencimiento, p_cantidad, 0, coalesce(p_costo_unitario, 0), auth.uid())
  returning id into v_lote;
  insert into public.movimientos_stock (sucursal_id, producto_id, lote_id, tipo, cantidad, motivo_ajuste, referencia_id, nota)
  values (p_sucursal_id, p_producto_id, v_lote, p_tipo, p_cantidad, p_motivo, p_referencia_id, coalesce(p_nota, ''));
  return v_lote;
end
$$;

-- Consume los lotes de esa sucursal en orden de vencimiento. Falla si no alcanza.
create function public.consumir_stock(
  p_sucursal_id uuid,
  p_producto_id uuid,
  p_cantidad integer,
  p_tipo public.tipo_movimiento,
  p_referencia_id uuid default null,
  p_motivo public.motivo_ajuste default null,
  p_nota text default '',
  p_lote_id uuid default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_restante integer := p_cantidad;
  v_lote record;
  v_tomar integer;
  v_nombre text;
begin
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad tiene que ser mayor a cero.' using errcode = 'check_violation';
  end if;

  -- Bloquea el producto para que dos descuentos a la vez no se pisen.
  select nombre into v_nombre from public.productos where id = p_producto_id for update;
  if v_nombre is null then
    raise exception 'El producto no existe.' using errcode = 'no_data_found';
  end if;

  for v_lote in
    select id, cantidad_disponible
    from public.lotes
    where producto_id = p_producto_id
      and sucursal_id = p_sucursal_id
      and cantidad_disponible > 0
      and (p_lote_id is null or id = p_lote_id)
    order by fecha_vencimiento asc nulls last, creado_en asc
    for update
  loop
    exit when v_restante <= 0;
    v_tomar := least(v_lote.cantidad_disponible, v_restante);
    insert into public.movimientos_stock (sucursal_id, producto_id, lote_id, tipo, cantidad, motivo_ajuste, referencia_id, nota)
    values (p_sucursal_id, p_producto_id, v_lote.id, p_tipo, -v_tomar, p_motivo, p_referencia_id, coalesce(p_nota, ''));
    v_restante := v_restante - v_tomar;
  end loop;

  if v_restante > 0 then
    raise exception 'No alcanza el stock de % en %: faltan % (pediste %).',
      v_nombre, (select nombre from public.sucursales where id = p_sucursal_id), v_restante, p_cantidad
      using errcode = 'check_violation';
  end if;
end
$$;

revoke all on function public.ingresar_stock(uuid, uuid, integer, bigint, date, public.tipo_movimiento, uuid, uuid, public.motivo_ajuste, text) from public, anon, authenticated;
revoke all on function public.consumir_stock(uuid, uuid, integer, public.tipo_movimiento, uuid, public.motivo_ajuste, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Ingreso de mercadería: solo el superusuario, en la sucursal que la recibe
-- p = { sucursal_id?, proveedor_id, fecha, observaciones, items: [...] }
-- ---------------------------------------------------------------------
create or replace function public.registrar_compra(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_sucursal uuid;
  v_compra uuid;
  v_item jsonb;
  v_item_id uuid;
  v_producto uuid;
  v_cantidad integer;
  v_costo bigint;
  v_vence date;
  v_total bigint := 0;
begin
  if not public.es_superusuario() then
    raise exception 'No tenés permiso para cargar compras.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'La compra tiene que tener al menos un producto.' using errcode = 'check_violation';
  end if;
  v_sucursal := public.sucursal_operacion(nullif(p ->> 'sucursal_id', '')::uuid);

  insert into public.compras (sucursal_id, proveedor_id, fecha, observaciones)
  values (v_sucursal, nullif(p ->> 'proveedor_id', '')::uuid, coalesce(nullif(p ->> 'fecha', '')::date, public.hoy_ar()), coalesce(p ->> 'observaciones', ''))
  returning id into v_compra;

  perform set_config('app.motivo_precio', 'compra', true);

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    v_producto := (v_item ->> 'producto_id')::uuid;
    v_cantidad := (v_item ->> 'cantidad')::integer;
    v_costo := (v_item ->> 'costo_unitario')::bigint;
    v_vence := nullif(v_item ->> 'fecha_vencimiento', '')::date;
    if v_cantidad is null or v_cantidad <= 0 then
      raise exception 'La cantidad tiene que ser mayor a cero.' using errcode = 'check_violation';
    end if;
    if v_costo is null or v_costo < 0 then
      raise exception 'El costo no puede ser negativo.' using errcode = 'check_violation';
    end if;

    insert into public.compra_items (compra_id, producto_id, cantidad, costo_unitario, fecha_vencimiento)
    values (v_compra, v_producto, v_cantidad, v_costo, v_vence)
    returning id into v_item_id;

    perform public.ingresar_stock(v_sucursal, v_producto, v_cantidad, v_costo, v_vence, 'compra', v_compra, v_item_id);

    -- Último costo de compra pasa a ser el costo del producto (recalcula el precio si es automático).
    update public.producto_costos set costo_actual = v_costo where producto_id = v_producto and costo_actual is distinct from v_costo;

    v_total := v_total + v_cantidad * v_costo;
  end loop;

  perform set_config('app.motivo_precio', '', true);
  update public.compras set total = v_total where id = v_compra;
  return v_compra;
end
$$;

-- ---------------------------------------------------------------------
-- Ajuste y carga inicial
-- ---------------------------------------------------------------------
drop function public.ajustar_stock(uuid, integer, public.motivo_ajuste, text, date, uuid);
create function public.ajustar_stock(
  p_producto_id uuid,
  p_cantidad integer,
  p_motivo public.motivo_ajuste,
  p_nota text default '',
  p_fecha_vencimiento date default null,
  p_lote_id uuid default null,
  p_sucursal_id uuid default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_sucursal uuid;
  v_costo bigint;
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para ajustar el stock.' using errcode = 'insufficient_privilege';
  end if;
  if p_cantidad is null or p_cantidad = 0 then
    raise exception 'Indicá cuánto entra o cuánto sale.' using errcode = 'check_violation';
  end if;
  if p_motivo is null then
    raise exception 'Elegí el motivo del ajuste.' using errcode = 'check_violation';
  end if;
  v_sucursal := public.sucursal_operacion(p_sucursal_id);
  if p_cantidad > 0 then
    select costo_actual into v_costo from public.producto_costos where producto_id = p_producto_id;
    perform public.ingresar_stock(v_sucursal, p_producto_id, p_cantidad, coalesce(v_costo, 0), p_fecha_vencimiento, 'ajuste', null, null, p_motivo, p_nota);
  else
    perform public.consumir_stock(v_sucursal, p_producto_id, -p_cantidad, 'ajuste', null, p_motivo, p_nota, p_lote_id);
  end if;
end
$$;
revoke all on function public.ajustar_stock(uuid, integer, public.motivo_ajuste, text, date, uuid, uuid) from public, anon;
grant execute on function public.ajustar_stock(uuid, integer, public.motivo_ajuste, text, date, uuid, uuid) to authenticated;

drop function public.cargar_stock_inicial(uuid, integer, bigint, date);
create function public.cargar_stock_inicial(
  p_producto_id uuid,
  p_cantidad integer,
  p_costo_unitario bigint default null,
  p_fecha_vencimiento date default null,
  p_sucursal_id uuid default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_costo bigint;
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para cargar stock.' using errcode = 'insufficient_privilege';
  end if;
  select costo_actual into v_costo from public.producto_costos where producto_id = p_producto_id;
  perform public.ingresar_stock(public.sucursal_operacion(p_sucursal_id), p_producto_id, p_cantidad, coalesce(p_costo_unitario, v_costo, 0), p_fecha_vencimiento, 'carga_inicial', null, null, null, 'Carga inicial');
end
$$;
revoke all on function public.cargar_stock_inicial(uuid, integer, bigint, date, uuid) from public, anon;
grant execute on function public.cargar_stock_inicial(uuid, integer, bigint, date, uuid) to authenticated;

-- Stock de arranque de una sucursal, varios productos de una vez. Un producto que ya
-- tuvo movimientos ahí se rechaza, así la carga no se puede duplicar por error.
-- p = { sucursal_id, items: [{ producto_id, cantidad, fecha_vencimiento? }] }
create or replace function public.cargar_stock_sucursal(p jsonb)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_sucursal uuid;
  v_item jsonb;
  v_n integer := 0;
  v_repetido text;
begin
  if not public.es_superusuario() then
    raise exception 'No tenés permiso para cargar el stock inicial.' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Agregá al menos un producto.' using errcode = 'check_violation';
  end if;
  v_sucursal := public.sucursal_operacion((p ->> 'sucursal_id')::uuid);

  select pr.nombre into v_repetido
    from jsonb_array_elements(p -> 'items') i
    join public.productos pr on pr.id = (i ->> 'producto_id')::uuid
   where exists (select 1 from public.movimientos_stock m where m.producto_id = pr.id and m.sucursal_id = v_sucursal)
   order by pr.nombre limit 1;
  if v_repetido is not null then
    raise exception '% ya tiene movimientos en esa sucursal: usá Ajustar stock o un traslado.', v_repetido using errcode = 'check_violation';
  end if;

  for v_item in select * from jsonb_array_elements(p -> 'items') loop
    perform public.cargar_stock_inicial((v_item ->> 'producto_id')::uuid, (v_item ->> 'cantidad')::integer, null, nullif(v_item ->> 'fecha_vencimiento', '')::date, v_sucursal);
    v_n := v_n + 1;
  end loop;
  return v_n;
end
$$;
revoke all on function public.cargar_stock_sucursal(jsonb) from public, anon;
grant execute on function public.cargar_stock_sucursal(jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Alta y edición de producto: el mínimo es el de una sucursal
-- ---------------------------------------------------------------------
create or replace function public.guardar_producto(p jsonb)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_manual bigint := nullif(p ->> 'precio_manual', '')::bigint;
begin
  if not public.ve_costos() then
    raise exception 'No tenés permiso para cargar o editar productos.' using errcode = 'insufficient_privilege';
  end if;

  if v_id is null then
    insert into public.productos (nombre, categoria_id, marca_id, proveedor_id, unidad_venta, unidades_por_bulto, codigo, activo)
    values (
      p ->> 'nombre',
      nullif(p ->> 'categoria_id', '')::uuid,
      nullif(p ->> 'marca_id', '')::uuid,
      nullif(p ->> 'proveedor_id', '')::uuid,
      coalesce(nullif(p ->> 'unidad_venta', ''), 'unidad')::public.unidad_venta,
      coalesce((p ->> 'unidades_por_bulto')::integer, 1),
      p ->> 'codigo',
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
      activo = coalesce((p ->> 'activo')::boolean, true)
    where id = v_id;
    if not found then
      raise exception 'El producto no existe.' using errcode = 'no_data_found';
    end if;
  end if;

  -- Mínimo: solo si viene en los datos (en "Todas" la pantalla no lo manda).
  if nullif(p ->> 'stock_minimo', '') is not null then
    perform public.fijar_minimo(v_id, (p ->> 'stock_minimo')::integer, nullif(p ->> 'sucursal_id', '')::uuid);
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

-- Importación desde Excel: el stock y el mínimo van a la sucursal principal.
create or replace function public.importar_productos(p jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  r jsonb;
  v_sucursal uuid := public.sucursal_principal();
  v_id uuid;
  v_nombre text;
  v_codigo text;
  v_unidad public.unidad_venta;
  v_bulto integer;
  v_stock integer;
  v_costo bigint;
  v_margen numeric;
  v_precio bigint;
  v_vence date;
  v_creados integer := 0;
  v_actualizados integer := 0;
  v_con_stock integer := 0;
  v_stock_saltado integer := 0;
  v_errores jsonb := '[]'::jsonb;
begin
  if not public.es_superusuario() then
    raise exception 'Solo el superusuario puede importar datos.' using errcode = 'insufficient_privilege';
  end if;
  perform set_config('app.motivo_precio', 'importación', true);

  for r in select * from jsonb_array_elements(coalesce(p, '[]'::jsonb)) loop
    begin
      v_nombre := nullif(trim(r ->> 'nombre'), '');
      if v_nombre is null then
        raise exception 'Falta el nombre.';
      end if;
      v_codigo := nullif(trim(r ->> 'codigo'), '');
      begin
        v_unidad := coalesce(nullif(lower(trim(r ->> 'unidad_venta')), ''), 'unidad')::public.unidad_venta;
      exception when others then
        raise exception 'Unidad de venta "%" no válida (unidad, pack, caja o cajon).', r ->> 'unidad_venta';
      end;
      v_bulto := greatest(1, coalesce(nullif(r ->> 'unidades_por_bulto', '')::integer, 1));
      if v_unidad = 'unidad' then v_bulto := 1; end if;
      v_stock := coalesce(nullif(r ->> 'stock_actual', '')::integer, 0);
      v_costo := coalesce(nullif(r ->> 'costo', '')::bigint, 0);
      v_margen := nullif(r ->> 'margen_pct', '')::numeric;
      v_precio := nullif(r ->> 'precio_venta', '')::bigint;
      v_vence := nullif(r ->> 'fecha_vencimiento', '')::date;
      if v_stock < 0 then raise exception 'El stock no puede ser negativo.'; end if;
      if v_costo < 0 then raise exception 'El costo no puede ser negativo.'; end if;
      if v_precio is null and v_margen is null then
        raise exception 'Falta el %% de ganancia o el precio de venta.';
      end if;

      -- ¿Ya existe? Por código primero, después por nombre.
      v_id := null;
      if v_codigo is not null then
        select id into v_id from public.productos where lower(trim(codigo)) = lower(v_codigo);
      end if;
      if v_id is null then
        select id into v_id from public.productos where lower(trim(nombre)) = lower(v_nombre);
      end if;

      if v_id is null then
        v_creados := v_creados + 1;
      else
        v_actualizados := v_actualizados + 1;
      end if;

      v_id := public.guardar_producto(jsonb_build_object(
        'id', v_id,
        'nombre', v_nombre,
        'categoria_id', public.importar_buscar_o_crear('categorias', r ->> 'categoria'),
        'marca_id', public.importar_buscar_o_crear('marcas', r ->> 'marca'),
        'proveedor_id', public.importar_buscar_o_crear('proveedores', r ->> 'proveedor'),
        'unidad_venta', v_unidad,
        'unidades_por_bulto', v_bulto,
        'codigo', v_codigo,
        'stock_minimo', coalesce(nullif(r ->> 'stock_minimo', '')::integer, 0),
        'sucursal_id', v_sucursal,
        'activo', true,
        'costo_actual', v_costo,
        'margen_pct', coalesce(v_margen, 0),
        'precio_manual', v_precio
      ));

      -- Stock inicial, solo si el producto todavía no tiene movimientos.
      if v_stock > 0 then
        if exists (select 1 from public.movimientos_stock where producto_id = v_id) then
          v_stock_saltado := v_stock_saltado + 1;
        else
          perform public.ingresar_stock(v_sucursal, v_id, v_stock, v_costo, v_vence, 'carga_inicial', null, null, null, 'Carga inicial desde Excel');
          v_con_stock := v_con_stock + 1;
        end if;
      end if;
    exception when others then
      v_errores := v_errores || jsonb_build_object('fila', r ->> 'fila', 'nombre', r ->> 'nombre', 'mensaje', sqlerrm);
    end;
  end loop;

  perform set_config('app.motivo_precio', '', true);
  return jsonb_build_object('creados', v_creados, 'actualizados', v_actualizados, 'con_stock', v_con_stock, 'stock_saltado', v_stock_saltado, 'errores', v_errores);
end
$$;

-- ---------------------------------------------------------------------
-- Cuenta corriente: queda anotada la sucursal que vendió o cobró
-- ---------------------------------------------------------------------
drop function public.mover_cc(uuid, public.tipo_cc, bigint, uuid, public.forma_pago, date, text);
create function public.mover_cc(
  p_cliente_id uuid,
  p_tipo public.tipo_cc,
  p_importe bigint,
  p_venta_id uuid default null,
  p_medio_pago public.forma_pago default null,
  p_vence_el date default null,
  p_nota text default '',
  p_sucursal_id uuid default null
)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_id bigint;
begin
  perform set_config('app.permitir_cc', '1', true);
  insert into public.cc_movimientos (cliente_id, tipo, importe, venta_id, medio_pago, vence_el, nota, sucursal_id)
  values (p_cliente_id, p_tipo, p_importe, p_venta_id, p_medio_pago, p_vence_el, coalesce(p_nota, ''),
          coalesce(p_sucursal_id, (select sucursal_id from public.ventas where id = p_venta_id)))
  returning id into v_id;
  perform set_config('app.permitir_cc', '0', true);
  return v_id;
end
$$;
revoke all on function public.mover_cc(uuid, public.tipo_cc, bigint, uuid, public.forma_pago, date, text, uuid) from public, anon, authenticated;

drop function public.registrar_pago(uuid, bigint, public.forma_pago, text);
create function public.registrar_pago(p_cliente_id uuid, p_importe bigint, p_medio public.forma_pago, p_nota text default '', p_sucursal_id uuid default null)
returns bigint
language plpgsql security definer set search_path = public
as $$
begin
  if not public.usuario_activo() then
    raise exception 'No tenés permiso para registrar pagos.' using errcode = 'insufficient_privilege';
  end if;
  if p_importe is null or p_importe <= 0 then
    raise exception 'El importe del pago tiene que ser mayor a cero.' using errcode = 'check_violation';
  end if;
  if p_medio not in ('efectivo', 'transferencia') then
    raise exception 'El pago es en efectivo o por transferencia.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.clientes where id = p_cliente_id) then
    raise exception 'El cliente no existe.' using errcode = 'no_data_found';
  end if;
  return public.mover_cc(p_cliente_id, 'pago', -p_importe, null, p_medio, null, p_nota, public.sucursal_operacion(p_sucursal_id));
end
$$;
revoke all on function public.registrar_pago(uuid, bigint, public.forma_pago, text, uuid) from public, anon;
grant execute on function public.registrar_pago(uuid, bigint, public.forma_pago, text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Ventas
-- p = { sucursal_id?, cliente_id?, forma_pago, nota?, items: [{ producto_id, cantidad }] }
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

    -- Descuenta stock de la sucursal: primero lo que vence antes. Si no alcanza, falla toda la venta.
    perform public.consumir_stock(v_sucursal, v_prod.id, v_cantidad, 'venta', v_venta);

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

-- Anular y corregir: administración, solo las de su sucursal.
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

  if v.forma_pago = 'cuenta_corriente' then
    perform public.mover_cc(v.cliente_id, 'anulacion_venta', -v.total, p_venta_id, null, null, 'Anulación venta N.º ' || v.numero || ': ' || trim(p_motivo));
  end if;
end
$$;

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
  perform public.sucursal_operacion(v.sucursal_id);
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

-- ---------------------------------------------------------------------
-- Gastos: se cargan directo desde la pantalla; la sucursal la fija el servidor
-- ---------------------------------------------------------------------
create or replace function public.tg_gasto_sucursal()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.sucursal_id := public.sucursal_operacion(new.sucursal_id);
  elsif new.sucursal_id is distinct from old.sucursal_id then
    raise exception 'Un gasto no se cambia de sucursal: anulalo con un motivo y cargalo de nuevo.' using errcode = 'check_violation';
  end if;
  return new;
end
$$;
create trigger gastos_sucursal before insert or update on public.gastos for each row execute function public.tg_gasto_sucursal();

-- ---------------------------------------------------------------------
-- Caja diaria: una por sucursal
-- ---------------------------------------------------------------------
drop function public.caja_tomar() cascade;
drop function public.caja_es_de_esta(uuid, uuid, uuid);

create function public.caja_tomar(p_sucursal_id uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.cajas where cerrada_en is null and sucursal_id = p_sucursal_id for share;
  return v_id;
end
$$;

create function public.caja_es_de_esta(p_sucursal_id uuid, p_caja uuid, p_venta uuid, p_gasto uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.caja_movimientos m
     where (m.venta_id = p_venta or m.gasto_id = p_gasto)
       and m.origen in ('venta', 'gasto')
       and m.caja_id is not distinct from p_caja
       and (p_caja is not null or m.fecha > coalesce((select max(cerrada_en) from public.cajas where sucursal_id = p_sucursal_id), '-infinity'))
  )
$$;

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
      v_origen := 'correccion';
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
    insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, venta_id)
    values (new.sucursal_id, v_caja, v_origen, new.forma_pago, v_ahora - v_antes, new.id);
  else
    insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, venta_id)
    select new.sucursal_id, v_caja, v_origen, x.medio, x.importe, new.id
      from (values (v_forma_antes, -v_antes), (new.forma_pago, v_ahora)) as x (medio, importe)
     where x.importe <> 0;
  end if;
  return null;
end
$$;

create or replace function public.tg_caja_cobro()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, cc_movimiento_id)
  values (new.sucursal_id, public.caja_tomar(new.sucursal_id), 'cobro', new.medio_pago, -new.importe, new.id);
  return null;
end
$$;

create or replace function public.tg_caja_gasto()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_caja uuid := public.caja_tomar(new.sucursal_id);
begin
  if tg_op = 'INSERT' then
    if not new.anulado and new.fecha >= coalesce((select public.fecha_ar(abierta_en) from public.cajas where id = v_caja), public.hoy_ar()) then
      insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, gasto_id) values (new.sucursal_id, v_caja, 'gasto', 'efectivo', -new.monto, new.id);
    end if;
  elsif new.anulado and not old.anulado and public.caja_es_de_esta(new.sucursal_id, v_caja, null, new.id) then
    insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, gasto_id) values (new.sucursal_id, v_caja, 'gasto_anulado', 'efectivo', new.monto, new.id);
  end if;
  return null;
end
$$;

drop function public.abrir_caja(bigint);
create function public.abrir_caja(p_efectivo_inicial bigint, p_sucursal_id uuid default null)
returns uuid
language plpgsql security definer set search_path = public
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
  insert into public.cajas (sucursal_id, efectivo_inicial, abierta_por)
  values (public.sucursal_operacion(p_sucursal_id), p_efectivo_inicial, auth.uid()) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'Ya hay una caja abierta: cerrala antes de abrir otra.' using errcode = 'check_violation';
end
$$;

drop function public.movimiento_caja(text, bigint, text);
create function public.movimiento_caja(p_tipo text, p_monto bigint, p_motivo text, p_sucursal_id uuid default null)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_sucursal uuid;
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
  v_sucursal := public.sucursal_operacion(p_sucursal_id);
  v_caja := public.caja_tomar(v_sucursal);
  if v_caja is null then
    raise exception 'No hay ninguna caja abierta.' using errcode = 'check_violation';
  end if;
  insert into public.caja_movimientos (sucursal_id, caja_id, origen, medio, importe, motivo)
  values (v_sucursal, v_caja, p_tipo::public.origen_caja, 'efectivo', case when p_tipo = 'entrada' then p_monto else -p_monto end, trim(p_motivo))
  returning id into v_id;
  return v_id;
end
$$;

create or replace function public.cerrar_caja(p_caja_id uuid, p_efectivo_contado bigint, p_nota text default '')
returns bigint
language plpgsql security definer set search_path = public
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
     set efectivo_esperado = v_esperado, efectivo_contado = p_efectivo_contado, nota_cierre = public.mayus(coalesce(trim(p_nota), '')),
         cerrada_en = clock_timestamp(), cerrada_por = auth.uid()
   where id = v.id;
  return p_efectivo_contado - v_esperado;
end
$$;

revoke all on function public.caja_tomar(uuid) from public, anon, authenticated;
revoke all on function public.caja_es_de_esta(uuid, uuid, uuid, uuid) from public, anon, authenticated;
revoke all on function public.abrir_caja(bigint, uuid) from public, anon;
revoke all on function public.movimiento_caja(text, bigint, text, uuid) from public, anon;
grant execute on function public.abrir_caja(bigint, uuid) to authenticated;
grant execute on function public.movimiento_caja(text, bigint, text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Informes: sucursal pedida, o todas. Quien no es superusuario, siempre la suya.
-- ---------------------------------------------------------------------
drop function public.balance(date, date);
create function public.balance(p_desde date, p_hasta date, p_sucursal_id uuid default null)
returns table (
  dia date,
  ventas_cantidad integer,
  ventas bigint,
  costo bigint,
  ganancia_bruta bigint,
  gastos_cantidad integer,
  gastos bigint,
  resultado bigint
)
language sql stable security definer set search_path = public
as $$
  with dias as (
    select d::date as dia from generate_series(p_desde, p_hasta, interval '1 day') d
  ),
  v as (
    select public.fecha_ar(ve.fecha) as dia,
           count(*)::integer as cantidad,
           sum(ve.total)::bigint as ventas,
           sum((select coalesce(sum(i.cantidad * c.costo_unitario), 0)
                  from public.venta_items i
                  join public.venta_item_costos c on c.venta_item_id = i.id
                 where i.venta_id = ve.id))::bigint as costo
      from public.ventas ve
     where ve.estado = 'confirmada'
       and public.fecha_ar(ve.fecha) between p_desde and p_hasta
       and (p_sucursal_id is null or ve.sucursal_id = p_sucursal_id)
     group by 1
  ),
  g as (
    select fecha as dia, count(*)::integer as cantidad, sum(monto)::bigint as gastos
      from public.gastos
     where not anulado and fecha between p_desde and p_hasta
       and (p_sucursal_id is null or sucursal_id = p_sucursal_id)
     group by 1
  )
  select
    d.dia,
    coalesce(v.cantidad, 0),
    coalesce(v.ventas, 0),
    coalesce(v.costo, 0),
    coalesce(v.ventas, 0) - coalesce(v.costo, 0),
    coalesce(g.cantidad, 0),
    coalesce(g.gastos, 0),
    coalesce(v.ventas, 0) - coalesce(v.costo, 0) - coalesce(g.gastos, 0)
  from dias d
  left join v on v.dia = d.dia
  left join g on g.dia = d.dia
  where (select public.ve_ganancias())
    and p_hasta >= p_desde
    and p_hasta - p_desde <= 400
  order by d.dia
$$;
revoke all on function public.balance(date, date, uuid) from public, anon;
grant execute on function public.balance(date, date, uuid) to authenticated;

drop function public.productos_mas_vendidos(date, date, integer);
create function public.productos_mas_vendidos(p_desde date, p_hasta date, p_limite integer default 5, p_sucursal_id uuid default null)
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
    select i.producto_id, sum(i.cantidad)::bigint as cantidad, sum(i.subtotal)::bigint as ventas,
           sum(i.subtotal - i.cantidad * c.costo_unitario)::bigint as ganancia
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

drop function public.ventas_por_categoria(date, date);
create function public.ventas_por_categoria(p_desde date, p_hasta date, p_sucursal_id uuid default null)
returns table (categoria text, ventas bigint, porcentaje numeric)
language sql stable security definer set search_path = public
as $$
  with s as (
    select id from public.sucursales where public.entra_en_consulta(id, p_sucursal_id)
  ),
  t as (
    select coalesce(cat.nombre, 'Sin categoría') as categoria, sum(i.subtotal)::bigint as ventas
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
revoke all on function public.productos_mas_vendidos(date, date, integer, uuid) from public, anon;
revoke all on function public.ventas_por_categoria(date, date, uuid) from public, anon;
grant execute on function public.productos_mas_vendidos(date, date, integer, uuid) to authenticated;
grant execute on function public.ventas_por_categoria(date, date, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Vistas: columnas nuevas al final
-- ---------------------------------------------------------------------

-- stock_actual y stock_minimo son el total; `stocks` trae cada sucursal:
-- { "<sucursal_id>": { "actual": 5, "minimo": 2, "vence": "2027-01-31", "iniciado": true } }
-- iniciado: ya tuvo stock ahí (solo lo sabe quien ve los lotes).
create or replace view public.v_productos
with (security_invoker = true)
as
select
  p.id, p.nombre, p.codigo, p.unidad_venta, p.unidades_por_bulto,
  p.categoria_id, cat.nombre as categoria,
  p.marca_id, m.nombre as marca,
  p.proveedor_id, pr.nombre as proveedor,
  p.stock_actual, s.minimo as stock_minimo, p.precio_venta, p.activo,
  s.bajo as stock_bajo,
  c.costo_actual, c.margen_pct, c.precio_manual,
  case when c.producto_id is null then null else p.precio_venta - c.costo_actual end as margen_pesos,
  case when c.producto_id is null or p.precio_venta = 0 then null
       else round((p.precio_venta - c.costo_actual)::numeric * 100 / p.precio_venta, 1) end as margen_real_pct,
  case when c.producto_id is null then null else (p.precio_venta < c.costo_actual) end as bajo_costo,
  p.actualizado_en,
  s.vence as vence_proximo,
  p.precio_especial,
  case when c.producto_id is null or p.precio_especial is null then null else (p.precio_especial < c.costo_actual) end as especial_bajo_costo,
  s.stocks
from public.productos p
left join public.categorias cat on cat.id = p.categoria_id
left join public.marcas m on m.id = p.marca_id
left join public.proveedores pr on pr.id = p.proveedor_id
left join public.producto_costos c on c.producto_id = p.id
cross join lateral (
  select
    coalesce(sum(ss.stock_minimo), 0)::integer as minimo,
    coalesce(bool_or(ss.stock_actual <= ss.stock_minimo and ss.stock_minimo > 0), false) as bajo,
    min(l.vence) as vence,
    coalesce(jsonb_object_agg(ss.sucursal_id, jsonb_build_object('actual', ss.stock_actual, 'minimo', ss.stock_minimo, 'vence', l.vence,
      'iniciado', exists (select 1 from public.lotes li where li.producto_id = ss.producto_id and li.sucursal_id = ss.sucursal_id))), '{}'::jsonb) as stocks
  from public.stock_sucursal ss
  left join lateral (
    select min(lo.fecha_vencimiento) as vence from public.lotes lo
     where lo.producto_id = ss.producto_id and lo.sucursal_id = ss.sucursal_id and lo.cantidad_disponible > 0
  ) l on true
  where ss.producto_id = p.id
) s;

-- El valor del stock lo calcula la pantalla con la misma lista de productos, por sucursal o total.
drop view public.v_valor_stock;
alter table public.productos drop column stock_minimo;

create or replace view public.v_lotes_por_vencer
with (security_invoker = true)
as
select
  l.id as lote_id, l.producto_id, p.nombre as producto, p.unidad_venta, p.unidades_por_bulto,
  l.fecha_vencimiento, l.cantidad_disponible, l.costo_unitario,
  (l.fecha_vencimiento - public.hoy_ar()) as dias,
  l.sucursal_id, s.nombre as sucursal
from public.lotes l
join public.productos p on p.id = l.producto_id
join public.sucursales s on s.id = l.sucursal_id
where l.cantidad_disponible > 0
  and l.fecha_vencimiento is not null
  and l.fecha_vencimiento <= public.hoy_ar() + (select aviso_vencimiento_dias from public.configuracion limit 1)
order by l.fecha_vencimiento asc;

create or replace view public.v_movimientos_stock
with (security_invoker = true)
as
select
  mv.id, mv.fecha, mv.producto_id, p.nombre as producto, p.unidad_venta, p.unidades_por_bulto,
  mv.tipo, mv.cantidad, mv.motivo_ajuste, mv.nota, mv.referencia_id,
  mv.lote_id, l.fecha_vencimiento as lote_vence,
  mv.usuario_id, u.nombre as usuario,
  mv.sucursal_id, s.nombre as sucursal
from public.movimientos_stock mv
join public.productos p on p.id = mv.producto_id
join public.sucursales s on s.id = mv.sucursal_id
left join public.lotes l on l.id = mv.lote_id
left join public.perfiles u on u.id = mv.usuario_id;

create or replace view public.v_compras
with (security_invoker = true)
as
select
  c.id, c.numero, c.fecha, c.proveedor_id, pr.nombre as proveedor, c.total, c.observaciones,
  c.creado_en, c.creado_por, u.nombre as usuario,
  (select count(*) from public.compra_items i where i.compra_id = c.id)::integer as items,
  (select string_agg(i.cantidad || ' x ' || p.nombre, ' · ' order by p.nombre)
     from public.compra_items i join public.productos p on p.id = i.producto_id
    where i.compra_id = c.id) as detalle,
  c.sucursal_id, s.nombre as sucursal
from public.compras c
join public.sucursales s on s.id = c.sucursal_id
left join public.proveedores pr on pr.id = c.proveedor_id
left join public.perfiles u on u.id = c.creado_por;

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
  v.sucursal_id, s.nombre as sucursal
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

-- Una fila por día y sucursal.
create or replace view public.v_ventas_por_dia
with (security_invoker = true)
as
select
  dia,
  count(*)::integer as cantidad,
  sum(total)::bigint as ventas,
  sum(costo_total)::bigint as costo,
  sum(ganancia)::bigint as ganancia,
  sucursal_id
from public.v_ventas
where estado = 'confirmada'
group by dia, sucursal_id;

create or replace view public.v_cc_movimientos
with (security_invoker = true)
as
select
  m.id, m.fecha, m.cliente_id, m.tipo, m.importe, m.venta_id, ve.numero as venta_numero,
  m.medio_pago, m.vence_el, m.nota, m.usuario_id, u.nombre as usuario,
  sum(m.importe) over (partition by m.cliente_id order by m.fecha, m.id) as saldo_acumulado,
  m.sucursal_id, s.nombre as sucursal
from public.cc_movimientos m
left join public.sucursales s on s.id = m.sucursal_id
left join public.ventas ve on ve.id = m.venta_id
left join public.perfiles u on u.id = m.usuario_id;

create or replace view public.v_gastos
with (security_invoker = true)
as
select
  g.id, g.fecha, g.monto, g.categoria_id, c.nombre as categoria, g.medio_pago, g.pagado_a, g.detalle,
  g.anulado, g.anulado_motivo, g.anulado_en, ua.nombre as anulado_por_nombre,
  g.creado_en, g.creado_por, u.nombre as usuario,
  g.sucursal_id, s.nombre as sucursal
from public.gastos g
join public.sucursales s on s.id = g.sucursal_id
left join public.gasto_categorias c on c.id = g.categoria_id
left join public.perfiles u on u.id = g.creado_por
left join public.perfiles ua on ua.id = g.anulado_por;

create or replace view public.v_cajas
with (security_invoker = true)
as
select
  c.id, c.dia, c.efectivo_inicial, c.abierta_en, ua.nombre as abierta_por_nombre,
  c.cerrada_en, uc.nombre as cerrada_por_nombre, c.efectivo_contado, c.diferencia, c.nota_cierre,
  coalesce(c.efectivo_esperado, c.efectivo_inicial + t.efectivo)::bigint as esperado,
  t.ventas, t.devoluciones, t.cobros, t.gastos, t.entradas, t.salidas,
  t.ventas_transferencia, t.cobros_transferencia, t.ventas_cuenta_corriente,
  c.sucursal_id, s.nombre as sucursal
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

-- Último cierre de cada sucursal y lo que se movió después sin caja.
create or replace view public.v_caja_apertura
with (security_invoker = true)
as
select distinct on (c.sucursal_id)
  c.cerrada_en, c.efectivo_contado,
  coalesce((select sum(m.importe) from public.caja_movimientos m
             where m.sucursal_id = c.sucursal_id and m.caja_id is null and m.medio = 'efectivo' and m.fecha > c.cerrada_en), 0)::bigint as sin_caja,
  c.sucursal_id
from public.cajas c
where c.cerrada_en is not null and public.ve_costos()
order by c.sucursal_id, c.cerrada_en desc;

-- ---------------------------------------------------------------------
-- RLS por sucursal. El superusuario ve todas; el resto, solo la suya.
-- El (select ...) hace que el rol y la sucursal se calculen una vez por consulta.
-- ---------------------------------------------------------------------
drop policy ventas_select on public.ventas;
create policy ventas_select on public.ventas for select to authenticated
  using ((select public.es_superusuario()) or sucursal_id = (select public.mi_sucursal()));

drop policy venta_items_select on public.venta_items;
create policy venta_items_select on public.venta_items for select to authenticated
  using ((select public.es_superusuario()) or exists (select 1 from public.ventas v where v.id = venta_id));

drop policy compras_select on public.compras;
create policy compras_select on public.compras for select to authenticated
  using ((select public.es_superusuario()) or ((select public.ve_costos()) and sucursal_id = (select public.mi_sucursal())));

drop policy compra_items_select on public.compra_items;
create policy compra_items_select on public.compra_items for select to authenticated
  using ((select public.es_superusuario()) or exists (select 1 from public.compras c where c.id = compra_id));

drop policy lotes_select on public.lotes;
create policy lotes_select on public.lotes for select to authenticated
  using ((select public.es_superusuario()) or ((select public.ve_costos()) and sucursal_id = (select public.mi_sucursal())));

drop policy movimientos_select on public.movimientos_stock;
create policy movimientos_select on public.movimientos_stock for select to authenticated
  using ((select public.es_superusuario()) or ((select public.ve_costos()) and sucursal_id = (select public.mi_sucursal())));

drop policy gastos_select on public.gastos;
drop policy gastos_insert on public.gastos;
drop policy gastos_update on public.gastos;
create policy gastos_select on public.gastos for select to authenticated
  using ((select public.es_superusuario()) or ((select public.ve_costos()) and sucursal_id = (select public.mi_sucursal())));
create policy gastos_insert on public.gastos for insert to authenticated
  with check ((select public.es_superusuario()) or ((select public.ve_costos()) and sucursal_id = (select public.mi_sucursal())));
create policy gastos_update on public.gastos for update to authenticated
  using ((select public.es_superusuario()) or ((select public.ve_costos()) and sucursal_id = (select public.mi_sucursal())))
  with check ((select public.es_superusuario()) or ((select public.ve_costos()) and sucursal_id = (select public.mi_sucursal())));

drop policy cajas_select on public.cajas;
create policy cajas_select on public.cajas for select to authenticated
  using ((select public.es_superusuario()) or (sucursal_id = (select public.mi_sucursal()) and (cerrada_en is null or (select public.ve_costos()))));

drop policy caja_movimientos_select on public.caja_movimientos;
create policy caja_movimientos_select on public.caja_movimientos for select to authenticated
  using ((select public.es_superusuario())
    or (sucursal_id = (select public.mi_sucursal()) and ((select public.ve_costos()) or exists (select 1 from public.cajas c where c.id = caja_id))));
