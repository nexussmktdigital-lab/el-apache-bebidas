export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      auditoria: {
        Row: {
          accion: string
          antes: Json | null
          despues: Json | null
          fecha: string
          id: number
          registro_id: string
          tabla: string
          usuario_id: string | null
        }
        Insert: {
          accion: string
          antes?: Json | null
          despues?: Json | null
          fecha?: string
          id?: never
          registro_id: string
          tabla: string
          usuario_id?: string | null
        }
        Update: {
          accion?: string
          antes?: Json | null
          despues?: Json | null
          fecha?: string
          id?: never
          registro_id?: string
          tabla?: string
          usuario_id?: string | null
        }
        Relationships: []
      }
      caja_movimientos: {
        Row: {
          caja_id: string | null
          cc_movimiento_id: number | null
          fecha: string
          gasto_id: string | null
          id: number
          importe: number
          medio: Database["public"]["Enums"]["forma_pago"]
          motivo: string
          origen: Database["public"]["Enums"]["origen_caja"]
          sucursal_id: string
          usuario_id: string | null
          venta_id: string | null
        }
        Insert: {
          caja_id?: string | null
          cc_movimiento_id?: number | null
          fecha?: string
          gasto_id?: string | null
          id?: number
          importe: number
          medio: Database["public"]["Enums"]["forma_pago"]
          motivo?: string
          origen: Database["public"]["Enums"]["origen_caja"]
          sucursal_id: string
          usuario_id?: string | null
          venta_id?: string | null
        }
        Update: {
          caja_id?: string | null
          cc_movimiento_id?: number | null
          fecha?: string
          gasto_id?: string | null
          id?: number
          importe?: number
          medio?: Database["public"]["Enums"]["forma_pago"]
          motivo?: string
          origen?: Database["public"]["Enums"]["origen_caja"]
          sucursal_id?: string
          usuario_id?: string | null
          venta_id?: string | null
        }
        Relationships: []
      }
      cajas: {
        Row: {
          abierta_en: string
          abierta_por: string | null
          cerrada_en: string | null
          cerrada_por: string | null
          dia: string
          diferencia: number | null
          efectivo_contado: number | null
          efectivo_esperado: number | null
          efectivo_inicial: number
          efectivo_retirado: number
          id: string
          nota_cierre: string
          sucursal_id: string
        }
        Insert: {
          abierta_en?: string
          abierta_por?: string | null
          cerrada_en?: string | null
          cerrada_por?: string | null
          dia?: string
          efectivo_contado?: number | null
          efectivo_esperado?: number | null
          efectivo_inicial: number
          efectivo_retirado?: number
          id?: string
          nota_cierre?: string
          sucursal_id: string
        }
        Update: {
          abierta_en?: string
          abierta_por?: string | null
          cerrada_en?: string | null
          cerrada_por?: string | null
          dia?: string
          efectivo_contado?: number | null
          efectivo_esperado?: number | null
          efectivo_inicial?: number
          efectivo_retirado?: number
          id?: string
          nota_cierre?: string
          sucursal_id?: string
        }
        Relationships: []
      }
      categorias: {
        Row: {
          activo: boolean
          actualizado_en: string
          actualizado_por: string | null
          creado_en: string
          creado_por: string | null
          id: string
          nombre: string
        }
        Insert: {
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          id?: string
          nombre: string
        }
        Update: {
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      cc_movimientos: {
        Row: {
          cliente_id: string
          fecha: string
          id: number
          importe: number
          medio_pago: Database["public"]["Enums"]["forma_pago"] | null
          nota: string
          sucursal_id: string | null
          tipo: Database["public"]["Enums"]["tipo_cc"]
          usuario_id: string | null
          vence_el: string | null
          venta_id: string | null
        }
        Insert: {
          cliente_id: string
          fecha?: string
          id?: never
          importe: number
          medio_pago?: Database["public"]["Enums"]["forma_pago"] | null
          nota?: string
          sucursal_id?: string | null
          tipo: Database["public"]["Enums"]["tipo_cc"]
          usuario_id?: string | null
          vence_el?: string | null
          venta_id?: string | null
        }
        Update: {
          cliente_id?: string
          fecha?: string
          id?: never
          importe?: number
          medio_pago?: Database["public"]["Enums"]["forma_pago"] | null
          nota?: string
          sucursal_id?: string | null
          tipo?: Database["public"]["Enums"]["tipo_cc"]
          usuario_id?: string | null
          vence_el?: string | null
          venta_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cc_movimientos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_movimientos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "v_clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_movimientos_venta_id_fkey"
            columns: ["venta_id"]
            isOneToOne: false
            referencedRelation: "v_ventas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_movimientos_venta_id_fkey"
            columns: ["venta_id"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["id"]
          },
        ]
      }
      clientes: {
        Row: {
          precio_especial: boolean
          activo: boolean
          actualizado_en: string
          actualizado_por: string | null
          creado_en: string
          creado_por: string | null
          cuenta_corriente: boolean
          cuit: string
          direccion: string
          id: string
          nombre: string
          notas: string
          telefono: string
          zona: string
        }
        Insert: {
          precio_especial?: boolean
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          cuenta_corriente?: boolean
          cuit?: string
          direccion?: string
          id?: string
          nombre: string
          notas?: string
          telefono?: string
          zona?: string
        }
        Update: {
          precio_especial?: boolean
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          cuenta_corriente?: boolean
          cuit?: string
          direccion?: string
          id?: string
          nombre?: string
          notas?: string
          telefono?: string
          zona?: string
        }
        Relationships: []
      }
      compra_items: {
        Row: {
          cantidad: number
          compra_id: string
          costo_unitario: number
          fecha_vencimiento: string | null
          id: string
          producto_id: string
          subtotal: number | null
        }
        Insert: {
          cantidad: number
          compra_id: string
          costo_unitario: number
          fecha_vencimiento?: string | null
          id?: string
          producto_id: string
          subtotal?: number | null
        }
        Update: {
          cantidad?: number
          compra_id?: string
          costo_unitario?: number
          fecha_vencimiento?: string | null
          id?: string
          producto_id?: string
          subtotal?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "compra_items_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "compras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_items_compra_id_fkey"
            columns: ["compra_id"]
            isOneToOne: false
            referencedRelation: "v_compras"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_items_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "compra_items_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "v_productos"
            referencedColumns: ["id"]
          },
        ]
      }
      comisiones: {
        Row: {
          actualizado_en: string
          actualizado_por: string | null
          id: string
          porcentaje: number
        }
        Insert: {
          actualizado_en?: string
          actualizado_por?: string | null
          id: string
          porcentaje: number
        }
        Update: {
          actualizado_en?: string
          actualizado_por?: string | null
          id?: string
          porcentaje?: number
        }
        Relationships: []
      }
      compras: {
        Row: {
          actualizado_en: string
          actualizado_por: string | null
          creado_en: string
          creado_por: string | null
          fecha: string
          id: string
          numero: number
          observaciones: string
          proveedor_id: string | null
          sucursal_id: string
          total: number
        }
        Insert: {
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          fecha?: string
          id?: string
          numero?: never
          observaciones?: string
          proveedor_id?: string | null
          sucursal_id: string
          total?: number
        }
        Update: {
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          fecha?: string
          id?: string
          numero?: never
          observaciones?: string
          proveedor_id?: string | null
          sucursal_id?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "compras_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      configuracion: {
        Row: {
          actualizado_en: string
          actualizado_por: string | null
          aviso_cc_dias: number
          aviso_vencimiento_dias: number
          comprobante_mostrar_datos: boolean
          cuit: string
          direccion: string
          id: boolean
          leyenda_comprobante: string
          mensaje_whatsapp: string
          nombre_negocio: string
          pie_comprobante: string
          plazo_cc_dias: number
          redondeo_precio: number
          sucursal: string
          telefono: string
        }
        Insert: {
          actualizado_en?: string
          actualizado_por?: string | null
          aviso_cc_dias?: number
          aviso_vencimiento_dias?: number
          comprobante_mostrar_datos?: boolean
          cuit?: string
          direccion?: string
          id?: boolean
          leyenda_comprobante?: string
          mensaje_whatsapp?: string
          nombre_negocio?: string
          pie_comprobante?: string
          plazo_cc_dias?: number
          redondeo_precio?: number
          sucursal?: string
          telefono?: string
        }
        Update: {
          actualizado_en?: string
          actualizado_por?: string | null
          aviso_cc_dias?: number
          aviso_vencimiento_dias?: number
          comprobante_mostrar_datos?: boolean
          cuit?: string
          direccion?: string
          id?: boolean
          leyenda_comprobante?: string
          mensaje_whatsapp?: string
          nombre_negocio?: string
          pie_comprobante?: string
          plazo_cc_dias?: number
          redondeo_precio?: number
          sucursal?: string
          telefono?: string
        }
        Relationships: [
          {
            foreignKeyName: "configuracion_actualizado_por_fkey"
            columns: ["actualizado_por"]
            isOneToOne: false
            referencedRelation: "perfiles"
            referencedColumns: ["id"]
          },
        ]
      }
      gasto_categorias: {
        Row: {
          activo: boolean
          actualizado_en: string
          actualizado_por: string | null
          creado_en: string
          creado_por: string | null
          id: string
          nombre: string
        }
        Insert: {
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          id?: string
          nombre: string
        }
        Update: {
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      gastos: {
        Row: {
          actualizado_en: string
          actualizado_por: string | null
          anulado: boolean
          anulado_en: string | null
          anulado_motivo: string | null
          anulado_por: string | null
          categoria_id: string | null
          creado_en: string
          creado_por: string | null
          detalle: string
          fecha: string
          id: string
          medio_pago: Database["public"]["Enums"]["forma_pago"]
          monto: number
          pagado_a: string
          sucursal_id: string
        }
        Insert: {
          actualizado_en?: string
          actualizado_por?: string | null
          anulado?: boolean
          anulado_en?: string | null
          anulado_motivo?: string | null
          anulado_por?: string | null
          categoria_id?: string | null
          creado_en?: string
          creado_por?: string | null
          detalle?: string
          fecha?: string
          id?: string
          medio_pago?: Database["public"]["Enums"]["forma_pago"]
          monto: number
          pagado_a?: string
          sucursal_id?: string
        }
        Update: {
          actualizado_en?: string
          actualizado_por?: string | null
          anulado?: boolean
          anulado_en?: string | null
          anulado_motivo?: string | null
          anulado_por?: string | null
          categoria_id?: string | null
          creado_en?: string
          creado_por?: string | null
          detalle?: string
          fecha?: string
          id?: string
          medio_pago?: Database["public"]["Enums"]["forma_pago"]
          monto?: number
          pagado_a?: string
          sucursal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "gasto_categorias"
            referencedColumns: ["id"]
          },
        ]
      }
      lotes: {
        Row: {
          cantidad_disponible: number
          cantidad_inicial: number
          compra_item_id: string | null
          costo_unitario: number
          creado_en: string
          creado_por: string | null
          fecha_vencimiento: string | null
          id: string
          producto_id: string
          sucursal_id: string
        }
        Insert: {
          cantidad_disponible: number
          cantidad_inicial: number
          compra_item_id?: string | null
          costo_unitario: number
          creado_en?: string
          creado_por?: string | null
          fecha_vencimiento?: string | null
          id?: string
          producto_id: string
          sucursal_id: string
        }
        Update: {
          cantidad_disponible?: number
          cantidad_inicial?: number
          compra_item_id?: string | null
          costo_unitario?: number
          creado_en?: string
          creado_por?: string | null
          fecha_vencimiento?: string | null
          id?: string
          producto_id?: string
          sucursal_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lotes_compra_item_id_fkey"
            columns: ["compra_item_id"]
            isOneToOne: false
            referencedRelation: "compra_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lotes_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lotes_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "v_productos"
            referencedColumns: ["id"]
          },
        ]
      }
      marcas: {
        Row: {
          activo: boolean
          actualizado_en: string
          actualizado_por: string | null
          creado_en: string
          creado_por: string | null
          id: string
          nombre: string
        }
        Insert: {
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          id?: string
          nombre: string
        }
        Update: {
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          id?: string
          nombre?: string
        }
        Relationships: []
      }
      movimientos_stock: {
        Row: {
          cantidad: number
          fecha: string
          id: number
          lote_id: string | null
          motivo_ajuste: Database["public"]["Enums"]["motivo_ajuste"] | null
          nota: string
          producto_id: string
          referencia_id: string | null
          sucursal_id: string
          tipo: Database["public"]["Enums"]["tipo_movimiento"]
          usuario_id: string | null
        }
        Insert: {
          cantidad: number
          fecha?: string
          id?: never
          lote_id?: string | null
          motivo_ajuste?: Database["public"]["Enums"]["motivo_ajuste"] | null
          nota?: string
          producto_id: string
          referencia_id?: string | null
          sucursal_id: string
          tipo: Database["public"]["Enums"]["tipo_movimiento"]
          usuario_id?: string | null
        }
        Update: {
          cantidad?: number
          fecha?: string
          id?: never
          lote_id?: string | null
          motivo_ajuste?: Database["public"]["Enums"]["motivo_ajuste"] | null
          nota?: string
          producto_id?: string
          referencia_id?: string | null
          sucursal_id?: string
          tipo?: Database["public"]["Enums"]["tipo_movimiento"]
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_stock_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_stock_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "v_lotes_por_vencer"
            referencedColumns: ["lote_id"]
          },
          {
            foreignKeyName: "movimientos_stock_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_stock_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "v_productos"
            referencedColumns: ["id"]
          },
        ]
      }
      perfiles: {
        Row: {
          activo: boolean
          actualizado_en: string
          creado_en: string
          id: string
          nombre: string
          rol: Database["public"]["Enums"]["rol_usuario"]
          sucursal_id: string | null
        }
        Insert: {
          activo?: boolean
          actualizado_en?: string
          creado_en?: string
          id: string
          nombre: string
          rol?: Database["public"]["Enums"]["rol_usuario"]
          sucursal_id?: string | null
        }
        Update: {
          activo?: boolean
          actualizado_en?: string
          creado_en?: string
          id?: string
          nombre?: string
          rol?: Database["public"]["Enums"]["rol_usuario"]
          sucursal_id?: string | null
        }
        Relationships: []
      }
      precios_historial: {
        Row: {
          precio_especial: number | null
          costo: number
          fecha: string
          id: number
          margen_pct: number
          motivo: string
          precio_manual: number | null
          precio_venta: number
          producto_id: string
          usuario_id: string | null
        }
        Insert: {
          precio_especial?: number | null
          costo: number
          fecha?: string
          id?: never
          margen_pct: number
          motivo: string
          precio_manual?: number | null
          precio_venta: number
          producto_id: string
          usuario_id?: string | null
        }
        Update: {
          precio_especial?: number | null
          costo?: number
          fecha?: string
          id?: never
          margen_pct?: number
          motivo?: string
          precio_manual?: number | null
          precio_venta?: number
          producto_id?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "precios_historial_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "precios_historial_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "v_productos"
            referencedColumns: ["id"]
          },
        ]
      }
      producto_costos: {
        Row: {
          actualizado_en: string
          actualizado_por: string | null
          costo_actual: number
          margen_pct: number
          precio_manual: number | null
          producto_id: string
        }
        Insert: {
          actualizado_en?: string
          actualizado_por?: string | null
          costo_actual?: number
          margen_pct?: number
          precio_manual?: number | null
          producto_id: string
        }
        Update: {
          actualizado_en?: string
          actualizado_por?: string | null
          costo_actual?: number
          margen_pct?: number
          precio_manual?: number | null
          producto_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "producto_costos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: true
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "producto_costos_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: true
            referencedRelation: "v_productos"
            referencedColumns: ["id"]
          },
        ]
      }
      productos: {
        Row: {
          precio_especial: number | null
          activo: boolean
          actualizado_en: string
          actualizado_por: string | null
          categoria_id: string | null
          codigo: string | null
          creado_en: string
          creado_por: string | null
          id: string
          marca_id: string | null
          nombre: string
          precio_venta: number
          proveedor_id: string | null
          stock_actual: number
          unidad_venta: Database["public"]["Enums"]["unidad_venta"]
          unidades_por_bulto: number
        }
        Insert: {
          precio_especial?: number | null
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          categoria_id?: string | null
          codigo?: string | null
          creado_en?: string
          creado_por?: string | null
          id?: string
          marca_id?: string | null
          nombre: string
          precio_venta?: number
          proveedor_id?: string | null
          stock_actual?: number
          unidad_venta?: Database["public"]["Enums"]["unidad_venta"]
          unidades_por_bulto?: number
        }
        Update: {
          precio_especial?: number | null
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          categoria_id?: string | null
          codigo?: string | null
          creado_en?: string
          creado_por?: string | null
          id?: string
          marca_id?: string | null
          nombre?: string
          precio_venta?: number
          proveedor_id?: string | null
          stock_actual?: number
          unidad_venta?: Database["public"]["Enums"]["unidad_venta"]
          unidades_por_bulto?: number
        }
        Relationships: [
          {
            foreignKeyName: "productos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "productos_marca_id_fkey"
            columns: ["marca_id"]
            isOneToOne: false
            referencedRelation: "marcas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "productos_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      proveedores: {
        Row: {
          activo: boolean
          actualizado_en: string
          actualizado_por: string | null
          contacto: string
          creado_en: string
          creado_por: string | null
          id: string
          nombre: string
          notas: string
          telefono: string
        }
        Insert: {
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          contacto?: string
          creado_en?: string
          creado_por?: string | null
          id?: string
          nombre: string
          notas?: string
          telefono?: string
        }
        Update: {
          activo?: boolean
          actualizado_en?: string
          actualizado_por?: string | null
          contacto?: string
          creado_en?: string
          creado_por?: string | null
          id?: string
          nombre?: string
          notas?: string
          telefono?: string
        }
        Relationships: []
      }
      stock_sucursal: {
        Row: {
          producto_id: string
          stock_actual: number
          stock_minimo: number
          sucursal_id: string
        }
        Insert: {
          producto_id: string
          stock_actual?: number
          stock_minimo?: number
          sucursal_id: string
        }
        Update: {
          producto_id?: string
          stock_actual?: number
          stock_minimo?: number
          sucursal_id?: string
        }
        Relationships: []
      }
      sucursales: {
        Row: {
          actualizado_en: string
          actualizado_por: string | null
          creado_en: string
          creado_por: string | null
          direccion: string
          id: string
          nombre: string
          principal: boolean
          telefono: string
        }
        Insert: {
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          direccion?: string
          id?: string
          nombre: string
          principal?: boolean
          telefono?: string
        }
        Update: {
          actualizado_en?: string
          actualizado_por?: string | null
          creado_en?: string
          creado_por?: string | null
          direccion?: string
          id?: string
          nombre?: string
          principal?: boolean
          telefono?: string
        }
        Relationships: []
      }
      traslado_items: {
        Row: {
          cantidad: number
          producto_id: string
          traslado_id: string
        }
        Insert: {
          cantidad: number
          producto_id: string
          traslado_id: string
        }
        Update: {
          cantidad?: number
          producto_id?: string
          traslado_id?: string
        }
        Relationships: []
      }
      traslados: {
        Row: {
          destino_id: string
          fecha: string
          id: string
          nota: string
          numero: number
          origen_id: string
          usuario_id: string | null
        }
        Insert: {
          destino_id: string
          fecha?: string
          id?: string
          nota?: string
          numero?: number
          origen_id: string
          usuario_id?: string | null
        }
        Update: {
          destino_id?: string
          fecha?: string
          id?: string
          nota?: string
          numero?: number
          origen_id?: string
          usuario_id?: string | null
        }
        Relationships: []
      }
      venta_item_costos: {
        Row: {
          costo_unitario: number
          venta_item_id: string
        }
        Insert: {
          costo_unitario: number
          venta_item_id: string
        }
        Update: {
          costo_unitario?: number
          venta_item_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venta_item_costos_venta_item_id_fkey"
            columns: ["venta_item_id"]
            isOneToOne: true
            referencedRelation: "venta_items"
            referencedColumns: ["id"]
          },
        ]
      }
      venta_items: {
        Row: {
          precio_especial: boolean
          cantidad: number
          descripcion: string
          id: string
          precio_lista: number | null
          precio_unitario: number
          producto_id: string
          subtotal: number | null
          unidad: string
          venta_id: string
        }
        Insert: {
          precio_especial?: boolean
          cantidad: number
          descripcion: string
          id?: string
          precio_lista?: number | null
          precio_unitario: number
          producto_id: string
          subtotal?: number | null
          unidad?: string
          venta_id: string
        }
        Update: {
          precio_especial?: boolean
          cantidad?: number
          descripcion?: string
          id?: string
          precio_lista?: number | null
          precio_unitario?: number
          producto_id?: string
          subtotal?: number | null
          unidad?: string
          venta_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "venta_items_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venta_items_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "v_productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venta_items_venta_id_fkey"
            columns: ["venta_id"]
            isOneToOne: false
            referencedRelation: "v_ventas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "venta_items_venta_id_fkey"
            columns: ["venta_id"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["id"]
          },
        ]
      }
      ventas: {
        Row: {
          actualizado_en: string
          actualizado_por: string | null
          ajuste: number
          anulada_en: string | null
          anulada_por: string | null
          cliente_id: string | null
          creado_en: string
          creado_por: string | null
          estado: Database["public"]["Enums"]["estado_venta"]
          fecha: string
          forma_pago: Database["public"]["Enums"]["forma_pago"]
          forma_pago_anterior: Database["public"]["Enums"]["forma_pago"] | null
          forma_pago_corregida_en: string | null
          forma_pago_corregida_por: string | null
          forma_pago_motivo: string | null
          id: string
          motivo_anulacion: string | null
          nota: string
          numero: number
          pago_cuenta_corriente: number
          pago_efectivo: number
          pago_transferencia: number
          precio_a_mano: boolean
          sucursal_id: string
          total: number
          vence_el: string | null
        }
        Insert: {
          actualizado_en?: string
          actualizado_por?: string | null
          anulada_en?: string | null
          anulada_por?: string | null
          cliente_id?: string | null
          creado_en?: string
          creado_por?: string | null
          estado?: Database["public"]["Enums"]["estado_venta"]
          fecha?: string
          forma_pago: Database["public"]["Enums"]["forma_pago"]
          forma_pago_anterior?: Database["public"]["Enums"]["forma_pago"] | null
          forma_pago_corregida_en?: string | null
          forma_pago_corregida_por?: string | null
          forma_pago_motivo?: string | null
          id?: string
          motivo_anulacion?: string | null
          nota?: string
          numero?: never
          pago_cuenta_corriente?: number
          pago_efectivo?: number
          pago_transferencia?: number
          sucursal_id: string
          total?: number
          vence_el?: string | null
        }
        Update: {
          actualizado_en?: string
          actualizado_por?: string | null
          anulada_en?: string | null
          anulada_por?: string | null
          cliente_id?: string | null
          creado_en?: string
          creado_por?: string | null
          estado?: Database["public"]["Enums"]["estado_venta"]
          fecha?: string
          forma_pago?: Database["public"]["Enums"]["forma_pago"]
          forma_pago_anterior?: Database["public"]["Enums"]["forma_pago"] | null
          forma_pago_corregida_en?: string | null
          forma_pago_corregida_por?: string | null
          forma_pago_motivo?: string | null
          id?: string
          motivo_anulacion?: string | null
          nota?: string
          numero?: never
          pago_cuenta_corriente?: number
          pago_efectivo?: number
          pago_transferencia?: number
          sucursal_id?: string
          total?: number
          vence_el?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ventas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ventas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "v_clientes"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      v_auditoria: {
        Row: {
          accion: string | null
          antes: Json | null
          despues: Json | null
          fecha: string | null
          id: number | null
          registro_id: string | null
          tabla: string | null
          usuario: string | null
          usuario_id: string | null
        }
        Relationships: []
      }
      v_caja_apertura: {
        Row: {
          cerrada_en: string | null
          efectivo_contado: number | null
          efectivo_retirado: number | null
          sin_caja: number | null
          sucursal_id: string | null
        }
        Relationships: []
      }
      v_caja_movimientos: {
        Row: {
          caja_id: string | null
          cliente: string | null
          fecha: string | null
          gasto_categoria: string | null
          gasto_detalle: string | null
          gasto_pagado_a: string | null
          id: number | null
          importe: number | null
          medio: Database["public"]["Enums"]["forma_pago"] | null
          motivo: string | null
          origen: Database["public"]["Enums"]["origen_caja"] | null
          usuario: string | null
          venta_id: string | null
          venta_numero: number | null
        }
        Relationships: []
      }
      v_cajas: {
        Row: {
          abierta_en: string | null
          abierta_por_nombre: string | null
          cerrada_en: string | null
          cerrada_por_nombre: string | null
          cobros: number | null
          cobros_transferencia: number | null
          devoluciones: number | null
          dia: string | null
          diferencia: number | null
          efectivo_contado: number | null
          efectivo_inicial: number | null
          efectivo_retirado: number | null
          entradas: number | null
          esperado: number | null
          gastos: number | null
          id: string | null
          nota_cierre: string | null
          salidas: number | null
          sucursal: string | null
          sucursal_id: string | null
          ventas: number | null
          ventas_cuenta_corriente: number | null
          ventas_transferencia: number | null
        }
        Relationships: []
      }
      v_cc_movimientos: {
        Row: {
          cliente_id: string | null
          fecha: string | null
          id: number | null
          importe: number | null
          medio_pago: Database["public"]["Enums"]["forma_pago"] | null
          nota: string | null
          saldo_acumulado: number | null
          sucursal: string | null
          sucursal_id: string | null
          tipo: Database["public"]["Enums"]["tipo_cc"] | null
          usuario: string | null
          usuario_id: string | null
          vence_el: string | null
          venta_id: string | null
          venta_numero: number | null
        }
        Relationships: [
          {
            foreignKeyName: "cc_movimientos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_movimientos_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "v_clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_movimientos_venta_id_fkey"
            columns: ["venta_id"]
            isOneToOne: false
            referencedRelation: "v_ventas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cc_movimientos_venta_id_fkey"
            columns: ["venta_id"]
            isOneToOne: false
            referencedRelation: "ventas"
            referencedColumns: ["id"]
          },
        ]
      }
      v_clientes: {
        Row: {
          activo: boolean | null
          actualizado_en: string | null
          creado_en: string | null
          cuenta_corriente: boolean | null
          cuit: string | null
          dias: number | null
          direccion: string | null
          estado: string | null
          id: string | null
          nombre: string | null
          notas: string | null
          precio_especial: boolean | null
          saldo: number | null
          telefono: string | null
          ultimo_pago: string | null
          vence_el: string | null
          zona: string | null
        }
        Relationships: []
      }
      v_compras: {
        Row: {
          creado_en: string | null
          creado_por: string | null
          detalle: string | null
          fecha: string | null
          id: string | null
          items: number | null
          numero: number | null
          observaciones: string | null
          proveedor: string | null
          proveedor_id: string | null
          sucursal: string | null
          sucursal_id: string | null
          total: number | null
          usuario: string | null
        }
        Relationships: [
          {
            foreignKeyName: "compras_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      v_gastos: {
        Row: {
          anulado: boolean | null
          anulado_en: string | null
          anulado_motivo: string | null
          anulado_por_nombre: string | null
          categoria: string | null
          categoria_id: string | null
          creado_en: string | null
          creado_por: string | null
          detalle: string | null
          fecha: string | null
          id: string | null
          medio_pago: Database["public"]["Enums"]["forma_pago"] | null
          monto: number | null
          pagado_a: string | null
          sucursal: string | null
          sucursal_id: string | null
          usuario: string | null
        }
        Relationships: [
          {
            foreignKeyName: "gastos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "gasto_categorias"
            referencedColumns: ["id"]
          },
        ]
      }
      v_lotes_por_vencer: {
        Row: {
          cantidad_disponible: number | null
          costo_unitario: number | null
          dias: number | null
          fecha_vencimiento: string | null
          lote_id: string | null
          producto: string | null
          producto_id: string | null
          sucursal: string | null
          sucursal_id: string | null
          unidad_venta: Database["public"]["Enums"]["unidad_venta"] | null
          unidades_por_bulto: number | null
        }
        Relationships: [
          {
            foreignKeyName: "lotes_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lotes_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "v_productos"
            referencedColumns: ["id"]
          },
        ]
      }
      v_movimientos_stock: {
        Row: {
          cantidad: number | null
          fecha: string | null
          id: number | null
          lote_id: string | null
          lote_vence: string | null
          motivo_ajuste: Database["public"]["Enums"]["motivo_ajuste"] | null
          nota: string | null
          producto: string | null
          producto_id: string | null
          referencia_id: string | null
          sucursal: string | null
          sucursal_id: string | null
          tipo: Database["public"]["Enums"]["tipo_movimiento"] | null
          unidad_venta: Database["public"]["Enums"]["unidad_venta"] | null
          unidades_por_bulto: number | null
          usuario: string | null
          usuario_id: string | null
        }
        Relationships: [
          {
            foreignKeyName: "movimientos_stock_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "lotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_stock_lote_id_fkey"
            columns: ["lote_id"]
            isOneToOne: false
            referencedRelation: "v_lotes_por_vencer"
            referencedColumns: ["lote_id"]
          },
          {
            foreignKeyName: "movimientos_stock_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "productos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "movimientos_stock_producto_id_fkey"
            columns: ["producto_id"]
            isOneToOne: false
            referencedRelation: "v_productos"
            referencedColumns: ["id"]
          },
        ]
      }
      v_productos: {
        Row: {
          activo: boolean | null
          actualizado_en: string | null
          bajo_costo: boolean | null
          categoria: string | null
          categoria_id: string | null
          codigo: string | null
          costo_actual: number | null
          id: string | null
          marca: string | null
          marca_id: string | null
          margen_pct: number | null
          margen_pesos: number | null
          margen_real_pct: number | null
          nombre: string | null
          precio_manual: number | null
          precio_venta: number | null
          proveedor: string | null
          proveedor_id: string | null
          stock_actual: number | null
          stock_bajo: boolean | null
          stock_minimo: number | null
          stocks: Json | null
          unidad_venta: Database["public"]["Enums"]["unidad_venta"] | null
          unidades_por_bulto: number | null
          vence_proximo: string | null
        }
        Relationships: [
          {
            foreignKeyName: "productos_categoria_id_fkey"
            columns: ["categoria_id"]
            isOneToOne: false
            referencedRelation: "categorias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "productos_marca_id_fkey"
            columns: ["marca_id"]
            isOneToOne: false
            referencedRelation: "marcas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "productos_proveedor_id_fkey"
            columns: ["proveedor_id"]
            isOneToOne: false
            referencedRelation: "proveedores"
            referencedColumns: ["id"]
          },
        ]
      }
      v_traslados: {
        Row: {
          bultos: number | null
          destino: string | null
          destino_id: string | null
          fecha: string | null
          id: string | null
          items: Json | null
          nota: string | null
          numero: number | null
          origen: string | null
          origen_id: string | null
          usuario: string | null
        }
        Relationships: []
      }
      v_ventas: {
        Row: {
          ajuste: number | null
          anulada_en: string | null
          anulada_por: string | null
          anulada_por_nombre: string | null
          cliente: string | null
          cliente_id: string | null
          costo_total: number | null
          creado_por: string | null
          detalle: string | null
          dia: string | null
          estado: Database["public"]["Enums"]["estado_venta"] | null
          fecha: string | null
          forma_pago: Database["public"]["Enums"]["forma_pago"] | null
          forma_pago_anterior: Database["public"]["Enums"]["forma_pago"] | null
          forma_pago_corregida_en: string | null
          forma_pago_corregida_por_nombre: string | null
          forma_pago_motivo: string | null
          ganancia: number | null
          id: string | null
          items: number | null
          motivo_anulacion: string | null
          nota: string | null
          numero: number | null
          pago_cuenta_corriente: number | null
          pago_efectivo: number | null
          pago_transferencia: number | null
          precio_a_mano: boolean | null
          sucursal: string | null
          sucursal_id: string | null
          total: number | null
          usuario: string | null
          vence_el: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ventas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "clientes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ventas_cliente_id_fkey"
            columns: ["cliente_id"]
            isOneToOne: false
            referencedRelation: "v_clientes"
            referencedColumns: ["id"]
          },
        ]
      }
      v_ventas_por_dia: {
        Row: {
          cantidad: number | null
          costo: number | null
          dia: string | null
          ganancia: number | null
          sucursal_id: string | null
          ventas: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      abrir_caja: {
        Args: { p_efectivo_inicial: number; p_sucursal_id?: string }
        Returns: string
      }
      ajustar_cc: {
        Args: {
          p_cliente_id: string
          p_importe: number
          p_nota: string
          p_saldo_inicial?: boolean
          p_vence_el?: string
        }
        Returns: number
      }
      ajustar_stock: {
        Args: {
          p_cantidad: number
          p_fecha_vencimiento?: string
          p_lote_id?: string
          p_motivo: Database["public"]["Enums"]["motivo_ajuste"]
          p_nota?: string
          p_producto_id: string
          p_sucursal_id?: string
        }
        Returns: undefined
      }
      anular_venta: {
        Args: { p_motivo: string; p_venta_id: string }
        Returns: undefined
      }
      aumentar_precios: {
        Args: {
          p_categoria_id?: string
          p_pct: number
          p_proveedor_id?: string
        }
        Returns: number
      }
      auth_rol: {
        Args: never
        Returns: Database["public"]["Enums"]["rol_usuario"]
      }
      balance: {
        Args: { p_desde: string; p_hasta: string; p_sucursal_id?: string }
        Returns: {
          costo: number
          dia: string
          ganancia_bruta: number
          gastos: number
          gastos_cantidad: number
          resultado: number
          ventas: number
          ventas_cantidad: number
        }[]
      }
      calcular_precio: {
        Args: {
          costo: number
          margen_pct: number
          precio_manual: number
          redondeo: number
        }
        Returns: number
      }
      cargar_pago_venta: {
        Args: {
          p_cliente_id?: string
          p_forma: Database["public"]["Enums"]["forma_pago"]
          p_pagos?: Json
          p_venta_id: string
        }
        Returns: undefined
      }
      cargar_stock_inicial: {
        Args: {
          p_cantidad: number
          p_costo_unitario?: number
          p_fecha_vencimiento?: string
          p_producto_id: string
          p_sucursal_id?: string
        }
        Returns: undefined
      }
      cargar_stock_sucursal: { Args: { p: Json }; Returns: number }
      comisiones: {
        Args: { p_desde: string; p_hasta: string }
        Returns: {
          activo: boolean
          comision: number
          nombre: string
          porcentaje: number | null
          resultado: number
          rol: Database["public"]["Enums"]["rol_usuario"]
          sucursal: string
          sucursal_id: string
          usuario_id: string
        }[]
      }
      confirmar_venta: { Args: { p: Json }; Returns: string }
      consumir_stock: {
        Args: {
          p_cantidad: number
          p_lote_id?: string
          p_motivo?: Database["public"]["Enums"]["motivo_ajuste"]
          p_nota?: string
          p_producto_id: string
          p_referencia_id?: string
          p_sucursal_id: string
          p_tipo: Database["public"]["Enums"]["tipo_movimiento"]
        }
        Returns: undefined
      }
      es_superusuario: { Args: never; Returns: boolean }
      cerrar_caja: {
        Args: { p_caja_id: string; p_efectivo_contado: number; p_efectivo_queda?: number; p_nota?: string }
        Returns: number
      }
      corregir_forma_pago: {
        Args: {
          p_cliente_id?: string
          p_forma: Database["public"]["Enums"]["forma_pago"]
          p_motivo: string
          p_pagos?: Json
          p_venta_id: string
        }
        Returns: undefined
      }
      fijar_minimo: {
        Args: {
          p_minimo: number
          p_producto_id: string
          p_sucursal_id?: string
        }
        Returns: undefined
      }
      mi_sucursal: { Args: never; Returns: string }
      trasladar_stock: { Args: { p: Json }; Returns: number }
      fecha_ar: { Args: { t: string }; Returns: string }
      guardar_comision: {
        Args: { p_porcentaje: number | null; p_usuario_id: string }
        Returns: undefined
      }
      guardar_producto: { Args: { p: Json }; Returns: string }
      hoy_ar: { Args: never; Returns: string }
      importar_buscar_o_crear: {
        Args: { p_nombre: string; p_tabla: string }
        Returns: string
      }
      importar_clientes: { Args: { p: Json }; Returns: Json }
      importar_productos: { Args: { p: Json }; Returns: Json }
      importar_proveedores: { Args: { p: Json }; Returns: Json }
      ingresar_stock: {
        Args: {
          p_cantidad: number
          p_compra_item_id?: string
          p_costo_unitario: number
          p_fecha_vencimiento: string
          p_motivo?: Database["public"]["Enums"]["motivo_ajuste"]
          p_nota?: string
          p_producto_id: string
          p_referencia_id?: string
          p_sucursal_id: string
          p_tipo: Database["public"]["Enums"]["tipo_movimiento"]
        }
        Returns: string
      }
      mover_cc: {
        Args: {
          p_cliente_id: string
          p_importe: number
          p_medio_pago?: Database["public"]["Enums"]["forma_pago"]
          p_nota?: string
          p_sucursal_id?: string
          p_tipo: Database["public"]["Enums"]["tipo_cc"]
          p_vence_el?: string
          p_venta_id?: string
        }
        Returns: number
      }
      productos_mas_vendidos: {
        Args: { p_desde: string; p_hasta: string; p_limite?: number; p_sucursal_id?: string }
        Returns: {
          cantidad: number
          ganancia: number
          producto: string
          producto_id: string
          stock_actual: number
          stock_bajo: boolean
          unidad: string
          ventas: number
        }[]
      }
      redondear_precio: {
        Args: { redondeo: number; valor: number }
        Returns: number
      }
      redondeo_configurado: { Args: never; Returns: number }
      registrar_compra: { Args: { p: Json }; Returns: string }
      movimiento_caja: {
        Args: { p_monto: number; p_motivo: string; p_tipo: string; p_sucursal_id?: string }
        Returns: number
      }
      registrar_pago: {
        Args: {
          p_cliente_id: string
          p_importe: number
          p_medio: Database["public"]["Enums"]["forma_pago"]
          p_nota?: string
          p_sucursal_id?: string
        }
        Returns: number
      }
      usuario_activo: { Args: never; Returns: boolean }
      ve_costos: { Args: never; Returns: boolean }
      ve_ganancias: { Args: never; Returns: boolean }
      ventas_por_categoria: {
        Args: { p_desde: string; p_hasta: string; p_sucursal_id?: string }
        Returns: {
          categoria: string
          porcentaje: number
          ventas: number
        }[]
      }
    }
    Enums: {
      estado_venta: "confirmada" | "anulada"
      forma_pago:
        | "efectivo"
        | "transferencia"
        | "cuenta_corriente"
        | "a_definir"
        | "combinado"
      motivo_ajuste: "rotura" | "vencido" | "conteo" | "otro"
      origen_caja:
        | "venta"
        | "correccion"
        | "anulacion"
        | "cobro"
        | "gasto"
        | "gasto_anulado"
        | "entrada"
        | "salida"
      rol_usuario: "superusuario" | "administracion" | "reparto" | "ventas_caja"
      tipo_cc: "saldo_inicial" | "venta" | "pago" | "anulacion_venta" | "ajuste"
      tipo_movimiento:
        | "carga_inicial"
        | "compra"
        | "venta"
        | "anulacion_venta"
        | "ajuste"
        | "traslado_salida"
        | "traslado_entrada"
      unidad_venta: "unidad" | "pack" | "caja" | "cajon"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      estado_venta: ["confirmada", "anulada"],
      forma_pago: [
        "efectivo",
        "transferencia",
        "cuenta_corriente",
        "a_definir",
        "combinado",
      ],
      motivo_ajuste: ["rotura", "vencido", "conteo", "otro"],
      origen_caja: [
        "venta",
        "correccion",
        "anulacion",
        "cobro",
        "gasto",
        "gasto_anulado",
        "entrada",
        "salida",
      ],
      rol_usuario: ["superusuario", "administracion", "reparto", "ventas_caja"],
      tipo_cc: ["saldo_inicial", "venta", "pago", "anulacion_venta", "ajuste"],
      tipo_movimiento: [
        "carga_inicial",
        "compra",
        "venta",
        "anulacion_venta",
        "ajuste",
        "traslado_salida",
        "traslado_entrada",
      ],
      unidad_venta: ["unidad", "pack", "caja", "cajon"],
    },
  },
} as const
