-- =====================================================================
-- Rol "Ventas, caja y gastos" (pedido del cliente, 17/12/2026).
--
-- Patricia es quien empieza a facturar a la mañana: además de vender y cobrar,
-- abre y cierra la caja y carga gastos. Nada más que eso: no ve costos, no
-- anula, no carga entradas ni salidas a mano, no ve las cajas anteriores y de
-- los gastos ve los que cargó.
-- El rol "Ventas y cobros" no cambia.
-- =====================================================================

-- Un valor nuevo de un enum no se puede usar en la misma transacción que lo crea:
-- por eso abajo el rol se compara como texto.
alter type public.rol_usuario add value 'ventas_caja';

create or replace function public.maneja_caja()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.auth_rol()::text in ('superusuario', 'administracion', 'ventas_caja'), false)
$$;
revoke all on function public.maneja_caja() from public, anon;
grant execute on function public.maneja_caja() to authenticated;

create or replace function public.abrir_caja(p_efectivo_inicial bigint, p_sucursal_id uuid default null)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.maneja_caja() then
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

create or replace function public.cerrar_caja(p_caja_id uuid, p_efectivo_contado bigint, p_nota text default '')
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v public.cajas%rowtype;
  v_esperado bigint;
begin
  if not public.maneja_caja() then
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

-- Último cierre de cada sucursal y lo que se movió después sin caja, para proponer el efectivo al abrir.
-- Corre con los permisos del dueño porque quien abre puede no ver las cajas cerradas: el filtro va acá.
create or replace view public.v_caja_apertura
with (security_invoker = false)
as
select distinct on (c.sucursal_id)
  c.cerrada_en, c.efectivo_contado,
  coalesce((select sum(m.importe) from public.caja_movimientos m
             where m.sucursal_id = c.sucursal_id and m.caja_id is null and m.medio = 'efectivo' and m.fecha > c.cerrada_en), 0)::bigint as sin_caja,
  c.sucursal_id
from public.cajas c
where c.cerrada_en is not null
  and (select public.maneja_caja())
  and ((select public.es_superusuario()) or c.sucursal_id = (select public.mi_sucursal()))
order by c.sucursal_id, c.cerrada_en desc;

-- Gastos: carga en su sucursal y ve los que cargó. Anular sigue siendo de administración y superusuario.
drop policy gastos_select on public.gastos;
create policy gastos_select on public.gastos for select to authenticated
  using ((select public.es_superusuario())
    or (sucursal_id = (select public.mi_sucursal())
        and ((select public.ve_costos()) or ((select public.maneja_caja()) and creado_por = (select auth.uid())))));
drop policy gastos_insert on public.gastos;
create policy gastos_insert on public.gastos for insert to authenticated
  with check ((select public.es_superusuario()) or ((select public.maneja_caja()) and sucursal_id = (select public.mi_sucursal())));
drop policy gasto_categorias_select on public.gasto_categorias;
create policy gasto_categorias_select on public.gasto_categorias for select to authenticated using (public.maneja_caja());
