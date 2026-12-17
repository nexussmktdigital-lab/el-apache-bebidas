# Plan: segunda sucursal (Liceo) y pedidos del 14/12/2026

**Estado al 16/12/2026:** fases 1, 2 y 3 hechas y probadas en esta máquina. Falta aplicarlas en producción, con OK aparte: los pasos están en `docs/puesta-en-marcha.md`, sección 8.

## Qué entra en cada contrato

| Pedido | Dónde entra |
|---|---|
| Sucursal Liceo: stock por sucursal, ventas, compras y gastos por sucursal, traslados, permisos, informes por sucursal y consolidado | Presupuesto 2026-12-001, aprobado ($ 840.000) |
| Buscador por tipeo para elegir el producto en Ingreso de mercadería y Ajuste de stock | Ajuste menor, dentro del mantenimiento |
| Nombres de productos y clientes en MAYÚSCULAS | Ajuste menor, dentro del mantenimiento |
| Ventas del día con el detalle de cada una | Ajuste menor: la lista de Ventas ya tiene "Hoy"; se suma desplegar los productos de cada venta |
| Listas de clientes con precios especiales | **Fuera de los dos contratos**: la cláusula 2 excluye "varias listas de precios por cliente" |
| Apertura y cierre de caja diaria | **Fuera de los dos contratos**: la cláusula 2 excluye el "arqueo de caja" |

## Decisiones (14/12/2026)

**Sucursales y depósito**
- Son dos sucursales.
  - Alta Córdoba es el depósito: hace el reparto y también vende al público.
  - Liceo solo vende al público.
- No hay un tercer lugar con stock propio, así que se saca `tipo` de `sucursales`.

**Usuarios y permisos**
- Los encargados ven el stock de la otra sucursal y nada más: ni ventas, ni gastos, ni clientes de la otra.
- Solo Lorenzo carga ingresos de mercadería y traslados entre sucursales. Administración deja de cargar compras.
- Ventas y cobros sigue igual.
- El 17/12/2026 Lorenzo pidió que Patricia también abra y cierre la caja y cargue gastos. Se hizo un rol aparte, **Ventas, caja y gastos**, para no habilitárselo a las vendedoras de Liceo.

**Arranque de Liceo**
- Los stocks y los mínimos arrancan en 0.
- Usuarios (16/12/2026): Lorenzo es superusuario de las dos sucursales y hay dos personas en Liceo, solo con Ventas y cobros. No hay administración en Liceo, así que la caja, los gastos y los clientes nuevos de esa sucursal los carga Lorenzo.

**Mayúsculas**
- Se pasa a mayúsculas todo lo ya cargado, y todo lo que se escriba de ahora en más se guarda en mayúsculas.
- Quedan afuera los emails y la Configuración del negocio (nombre, leyenda y pie del comprobante).

**Cliente que llama a Liceo y retira o recibe por Alta Córdoba** (confirmado el 16/12/2026)
- Clientes y cuentas corrientes son compartidos: un solo listado y un solo saldo por cliente.
- La venta la carga la sucursal de donde sale la mercadería. Liceo le pasa el pedido a Alta Córdoba y la venta se carga allá, así baja el stock que realmente se entrega.
- Un cobro de cuenta corriente se puede registrar en cualquiera de las dos y queda marcado en la sucursal que recibió la plata.

## Fases

### Fase A. Ajustes menores (primero, sin tocar la estructura de la base)

- **Buscador de productos en Ingreso de mercadería y en Ajuste de stock.** Hoy se elige el producto en una lista desplegable. Pasa a un campo donde se tipea y se filtra al instante, igual que en Vender.
  - No hace falta pedirle nada al servidor en cada tecla: los productos ya están cargados en la pantalla, así que filtra más rápido que una búsqueda "con ajax".
- **MAYÚSCULAS.**
  - Un disparador en la base guarda en mayúsculas el nombre de productos y clientes, se carguen a mano, por Excel o por importación.
  - Una migración pasa a mayúsculas los nombres que ya están cargados. Cambia datos reales, así que necesita tu OK antes del `db push`.
- **Ventas del día.** En la lista de Ventas, cada venta se despliega y muestra sus productos, cantidades y precios. Se suman los totales del día por forma de pago.

### Fase 1. Estructura de sucursales

- Nueva tabla `sucursales`. Se cargan Alta Córdoba y Liceo.
- Todo lo que ya existe (stock, lotes, ventas, compras y gastos) queda asignado a Alta Córdoba.
- **Productos y precios siguen siendo uno solo para todo el negocio.** Liceo arranca con los mismos productos y stock 0, como pidió el cliente.
- Stock y mínimo por sucursal: cada lote pertenece a una sucursal y el FEFO se aplica dentro de cada local.

### Fase 2. Operación por sucursal

- Cada usuario entra y ya está en su sucursal. Vende, carga compras y gastos y ajusta stock solo ahí.
- Lorenzo tiene arriba un selector: Alta Córdoba, Liceo o Todas.
- **Traslados**:
  1. Se elige origen, destino, productos y cantidades.
  2. En una sola transacción baja el stock en origen (FEFO) y sube en destino, con el mismo vencimiento y el mismo costo.
  3. Queda el historial con número, fecha y usuario.
- Comprobante con el nombre de la sucursal.

### Fase 3. Informes y puesta en marcha

- Informes, Inicio y Excel por sucursal y consolidados (Todas), con la comparación de períodos que ya existe.
- Avisos de stock mínimo y de vencimientos por sucursal.
- Usuarios de Liceo y carga del stock inicial: el stock que se cargue o se traslade desde Alta Córdoba.
- Manual actualizado.

### Fase B. Solo si se cotiza y se aprueba aparte

- **Precio especial** (definido con el usuario el 15/12/2026; diseño completo en la sección "Precio especial").
- **Caja diaria** (hecha el 15/12/2026; diseño completo en la sección "Caja diaria").

## Cambios en la base (fases 1 y 2)

```
sucursales           id, nombre, direccion, activo
perfiles             + sucursal_id   (null = todas; solo superusuario)
stock_sucursal       producto_id, sucursal_id, stock_actual, stock_minimo   (stock_actual derivado, nunca negativo)
lotes                + sucursal_id
movimientos_stock    + sucursal_id; tipos nuevos: traslado_salida, traslado_entrada
traslados            id, numero, origen_id, destino_id, fecha, nota, usuario
traslado_items       traslado_id, producto_id, cantidad
ventas, compras, gastos   + sucursal_id (not null; lo pone el servidor según el usuario)
productos            stock_actual pasa a ser el total de las sucursales (para el consolidado)
```

- Funciones que cambian: `confirmar_venta`, `anular_venta`, `registrar_compra`, `ajustar_stock`, `cargar_stock_inicial`, `consumir_stock`, `ingresar_stock`, `balance`, `productos_mas_vendidos` y `ventas_por_categoria`.
- Función nueva: `trasladar_stock`, en una sola transacción.
- Las reglas de siempre no cambian: el stock solo cambia por movimientos y nunca es negativo, la venta es una transacción, nada se borra y todo queda en la auditoría.

## Permisos propuestos

| | Superusuario (Lorenzo) | Administración | Ventas y cobros |
|---|---|---|---|
| Sucursales que ve | Todas, con selector | La suya | La suya |
| Ventas y gastos | Todas | De su sucursal | Ventas y cobros de su sucursal (como hoy) |
| Stock de la otra sucursal | Sí | Solo ver | Solo ver |
| Ingresos de mercadería y traslados | Sí | No | No |
| Informes por sucursal y consolidado | Sí | No (como hoy) | No |

Las reglas se aplican en la base con RLS, por `sucursal_id`: un usuario de Liceo no recibe del servidor las ventas de Alta Córdoba.

## Cómo se publica

1. Pruebas automáticas con Postgres embebido. Se suman pruebas de stock por sucursal, traslados y permisos.
2. Copia de seguridad justo antes de cada migración.
3. `db push` a producción **solo con tu OK en cada uno**.
4. Las migraciones se hacen de forma que Alta Córdoba siga vendiendo sin cortes: primero se agrega la estructura con todo asignado a Alta Córdoba y después se activan las pantallas.

## Precio especial (propuesta del 15/12/2026)

Cada producto tiene tres precios: costo, precio de venta normal y **precio especial**, que se pone a mano. Algunos clientes están marcados como **cliente con precio especial**. Cuando se le vende a uno de esos clientes, el sistema usa el precio especial de cada producto sin que nadie tenga que hacer nada.

**Decisiones del usuario (15/12/2026)**

- Hay una sola lista de clientes con precio especial.
- Los precios especiales se cambian siempre a mano. El aumento por porcentaje no los toca.

**Cómo funciona**

- **Producto:** en la ficha aparece el campo "Precio especial", opcional.
  - Si un producto no tiene precio especial, a estos clientes se les cobra el precio normal.
  - Si el precio especial queda por debajo del costo, aparece el mismo aviso que con el precio normal.
- **Cliente:** en la ficha aparece la casilla "Precio especial". En Cuentas corrientes se puede filtrar para ver solo esos clientes.
- **Vender:**
  - Al elegir un cliente con precio especial, los precios del carrito cambian solos y cada renglón muestra la etiqueta "precio especial".
  - Si se saca el cliente, vuelven los precios normales.
- **El servidor decide el precio:** `confirmar_venta` toma el precio especial si el cliente está marcado y el producto lo tiene. Así nadie puede forzar un precio desde el navegador. La venta guarda el precio cobrado, como hoy.
- **Lo demás:**
  - El comprobante, el mensaje de WhatsApp, la ganancia y los informes usan el precio que se cobró.
  - El Excel de productos suma la columna "Precio especial".
  - El precio especial es el mismo en las dos sucursales.

**Cambios en la base**

```
productos          + precio_especial bigint null   (a mano; null = no tiene)
clientes           + precio_especial boolean not null default false
precios_historial  + precio_especial               (queda el historial de cada cambio)
v_productos        + precio_especial
confirmar_venta    usa el precio especial cuando corresponde
```

**Permisos**

| | Superusuario | Administración | Ventas y cobros |
|---|---|---|---|
| Poner o cambiar el precio especial | Sí | Sí | No |
| Marcar un cliente con precio especial | Sí | Sí | No |
| Vender con precio especial | Sí, automático | Sí, automático | Sí, automático |

## Caja diaria (hecha el 15/12/2026)

Cada día se abre la caja con el efectivo que hay y se cierra contando lo que quedó. El sistema calcula cuánto efectivo tendría que haber y guarda la diferencia.

**Definiciones**

- Una sola caja por local: el efectivo que cobra Patricia entra en la misma.
- Se puede vender y cobrar con la caja cerrada, con un aviso. Ese efectivo queda sin caja y se suma a lo que se propone al abrir.
- Abren, cierran, cargan movimientos y ven el historial Lorenzo y Thiago. Patricia ve solo la caja abierta, sin el detalle de los gastos.
- Una caja cerrada no se modifica.

**Cómo está hecho** (migración `20261215000014_caja_diaria.sql`)

```
cajas              una fila por caja; una sola abierta a la vez
caja_movimientos   libro de movimientos: no se modifica ni se borra
abrir_caja · movimiento_caja · cerrar_caja
v_cajas (totales) · v_caja_movimientos · v_caja_apertura (efectivo propuesto)
```

Las ventas, los cobros y los gastos dejan su renglón solos, con disparadores, en la caja que está abierta en ese momento. De una venta de otra caja, solo la anulación en efectivo mueve la caja de hoy; corregir la forma de pago, anular un gasto viejo o cargar un gasto con fecha anterior a la apertura, no.

Con la sucursal Liceo, cada sucursal tiene su caja: se suma `sucursal_id` a `cajas` y el índice de "una sola abierta" pasa a ser por sucursal.
