-- =====================================================================
-- Forma de pago "combinado" (pedido del cliente, 28/12/2026).
--
-- Una venta que se paga con más de un medio: parte en efectivo, parte por
-- transferencia y/o parte a la cuenta corriente. Va en un archivo aparte
-- porque un valor nuevo de un enum no se puede usar en la misma transacción
-- que lo crea: lo usa la migración 22.
-- =====================================================================

alter type public.forma_pago add value 'combinado';
