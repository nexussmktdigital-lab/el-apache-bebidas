import { fecha } from '@/lib/formato'
import type { HojaExcel } from '@/lib/excel'
import { etiquetaUnidad, type ProductoVista, type Sucursal } from '@/tipos/supabase'

/** Lista de productos para Excel, con el stock de cada sucursal. Costos y márgenes solo si el rol los ve. */
export function hojaProductos(filas: ProductoVista[], ve: { veCostos: boolean; veGanancias: boolean }, donde: { nombre: string; sucursales: Sucursal[] }): HojaExcel<ProductoVista> {
  return {
    nombre: 'Productos',
    titulo: [`El Apache Bebidas · Productos y stock · ${donde.nombre}`, `Al ${fecha(new Date())}`],
    filas,
    columnas: [
      { titulo: 'Producto', valor: (p) => p.nombre, ancho: 34 },
      { titulo: 'Código', valor: (p) => p.codigo, ancho: 14 },
      { titulo: 'Categoría', valor: (p) => p.categoria, ancho: 16 },
      { titulo: 'Marca', valor: (p) => p.marca, ancho: 14 },
      { titulo: 'Proveedor', valor: (p) => p.proveedor, ancho: 18 },
      { titulo: 'Unidad de venta', valor: (p) => etiquetaUnidad(p.unidad_venta, p.unidades_por_bulto), ancho: 15 },
      { titulo: 'Stock', valor: (p) => p.stock_actual, tipo: 'numero', ancho: 9 },
      { titulo: 'Mínimo', valor: (p) => p.stock_minimo, tipo: 'numero', ancho: 9 },
      ...donde.sucursales.map((s): HojaExcel<ProductoVista>['columnas'][number] => ({ titulo: `Stock ${s.nombre}`, valor: (p) => p.stocks[s.id]?.actual ?? 0, tipo: 'numero', ancho: s.nombre.length + 8 })),
      ...(ve.veCostos
        ? ([
            { titulo: 'Costo por bulto', valor: (p) => p.costo_actual, tipo: 'pesos', ancho: 15 },
            { titulo: 'Costo por unidad', valor: (p) => (p.costo_actual == null ? null : Math.round(p.costo_actual / Math.max(1, p.unidades_por_bulto))), tipo: 'pesos', ancho: 16 },
            { titulo: '% ganancia', valor: (p) => (p.precio_manual != null ? null : p.margen_pct), tipo: 'porcentaje', ancho: 11 },
          ] as HojaExcel<ProductoVista>['columnas'])
        : []),
      { titulo: 'Precio de venta', valor: (p) => p.precio_venta, tipo: 'pesos', ancho: 15 },
      { titulo: 'Precio especial', valor: (p) => p.precio_especial, tipo: 'pesos', ancho: 15 },
      ...(ve.veCostos ? ([{ titulo: 'Precio a mano', valor: (p) => (p.precio_manual != null ? 'Sí' : 'No'), ancho: 13 }] as HojaExcel<ProductoVista>['columnas']) : []),
      ...(ve.veGanancias
        ? ([
            { titulo: 'Margen en pesos', valor: (p) => p.margen_pesos, tipo: 'pesos', ancho: 15 },
            { titulo: 'Margen %', valor: (p) => p.margen_real_pct, tipo: 'porcentaje', ancho: 10 },
          ] as HojaExcel<ProductoVista>['columnas'])
        : []),
      { titulo: 'Avisos', valor: (p) => [p.stock_bajo && 'Stock en el mínimo', p.bajo_costo && 'Precio bajo costo', p.especial_bajo_costo && 'Precio especial bajo costo'].filter(Boolean).join(' · '), ancho: 22 },
      { titulo: 'Próximo vencimiento', valor: (p) => p.vence_proximo, tipo: 'fecha', ancho: 18 },
      { titulo: 'Estado', valor: (p) => (p.activo ? 'Activo' : 'Desactivado'), ancho: 12 },
    ],
  }
}
