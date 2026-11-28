# ATTIRA

Aplicación web dominicana de demostración para descubrir, combinar, probar virtualmente, reservar y comprar vestimenta formal y semiformal. Incluye el flujo operativo de un showroom físico y el ciclo de cuidado de prendas de alquiler.

## Ejecutar

Requiere Node.js 22.12 o posterior de la rama 22 y npm. Desde esta carpeta:

```bash
npm ci
npm run dev
```

Abre la URL que imprime Vite. Para abrir la compilación entregada sin reinstalar dependencias, ejecuta `node scripts/serve-demo.mjs` y visita `http://127.0.0.1:4173/`. El catálogo y la demostración funcionan sin cuenta externa ni variables de entorno.

El primer arranque o build descarga el modelo local del probador. Las fotos se analizan en el navegador. [Método y configuración del probador con foto](docs/PHOTO_FITTING.md)

```bash
npm run lint
npm run format:check
npm test
npm run test:db
npm run build
npm run preview
npx playwright install chromium
npm run test:e2e
```

El comando de navegador usa Chrome o Edge ya instalado en Windows si lo encuentra. En otros entornos se puede instalar Chromium o indicar la ruta con `ATTIRA_BROWSER_PATH`.

## Guía rápida

En **Crear cuenta**, registra tu nombre, correo y una contraseña de prueba. Puedes iniciar sesión con ese correo en el mismo navegador. En **Administración**, usa el usuario de prueba `admin` y la contraseña `1234` para abrir el panel operativo.

1. Entra como **Cliente Lucía** desde **Modo demostración**. Busca una boda en una fecha futura con presupuesto de RD$5,200 en alquiler.
2. Abre **Vestido Amatista** y selecciona **Ver en el probador**. Usa medidas ficticias en cm. Por ejemplo, estatura 170, pecho 83, cintura 63, cadera 90 y hombros 36. Usa el consentimiento si deseas guardar las medidas.
3. Añade **Clutch Luz**. Guarda el look, agenda una prueba y conserva la preselección. La cita queda en la agenda y la prenda sigue su calendario de alquiler.
4. Recupera el look desde **Mi cuenta → Looks**, llévalo al carrito y confirma con pago simulado. La confirmación contiene el código para el seguimiento.
5. Cambia a **Administración**. En **Citas** prepara el look. En **Logística** avanza el pedido hasta la devolución. En **ATTIRA Care** completa el ciclo y aprueba el control de calidad para liberar cada unidad.
6. Para compra directa, entra como **Cliente Manuel**, abre **Esmoquin Medianoche** desde **Compra**, selecciona talla y confirma. La unidad se marca como vendida.

**Modo demostración → Restablecer datos demo** borra las cuentas registradas y los registros locales. Para borrar o exportar tus propios datos, usa **Mi cuenta → Privacidad**.

## Documentación

- [Contexto y fuentes](docs/PROJECT_CONTEXT.md) · [Requisitos](docs/REQUIREMENTS.md) · [Trazabilidad](docs/REQUIREMENTS_TRACEABILITY.md)
- [Arquitectura](docs/ARCHITECTURE.md) · [Modelo de datos](docs/DATABASE.md) · [Privacidad](docs/PRIVACY.md)
- [Diseño](docs/DESIGN_SYSTEM.md) · [Flujos y manual](docs/USER_FLOWS.md)
- [Pruebas](docs/TESTING.md) · [Despliegue](docs/DEPLOYMENT.md)
- [Decisiones](docs/DECISIONS.md) · [Hoja de ruta](docs/ROADMAP.md) · [Cambios](docs/CHANGELOG.md)

Los registros, precios, fotografías generadas ilustran la propuesta. El sitio usa las variantes oficiales del logotipo. La migración PostgreSQL prepara una base para el modo conectado. Actualmente la aplicación usa datos del navegador y pagos simulados.
