# Arquitectura

El frontend es Vite, React y TypeScript estricto. React Router resuelve las rutas y carga los módulos de función por demanda. El sistema visual usa CSS, tokens CSS globales, fuentes variables locales y componentes compartidos. El catálogo de 38 modelos y las reglas caben en el cliente. Las dependencias de estado, formularios y solicitudes remotas se pueden incorporar al conectar servicios.

```text
Rutas → funciones de cliente y administración → reglas de dominio
                                  ↓
                        contrato Repository demo
                                  ↓
                            LocalRepository
```

- `src/features/discovery` controla descubrimiento y catálogo.
- `src/features/fitting` renderiza avatar, edición de medidas y comparación.
- `src/features/commerce` concentra asesoría, carrito y confirmación.
- `src/features/account` organiza perfiles, armario, agenda y solicitudes.
- `src/features/admin` presenta roles y operaciones del showroom.
- `src/domain` contiene tipos, disponibilidad, recomendaciones y transiciones.
- `src/data` contiene catálogo ficticio, estado inicial y adaptador local.
- `supabase/migrations` contiene el esquema conectado inicial. El futuro adaptador remoto debe sustituir las transacciones locales por comandos de servidor autenticados, con resultados tipados.

Cada mutación local lee el estado vigente, aplica los cambios a una copia y guarda únicamente si termina con éxito. Web Locks serializa transacciones entre pestañas compatibles del mismo origen. La sesión se guarda por pestaña y el registro de operaciones en almacenamiento local del origen. En entornos sin Web Locks la demo tiene garantías en una sola pestaña. Para producción, la autoridad debe residir en la base de datos.

Compra y alquiler conservan inventario separado. En una orden mixta, cada línea conserva modalidad, unidad y precio. La operación completa valida todas las líneas antes de asignarlas. ATTIRA Care gobierna la liberación después de una devolución.

El worker conserva código compilado, fuentes y recursos estáticos. Las imágenes de catálogo se guardan al consultarlas. La lógica de negocio funciona localmente en demo y la futura modalidad conectada deberá validar las operaciones críticas en el servidor.
