-- =====================================================================
-- Todo lo que se escribe se guarda en MAYÚSCULAS (pedido del cliente, 14/12/2026).
--
-- - Fichas (productos, clientes, proveedores, categorías, marcas, categorías de
--   gastos y nombres de usuarios): se pasa a mayúsculas lo ya cargado y todo lo nuevo.
-- - Registros que no se modifican (ventas, compras, gastos, movimientos de stock y
--   de cuenta corriente): lo nuevo se guarda en mayúsculas; lo histórico queda como se cargó.
-- - Quedan afuera: emails (viven en auth.users) y la configuración del negocio
--   (nombre, leyenda y pie del comprobante).
-- =====================================================================

-- upper() ya convierte letras con tilde cuando la base usa una configuración regional UTF-8;
-- el translate asegura lo mismo aunque la base esté en "C".
create or replace function public.mayus(t text)
returns text
language sql
immutable
parallel safe
as $$
  select translate(upper(t), 'áéíóúüñàèìòùâêîôûç', 'ÁÉÍÓÚÜÑÀÈÌÒÙÂÊÎÔÛÇ')
$$;

comment on function public.mayus(text) is 'Mayúsculas con tildes y ñ, sin depender de la configuración regional de la base.';

-- Disparador genérico: recibe los nombres de las columnas de texto a convertir.
-- En una modificación solo toca las columnas que cambiaron, así un registro viejo
-- no se reescribe por un cambio en otra columna.
create or replace function public.tg_mayusculas()
returns trigger
language plpgsql
as $$
declare
  columna text;
  nuevo jsonb := to_jsonb(new);
  viejo jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  cambios jsonb := '{}'::jsonb;
begin
  foreach columna in array tg_argv loop
    if nuevo ->> columna is not null
       and (viejo is null or (nuevo ->> columna) is distinct from (viejo ->> columna))
       and (nuevo ->> columna) is distinct from public.mayus(nuevo ->> columna) then
      cambios := cambios || jsonb_build_object(columna, public.mayus(nuevo ->> columna));
    end if;
  end loop;
  if cambios <> '{}'::jsonb then
    new := jsonb_populate_record(new, cambios);
  end if;
  return new;
end
$$;

-- Fichas: al cargar y al modificar.
create trigger productos_mayusculas before insert or update on public.productos
  for each row execute function public.tg_mayusculas('nombre', 'codigo');
create trigger clientes_mayusculas before insert or update on public.clientes
  for each row execute function public.tg_mayusculas('nombre', 'direccion', 'zona', 'notas');
create trigger proveedores_mayusculas before insert or update on public.proveedores
  for each row execute function public.tg_mayusculas('nombre', 'contacto', 'notas');
create trigger categorias_mayusculas before insert or update on public.categorias
  for each row execute function public.tg_mayusculas('nombre');
create trigger marcas_mayusculas before insert or update on public.marcas
  for each row execute function public.tg_mayusculas('nombre');
create trigger gasto_categorias_mayusculas before insert or update on public.gasto_categorias
  for each row execute function public.tg_mayusculas('nombre');
create trigger perfiles_mayusculas before insert or update on public.perfiles
  for each row execute function public.tg_mayusculas('nombre');

-- Registros: lo nuevo (y el motivo cuando se anula).
create trigger ventas_mayusculas before insert or update on public.ventas
  for each row execute function public.tg_mayusculas('nota', 'motivo_anulacion');
create trigger compras_mayusculas before insert on public.compras
  for each row execute function public.tg_mayusculas('observaciones');
create trigger gastos_mayusculas before insert or update on public.gastos
  for each row execute function public.tg_mayusculas('pagado_a', 'detalle', 'anulado_motivo');
create trigger movimientos_stock_mayusculas before insert on public.movimientos_stock
  for each row execute function public.tg_mayusculas('nota');
create trigger cc_movimientos_mayusculas before insert on public.cc_movimientos
  for each row execute function public.tg_mayusculas('nota');

-- Lo ya cargado en las fichas. Cada cambio queda en la auditoría.
update public.productos set nombre = public.mayus(nombre), codigo = public.mayus(codigo)
  where nombre <> public.mayus(nombre) or codigo <> public.mayus(codigo);
update public.clientes set nombre = public.mayus(nombre), direccion = public.mayus(direccion), zona = public.mayus(zona), notas = public.mayus(notas)
  where nombre <> public.mayus(nombre) or direccion <> public.mayus(direccion) or zona <> public.mayus(zona) or notas <> public.mayus(notas);
update public.proveedores set nombre = public.mayus(nombre), contacto = public.mayus(contacto), notas = public.mayus(notas)
  where nombre <> public.mayus(nombre) or contacto <> public.mayus(contacto) or notas <> public.mayus(notas);
update public.categorias set nombre = public.mayus(nombre) where nombre <> public.mayus(nombre);
update public.marcas set nombre = public.mayus(nombre) where nombre <> public.mayus(nombre);
update public.gasto_categorias set nombre = public.mayus(nombre) where nombre <> public.mayus(nombre);
update public.perfiles set nombre = public.mayus(nombre) where nombre <> public.mayus(nombre);
