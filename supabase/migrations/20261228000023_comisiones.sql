-- =====================================================================
-- Comisiones de los empleados.
--
-- El superusuario le pone a cada empleado un porcentaje, distinto para cada
-- uno si quiere. La comisión se calcula sobre el resultado de la sucursal
-- donde trabaja: ventas menos costo de lo vendido menos gastos, el mismo
-- número que muestra el balance.
--
-- Solo el superusuario carga y ve los porcentajes y los importes. Van en
-- una tabla aparte porque el perfil de cada uno lo leen todos.
-- =====================================================================

create table public.comisiones (
  -- El mismo id del perfil: un porcentaje por empleado.
  id              uuid primary key references public.perfiles (id) on delete cascade,
  porcentaje      numeric(5, 2) not null check (porcentaje > 0 and porcentaje <= 100),
  actualizado_en  timestamptz not null default now(),
  actualizado_por uuid
);
comment on table public.comisiones is 'Porcentaje de comisión de cada empleado sobre el resultado de su sucursal. Sin fila: no lleva comisión.';

alter table public.comisiones enable row level security;
-- Se lee solo como superusuario y se escribe solo con guardar_comision.
create policy comisiones_select on public.comisiones for select to authenticated
  using ((select public.es_superusuario()));

create trigger comisiones_auditoria after insert or update or delete on public.comisiones
  for each row execute function public.tg_auditar();

revoke all on public.comisiones from anon, authenticated;
grant select on public.comisiones to authenticated;

-- ---------------------------------------------------------------------
-- Poner, cambiar o sacar el porcentaje de un empleado. Vacío o cero: lo saca.
-- ---------------------------------------------------------------------
create function public.guardar_comision(p_usuario_id uuid, p_porcentaje numeric)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_rol public.rol_usuario;
begin
  if not public.es_superusuario() then
    raise exception 'Solo el superusuario maneja las comisiones.' using errcode = 'insufficient_privilege';
  end if;
  select rol into v_rol from public.perfiles where id = p_usuario_id;
  if v_rol is null then
    raise exception 'El usuario no existe.' using errcode = 'no_data_found';
  end if;
  if v_rol = 'superusuario' then
    raise exception 'El superusuario no lleva comisión.' using errcode = 'check_violation';
  end if;

  if p_porcentaje is null or p_porcentaje = 0 then
    delete from public.comisiones where id = p_usuario_id;
    return;
  end if;
  if p_porcentaje < 0 or p_porcentaje > 100 then
    raise exception 'El porcentaje va de 0 a 100.' using errcode = 'check_violation';
  end if;
  if p_porcentaje <> round(p_porcentaje, 2) then
    raise exception 'El porcentaje admite hasta dos decimales.' using errcode = 'check_violation';
  end if;

  insert into public.comisiones (id, porcentaje, actualizado_por)
  values (p_usuario_id, p_porcentaje, auth.uid())
  on conflict (id) do update
    set porcentaje = excluded.porcentaje, actualizado_en = now(), actualizado_por = auth.uid();
end
$$;

-- ---------------------------------------------------------------------
-- Comisión de cada empleado en un período. Un resultado negativo no da comisión.
-- Lista a los empleados activos, y a los inactivos que todavía tienen porcentaje.
-- ---------------------------------------------------------------------
create function public.comisiones(p_desde date, p_hasta date)
returns table (
  usuario_id uuid,
  nombre text,
  rol public.rol_usuario,
  activo boolean,
  sucursal_id uuid,
  sucursal text,
  porcentaje numeric,
  resultado bigint,
  comision bigint
)
language sql stable security definer set search_path = public
as $$
  with r as (
    select s.id, s.nombre,
           (select coalesce(sum(b.resultado), 0)::bigint from public.balance(p_desde, p_hasta, s.id) b) as resultado
      from public.sucursales s
  )
  select p.id, p.nombre, p.rol, p.activo, r.id, r.nombre, c.porcentaje, r.resultado,
         case when c.porcentaje is null then 0
              else round(greatest(r.resultado, 0) * c.porcentaje / 100)::bigint end
    from public.perfiles p
    join r on r.id = p.sucursal_id
    left join public.comisiones c on c.id = p.id
   where (select public.es_superusuario())
     and p_hasta >= p_desde
     and p_hasta - p_desde <= 400
     and (p.activo or c.id is not null)
   order by r.nombre, p.nombre
$$;

revoke all on function public.guardar_comision(uuid, numeric) from public, anon;
revoke all on function public.comisiones(date, date) from public, anon;
grant execute on function public.guardar_comision(uuid, numeric) to authenticated;
grant execute on function public.comisiones(date, date) to authenticated;
