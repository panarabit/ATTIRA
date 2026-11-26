# Mantenimiento de ATTIRA

- Conserva fuera del repositorio comercial documentos académicos privados, credenciales, imágenes personales y exportaciones de clientes.
- Consulta `docs/PROJECT_CONTEXT.md` y `docs/REQUIREMENTS_TRACEABILITY.md` antes de cambiar reglas del negocio.
- Conserva la distinción entre operación de demostración y operación conectada. Usa medidas, perfiles y precios ficticios en pruebas.
- Mantén reglas de inventario, cálculos en centavos, zona America/Santo_Domingo y permisos en el dominio. Los controles visuales deben reflejar esas reglas.
- Comprueba intervalos y conflictos en una única operación de persistencia. El estado de cuidado y la aprobación deben intervenir en la disponibilidad.
- Cuando cambies un flujo o una regla, actualiza la documentación correspondiente y ejecuta lint, pruebas y build.
