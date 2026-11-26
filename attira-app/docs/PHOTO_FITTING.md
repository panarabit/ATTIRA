# Probador con foto

## Método y límites

Al elegir una prenda en **Probar con mi foto**, el probador usa la foto frontal y la referencia del catálogo para generar una nueva vista con FASHN VTON v1.5. Cada cambio de prenda parte de la misma foto y conserva la región del rostro de la imagen de entrada. Las prendas del catálogo pueden seleccionarse para la vista previa aun cuando su variante esté agotada. La disponibilidad sigue rigiendo el carrito. Los cuatro accesorios del catálogo demo se colocan sobre la foto a partir de su imagen de producto y los puntos visibles del cuerpo. [FASHN VTON v1.5](https://huggingface.co/fashn-ai/fashn-vton-1.5)

BlazePose Lite localiza puntos del cuerpo y segmenta la silueta con TensorFlow.js en WebAssembly sobre la CPU. ATTIRA toma anchos a distintas alturas y reconstruye una figura frontal bidimensional en una postura neutra. Una estatura indicada por el cliente permite convertir proporciones en centímetros. Para pecho, cintura y cadera, la app combina el ancho frontal y la profundidad lateral con una sección elíptica aproximada. Si las dos vistas aportan evidencia insuficiente, el campo queda pendiente y el cliente puede llenarlo con una cinta. [Documentación de BlazePose](https://github.com/tensorflow/tfjs-models/blob/master/pose-detection/src/blazepose_tfjs/README.md)

El cliente puede elegir la foto original desde su galería. El probador ajusta el lado más largo a un máximo de 960 píxeles y acepta JPEG, PNG, WebP, AVIF y HEIC/HEIF. La memoria y los códecs del navegador determinan qué imágenes puede decodificar.

La ropa holgada, el ángulo de la cámara, el cabello, el calzado y las oclusiones afectan la estimación. La imagen generada representa el modelo de la prenda. Las tallas del inventario comparten esa referencia fotográfica. El probador calcula la talla por separado y la imagen puede variar en detalles de color, corte y textura. La caída real del tejido se comprueba en el showroom.

El cálculo de talla usa las medidas confirmadas y la tabla de la variante con las holguras de ATTIRA. La disponibilidad usa el inventario de la demostración, incluidas reservas, bloqueos, modalidad y estado de calidad. La talla recomendada puede diferir de la variante disponible para la fecha.

## Privacidad

El permiso se solicita antes de abrir los archivos. El navegador conserva una copia temporal de la foto frontal en memoria, ya orientada y sin EXIF, GPS ni nombre de archivo. Solo esa copia y la referencia de la prenda se usan en el generador local. Quitar la foto, retirar el consentimiento, cambiar de perfil o salir elimina la sesión en el navegador. El generador procesa cada solicitud en memoria y la respuesta lleva `Cache-Control: no-store`. El archivo original del cliente permanece en su dispositivo.

La solicitud de generación va al servidor local de ATTIRA en la misma computadora. El generador funciona con sus modelos descargados y sin transferir fotos a un proveedor. La caché puede conservar los modelos y el código de análisis. El formulario manual conserva su autorización independiente para guardar el perfil.

## Configuración

Para activar la generación local en Windows, usa Python 3.12 y una GPU NVIDIA compatible con CUDA. Desde `attira-app`, ejecuta `pwsh -File scripts/setup-try-on.ps1` una vez y luego `npm run dev`. La instalación guarda el entorno y el modelo en `.tryon/`. El endpoint fotográfico está disponible en `npm run dev` y `npm run preview` desde localhost. El alojamiento estático de Netlify necesita un servidor de generación para ofrecer esta función.

El generador local se usa en esta demostración. Los pesos del segmentador FASHN Human Parser mantienen la licencia de NVIDIA SegFormer. Revisa esas condiciones antes de usar este conjunto de modelos en una tienda comercial. [Licencia y modelo de segmentación](https://huggingface.co/fashn-ai/fashn-human-parser)

Desde `attira-app`, ejecuta `npm ci` y `npm run dev`. El primer arranque o la primera compilación descargan versiones fijas de los modelos de detección y pose a `.photo-model/` y verifican sus SHA-256. Los siguientes arranques reutilizan esos archivos. `npm run build` empaqueta los modelos y WebAssembly para servirlos desde el mismo dominio. El navegador necesita WebAssembly y Canvas 2D. El análisis funciona sin WebGL. [Motor WebAssembly de TensorFlow.js](https://github.com/tensorflow/tfjs/tree/master/tfjs-backend-wasm)

En Netlify y en `scripts/serve-demo.mjs` ya está configurado el permiso CSP de WebAssembly. En otro alojamiento, sirve `.wasm` como `application/wasm`, `.json` como `application/json` y `.bin` como `application/octet-stream`. Permite `'wasm-unsafe-eval'` en `script-src`, `blob:` en `img-src` y limita `connect-src` al mismo origen. El análisis de medidas funciona en el navegador. La generación local no requiere una clave API.

## Pruebas del recorrido

`npm run build` seguido de `npm run test:e2e -- tests/e2e/photo-fitting.spec.ts` ejecuta los recorridos del probador contra la compilación con la CSP de producción. Un navegador con perfil móvil analiza una referencia ficticia de frente y de perfil con BlazePose. Las pruebas verifican consentimiento, procesamiento automático, revisión de medidas, cambio de talla y prenda, disponibilidad, retirada y recuperación ante formatos inválidos o encuadres incompletos. Simulan la respuesta del generador fotográfico para ejecutarse sin GPU.

Si el trabajador se bloquea, el probador vuelve a intentar el análisis en la propia página con la misma foto. Si el intento también se interrumpe, el mensaje indica si falló al iniciar, leer la foto, cargar el modelo o analizar la figura. Las pruebas simulan un trabajador que deja de responder, el uso sin WebGL y una descarga del modelo que no termina. También procesan una foto de 48 megapíxeles de más de 15 MB y una copia HEIC de la referencia ficticia.

En la prueba local con una RTX 4060 Laptop, el generador aplicó los vestidos Esmeralda y Amatista a la misma foto frontal. La primera vista tardó 152 segundos con la carga del modelo y la segunda, 93 segundos. En ambas se comprobó la coincidencia de los píxeles de la región del rostro con la foto de entrada. Se verificó también el acceso a los 24 productos y la superposición de Pajarita Noche desde `npm run dev`.

La referencia ficticia de las pruebas se generó con ImageGen. [Referencia frontal y lateral](../tests/fixtures/fitting-poses.png)

<details>
<summary>Instrucción de generación</summary>

Photorealistic single diptych of two full-length measurement reference photos of the same fictional adult, for testing a private garment fitting app. Landscape aspect ratio 3:2, split exactly at the horizontal midpoint into two equal panels. Left half a dead-on front view, both feet flat a little apart, standing tall, relaxed arms clearly separated from the torso by a small visible gap throughout. Right half a strict 90-degree side profile facing right, same adult, same camera height and distance, arms naturally bent a little forward so the waist and hip profile are visible, feet flat and legs slightly offset so the visible leg can be traced. One figure per panel, centered, from entire head and hair to entire bare feet, with at least 10% vertical empty margin above and below in both views. Fictional adult woman with medium brown skin, hair in a compact bun, conservative well-fitted opaque dark teal short-sleeve crewneck athletic top and opaque black leggings, no accessories. Warm light gray seamless background with even studio illumination, clean silhouette contrast, neutral expression, straight camera at chest height, no stylization, no borders, typography, other objects, or shadows on the wall.

</details>
