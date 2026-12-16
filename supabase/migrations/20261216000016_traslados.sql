-- =====================================================================
-- Traslados de mercadería entre sucursales (presupuesto 2026-12-001).
--
-- En una sola transacción baja el stock en el origen (primero lo que vence
-- antes) y sube en el destino con el mismo vencimiento y el mismo costo.
-- No cambia el costo del producto ni el total del negocio.
-- Solo el superusuario. Un traslado no se borra: se hace el contrario.
-- =====================================================================

alter type public.tipo_movimiento add value if not exists 'traslado_salida';
alter type public.tipo_movimiento add value if not exists 'traslado_entrada';

create table public.traslados (
  id          uuid primary key default gen_random_uuid(),
  numero      integer generated always as identity,
  origen_id   uuid not null references public.sucursales (id),
  destino_id  uuid not null references public.sucursales (id),
  nota        text not null default '',
  fecha       timestamptz not null default now(),
  usuario_id  uuid default auth.uid(),
  constraint traslados_distintas check (origen_id <> destino_id)
);
create index traslados_fecha_idx on public.traslados (fecha desc);

create table public.traslado_items (
  traslado_id  uuid not null references public.traslados (id),
  producto_id  uuid not null references public.productos (id),
  cantidad     integer not null check (cantidad > 0),
  primary key (traslado_id, producto_id)
);
create index traslado_items_producto_idx on public.traslado_items (producto_id);

create trigger traslados_mayusculas before insert on public.traslados for each row execute function public.tg_mayusculas('nota');

-- p = { origen_id, destino_id, nota?, items: [{ producto_id, cantidad }] }
create or replace function public.trasladar_stock(p jsonb)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_origen uuid := nullif(p ->> 'origen_id', '')::uuid;
  v_destino uuid := nullif(p ->> 'destino_id', '')::uuid;
  v_id uuid;
  v_numero integer;
  v_item record;
  v_lote record;
begin
  if not public.es_superusuario() then
    raise exception 'No tenés permiso para trasladar mercadería.' using errcode = 'insufficient_privilege';
  end if;
  if v_origen is null or v_destino is null then
    raise exception 'Elegí de dónde sale y a dónde va la mercadería.' using errcode = 'check_violation';
  end if;
  if v_origen = v_destino then
    raise exception 'El origen y el destino tienen que ser distintos.' using errcode = 'check_violation';
  end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then
    raise exception 'Agregá al menos un producto.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(p -> 'items') i where coalesce((i ->> 'cantidad')::integer, 0) <= 0) then
    raise exception 'La cantidad tiene que ser mayor a cero.' using errcode = 'check_violation';
  end if;

  insert into public.traslados (origen_id, destino_id, nota) values (v_origen, v_destino, coalesce(trim(p ->> 'nota'), ''))
  returning id, numero into v_id, v_numero;

  -- Un producto repetido se suma. Siempre en el mismo orden, para que dos traslados a la vez no se traben.
  for v_item in
    select (i ->> 'producto_id')::uuid as producto_id, sum((i ->> 'cantidad')::integer)::integer as cantidad
      from jsonb_array_elements(p -> 'items') i group by 1 order by 1
  loop
    perform public.consumir_stock(v_origen, v_item.producto_id, v_item.cantidad, 'traslado_salida', v_id, null, 'Traslado N.º ' || v_numero);
    insert into public.traslado_items (traslado_id, producto_id, cantidad) values (v_id, v_item.producto_id, v_item.cantidad);

    -- Cada lote que salió entra en el destino con su vencimiento y su costo.
    for v_lote in
      select l.fecha_vencimiento, l.costo_unitario, -m.cantidad as cantidad
        from public.movimientos_stock m join public.lotes l on l.id = m.lote_id
       where m.referencia_id = v_id and m.producto_id = v_item.producto_id and m.tipo = 'traslado_salida'
       order by m.id
    loop
      perform public.ingresar_stock(v_destino, v_item.producto_id, v_lote.cantidad, v_lote.costo_unitario, v_lote.fecha_vencimiento, 'traslado_entrada', v_id, null, null, 'Traslado N.º ' || v_numero);
    end loop;
  end loop;
  return v_numero;
end
$$;
revoke all on function public.trasladar_stock(jsonb) from public, anon;
grant execute on function public.trasladar_stock(jsonb) to authenticated;

-- El superusuario ve todos; administración, los que salen de su sucursal o llegan a ella.
alter table public.traslados enable row level security;
alter table public.traslado_items enable row level security;
create policy traslados_select on public.traslados for select to authenticated
  using ((select public.es_superusuario()) or ((select public.ve_costos()) and (select public.mi_sucursal()) in (origen_id, destino_id)));
create policy traslado_items_select on public.traslado_items for select to authenticated
  using (exists (select 1 from public.traslados t where t.id = traslado_id));

create or replace view public.v_traslados
with (security_invoker = true)
as
select
  t.id, t.numero, t.fecha, t.origen_id, o.nombre as origen, t.destino_id, d.nombre as destino, t.nota, u.nombre as usuario,
  (select sum(i.cantidad) from public.traslado_items i where i.traslado_id = t.id)::integer as bultos,
  (select jsonb_agg(jsonb_build_object('producto', p.nombre, 'unidad_venta', p.unidad_venta, 'unidades_por_bulto', p.unidades_por_bulto, 'cantidad', i.cantidad) order by p.nombre)
     from public.traslado_items i join public.productos p on p.id = i.producto_id where i.traslado_id = t.id) as items
from public.traslados t
join public.sucursales o on o.id = t.origen_id
join public.sucursales d on d.id = t.destino_id
left join public.perfiles u on u.id = t.usuario_id;

revoke all on public.traslados, public.traslado_items, public.v_traslados from anon, authenticated;
grant select on public.traslados, public.traslado_items, public.v_traslados to authenticated;
