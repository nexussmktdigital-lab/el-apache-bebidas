-- =====================================================================
-- Forma de pago "a definir" (pedido del cliente, 19/12/2026).
--
-- El reparto sale con la venta hecha y recién en la entrega el cliente dice
-- cómo paga. Va en un archivo aparte porque un valor nuevo de un enum no se
-- puede usar en la misma transacción que lo crea: lo usa la migración 20.
-- =====================================================================

alter type public.forma_pago add value 'a_definir';
