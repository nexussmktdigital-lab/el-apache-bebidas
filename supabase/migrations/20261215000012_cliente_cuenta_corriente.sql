-- =====================================================================
-- Cliente de cuenta corriente (pedido del cliente, 15/12/2026).
--
-- Marca en la ficha del cliente. Al vender, la pantalla pone sola la cuenta
-- corriente y pide confirmación si se le quiere cobrar de contado.
-- No cambia cómo se registran las ventas.
-- =====================================================================

alter table public.clientes
  add column cuenta_corriente boolean not null default false;
comment on column public.clientes.cuenta_corriente is 'Cliente de cuenta corriente: al venderle, la forma de pago arranca en cuenta corriente.';

-- Los que ya usaron la cuenta corriente quedan marcados.
update public.clientes c
   set cuenta_corriente = true
 where exists (select 1 from public.cc_movimientos m where m.cliente_id = c.id);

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
  c.precio_especial, c.cuenta_corriente
from public.clientes c
left join saldos s on s.cliente_id = c.id
left join pendientes p on p.cliente_id = c.id;
