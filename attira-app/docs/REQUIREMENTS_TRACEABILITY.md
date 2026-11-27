# Matriz de trazabilidad

Fuente **Encargo** significa ATTIRA Master Development Prompt. El README inicial aporta el nombre de la iniciativa. Los módulos mencionados corresponden a carpetas bajo `src/features` o dependencias explícitas de esos módulos.

| ID | Requisito y fuente | Módulo o implementación | Prueba o criterio de verificación | Estado |
| --- | --- | --- | --- | --- |
| R01 | Auditoría, documentos y fuentes. Encargo §§2, 36, 39–40 | `docs/PROJECT_CONTEXT.md`, documentación y matriz | Inventario de ambas carpetas y comparación de versiones disponibles | Documentado |
| R02 | Marca, portada, fotografía y navegación. §§3–5, 8–9, 28 | Discovery, Layout, tokens CSS, fotos e iconos | E2E viewport móvil, navegación y revisión visual | Demo con logo oficial |
| R03 | Categorías, ocasiones y filtros combinables. §§9–10 | Discovery/Catalog, buscador de portada, URL | Unitarias de texto, E2E boda, filtro vacío y recarga | Demo |
| R04 | Variantes, estado físico y disponibilidad. §§11–12, 33 | Domain/rules, Stock, Product | Unitarias de fecha, estado contemporáneo, bloqueos y consulta futura | Demo |
| R05 | Asignación separada de compra y alquiler, conflictos y extensión. §§11, 17–18 | Domain/operations, Cart, Work; migración de ocupación | Integración conflicto, márgenes, extensión y agotamiento | Demo, SQL inicial |
| R06 | Medidas y consentimiento. §§13, 24, 30 | Measures, Account, Appointments | Unitarias rangos; E2E avatar, consentimiento y copia a cita | Demo |
| R07 | Probador por medidas y recomendación por categoría. §14 niveles 1–2 | Fitting/MannequinPreview, Measures y Domain/rules | Unitarias de talla y E2E de medidas y holguras | Demo con vista SVG de respaldo |
| R08 | 3D, foto, cámara y caída textil. §14 niveles 3–5, §36 fase 8 | Fitting/MannequinPreview, PhotoFitting y photoOutfit | Playwright para giro, medidas, conjuntos, accesorios y fotos frontal y lateral | Maniquí 3D anatómico con caída aproximada y probador fotográfico con porcentaje. Validación física y cámara en hoja de ruta |
| R09 | Asesoría, presupuesto, conjunto y compartir. §§15–16, 23 | Stylist, Fitting, Account/Looks y Favorites | Unitarias de total y disponibilidad, E2E guardar look | Demo, grupos de favoritos y looks |
| R10 | Checkout, pago, seguimiento y compra directa. §§17–18 | Commerce/Cart, Account, Work | Integración reintento y modalidad mixta, E2E alquiler y compra | Pago y entrega simulados |
| R11 | Showroom, citas y preparación. §19 | Appointments, Work | Integración capacidad y ausencia de bloqueo, E2E cita y preparación | Demo |
| R12 | Ajustes, solicitudes, responsables y flujo. §§20, 25 | Account, Work, Domain/operations | Integración ajuste reversible y E2E revisión | Demo, vínculo operativo ampliable |
| R13 | ATTIRA Care tercerizado, calidad y liberación. §§21–22 | Work, Domain/operations | Integración devuelve y espera calidad, E2E devolución y liberación | Demo, costos ficticios |
| R14 | Roles, perfil y privacidad. §§24, 26, 30 | Account, Admin/adminAccess, permisos de dominio, migración RLS | Integración propiedad/roles, migración local RLS y E2E cliente distinto y admin restringido | Demo; RLS por validar en servicio |
| R15 | Catálogo e inventario administrativos. §§25, 27 | Stock, productos y variantes, calendarios y bloqueos | E2E estado manual y compra; dominio bloqueos | Demo |
| R16 | Indicadores, finanzas y analítica. §25 | Admin/dashboard, métricas locales | Comprobar importes y recuentos después de operaciones | Demo parcial, sin resultados financieros reales |
| R17 | Essential, Signature, Premium y paquetes. §23 | Catálogo por nivel, looks y cotización conjunta | Filtro por nivel, total y confirmación de componentes | Demo parcial, campañas y promociones pendientes |
| R18 | PWA, rutas y accesibilidad. §§28, 31–32, 34 | Layout, router, manifest, worker, CSS | E2E accesibilidad móvil, recarga, compilación y recursos PWA | Demo, auditoría AA completa pendiente |
| R19 | Cuenta conectada, sincronización, RLS y servicios. §§6–7, 26–30 | Contrato de persistencia y SQL inicial | Verificar estados, roles y concurrencia en Supabase | Conexión pendiente |
| R20 | GitHub, Netlify y entrega. §§35–40 | Build Vite, Netlify, encabezados y rutas SPA | Revisión de `dist`, servidor de pruebas y publicación autorizada | Demo publicada en [Netlify](https://attira-rd.netlify.app/) |
| R21 | Condiciones comerciales, descuentos, depósitos, devoluciones monetarias y entregas reales. §§17–18, 22–23 | Términos demo, estados de seguimiento y registro de decisión | Validación con estudio y procesos vigentes | Pendiente de fuentes aprobadas |
