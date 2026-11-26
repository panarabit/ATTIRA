# Datos y persistencia

## Demostración

`State` representa productos, variantes y unidades, bloqueos, pedidos y líneas, citas, solicitudes de ajuste, proveedores, órdenes ATTIRA Care, perfiles y movimientos. Cada variante lleva un identificador de talla y medidas en cm. Cada unidad se identifica aunque comparta producto y talla con otras. La modalidad diferencia existencias de compra y alquiler.

- Alquiler usa fechas locales ISO `YYYY-MM-DD` y tramos inclusivos. Se añade un día antes y uno después a ambas reservas para respetar sus márgenes.
- Unidades en alquiler o reservadas pueden aparecer disponibles para un tramo posterior. Unidades sin control vigente, retiradas o en reparación quedan fuera del cálculo.
- La compra se asigna por unidad. Los precios se almacenan en centavos DOP.
- La devolución abre un registro de inspección para cada unidad alquilada. Una orden devuelta se completa después de que se liberen todas sus prendas.
- Alta de cita con capacidad de dos y sin bloqueo de stock. Los bloqueos de inventario administrativos son explícitos y fechados.

## PostgreSQL para conexión futura

La [migración inicial](../supabase/migrations/202611260001_core.sql) crea perfiles, consentimiento y medidas, asignación de roles, productos, variantes, unidades, reservas y ocupación. Usa relaciones, índices, restricciones, RLS y un RPC autenticado para crear bloqueos de 15 minutos de alquiler. La exclusión GiST por unidad y rango impide solapamientos de ocupación activa, incluso con escrituras concurrentes. Cálculos y precios se obtienen de las variantes en servidor. La secuencia y los permisos de producción requieren validación en Supabase antes de habilitarla. [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) · [Rangos PostgreSQL](https://www.postgresql.org/docs/15/rangetypes.html)

```text
auth.users → perfiles → medidas
auth.users → staff
productos → variantes → unidades → ocupación ← reservas ← auth.users
```

Quedan por conectar confirmación y pago, compra, órdenes de cuidado, citas, ajustes, logística, datos iniciales comerciales y auditoría de servidor. La demo se carga de manera reproducible a partir de `src/data/demo.ts`. Producción requiere una carga separada de datos verificados y operaciones de backend para estados e intervalos.
