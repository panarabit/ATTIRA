# Probador con foto

## Método y límites

En **Probar con mi foto**, carga una foto frontal de cuerpo completo, añade las piezas a **Tu selección** y pulsa **Generar foto**. El look admite una parte de arriba con falda o pantalón, un vestido, una pieza entera o un traje. Puedes añadir accesorios a cualquiera de esas combinaciones. Las variantes agotadas también se pueden probar. La disponibilidad sigue rigiendo el carrito. La barra indica el avance de las etapas y llega al 100 % cuando la imagen está lista.

En el sitio publicado, Google Gemini genera un look a partir de la foto frontal y una referencia de catálogo por prenda. El probador le pide conservar el rostro, la pose y el encuadre. La versión de desarrollo en localhost puede generar con FASHN VTON v1.5 y conserva la región del rostro. El navegador coloca los accesorios en los puntos visibles de la foto. Si la generación falla, el probador conserva la foto original y permite reintentar. Un look de solo accesorios se puede ver sin llamar al generador. [Gemini](https://ai.google.dev/gemini-api/docs/image-generation) · [FASHN VTON v1.5](https://huggingface.co/fashn-ai/fashn-vton-1.5)

BlazePose Lite localiza puntos del cuerpo y segmenta la silueta con TensorFlow.js en WebAssembly sobre la CPU. ATTIRA toma anchos a distintas alturas y reconstruye una figura frontal bidimensional en una postura neutra. Una estatura indicada por el cliente permite convertir proporciones en centímetros. Para pecho, cintura y cadera, la app combina el ancho frontal y la profundidad lateral con una sección elíptica aproximada. Si las dos vistas aportan evidencia insuficiente, el campo queda pendiente y el cliente puede llenarlo con una cinta. [Documentación de BlazePose](https://github.com/tensorflow/tfjs-models/blob/master/pose-detection/src/blazepose_tfjs/README.md)

El cliente puede elegir la foto original desde su galería. El probador ajusta el lado más largo a un máximo de 960 píxeles y acepta JPEG, PNG, WebP, AVIF y HEIC/HEIF. La memoria y los códecs del navegador determinan qué imágenes puede decodificar.

La ropa holgada, el ángulo de la cámara, el cabello, el calzado y las oclusiones afectan la estimación. La imagen generada representa el modelo de la prenda. Las tallas del inventario comparten esa referencia fotográfica. El probador calcula la talla por separado y la imagen puede variar en detalles de color, corte y textura. La caída real del tejido se comprueba en el showroom.

El cálculo de talla usa las medidas confirmadas y la tabla de la variante con las holguras de ATTIRA. La disponibilidad usa el inventario de la demostración, incluidas reservas, bloqueos, modalidad y estado de calidad. La talla recomendada puede diferir de la variante disponible para la fecha.

## Privacidad

El permiso se solicita antes de abrir los archivos. El navegador conserva una copia temporal de la foto frontal en memoria, ya orientada y sin EXIF, GPS ni nombre de archivo. Quitar la foto, retirar el consentimiento, cambiar de perfil o salir elimina la sesión en el navegador. El archivo original permanece en su dispositivo.

El análisis de medidas sigue en el navegador. El sitio publicado solicita autorización por separado para enviar la foto frontal reducida a una función de Netlify y a Google Gemini. La función procesa la foto en memoria y devuelve el resultado con `Cache-Control: no-store`. Netlify Blobs conserva las marcas de tiempo del uso para contar las generaciones. La foto lateral se analiza en el navegador. Los servicios externos procesan la foto frontal según sus condiciones. [Privacidad de las funciones de IA de Netlify](https://docs.netlify.com/build/build-with-ai/security-and-privacy-for-ai-features/)

## Configuración

Para activar la generación local en Windows, usa Python 3.12 y una GPU NVIDIA compatible con CUDA. Desde `attira-app`, ejecuta `pwsh -File scripts/setup-try-on.ps1` una vez. La instalación guarda el entorno y el modelo en `.tryon/`. Inicia el probador con `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`. También puedes servir la compilación con `npm run preview -- --host 127.0.0.1 --port 5173 --strictPort` después de `npm run build`.

El sitio publicado ejecuta `POST /api/try-on` en una función de Netlify. Requiere un plan por créditos con AI Gateway habilitado. La función usa las credenciales que Netlify inyecta en su entorno para Gemini 3.1 Flash Lite Image. El cupo de la demostración permite hasta 24 intentos de generación en un período móvil de 30 días y limita las solicitudes por dirección IP. [AI Gateway](https://docs.netlify.com/build/ai-gateway/overview/)

El generador local se usa en esta demostración. Los pesos del segmentador FASHN Human Parser mantienen la licencia de NVIDIA SegFormer. Revisa esas condiciones antes de usar este conjunto de modelos en una tienda comercial. [Licencia y modelo de segmentación](https://huggingface.co/fashn-ai/fashn-human-parser)

Desde `attira-app`, ejecuta `npm ci` y `npm run dev`. El primer arranque o la primera compilación descargan versiones fijas de los modelos de detección y pose a `.photo-model/` y verifican sus SHA-256. Los siguientes arranques reutilizan esos archivos. `npm run build` empaqueta los modelos y WebAssembly para servirlos desde el mismo dominio. El navegador necesita WebAssembly y Canvas 2D. El análisis funciona sin WebGL. [Motor WebAssembly de TensorFlow.js](https://github.com/tensorflow/tfjs/tree/master/tfjs-backend-wasm)

En Netlify y en `scripts/serve-demo.mjs` ya está configurado el permiso CSP de WebAssembly. En otro alojamiento, sirve `.wasm` como `application/wasm`, `.json` como `application/json` y `.bin` como `application/octet-stream`. Permite `'wasm-unsafe-eval'` en `script-src` y `blob:` en `img-src`. La aplicación solicita el resultado al mismo origen. El análisis de medidas funciona en el navegador.

## Pruebas del recorrido

`npm run build` seguido de `npm run test:e2e -- tests/e2e/photo-fitting.spec.ts` ejecuta los recorridos contra la compilación. Las pruebas usan una referencia ficticia para verificar el consentimiento, el análisis frontal y lateral, la revisión de medidas y la disponibilidad. Simulan respuestas correctas y fallidas del generador para comprobar que el resultado solo aparece después de generar las prendas y que los accesorios también se pueden colocar por sí solos.

Si el trabajador se bloquea, el probador vuelve a intentar el análisis en la propia página con la misma foto. Si el intento también se interrumpe, el mensaje indica si falló al iniciar, leer la foto, cargar el modelo o analizar la figura. Las pruebas simulan un trabajador que deja de responder, el uso sin WebGL y una descarga del modelo que no termina. También procesan una foto de 48 megapíxeles de más de 15 MB y una copia HEIC de la referencia ficticia.

En la prueba local con una RTX 4060 Laptop, el generador aplicó los vestidos Esmeralda y Amatista a la misma foto frontal. La primera vista tardó 152 segundos con la carga del modelo y la segunda, 93 segundos. En ambas se comprobó la coincidencia de los píxeles de la región del rostro con la foto de entrada. Se verificó también el acceso a los 24 productos y la superposición de Pajarita Noche desde `npm run dev`.

En la actualización de conjuntos, se verificó la generación local de Pantalón Arena y Camisa Cielo sobre una misma foto ficticia. El generador emitió 24 pasos de muestreo y devolvió una imagen PNG.

La referencia ficticia de las pruebas se generó con ImageGen. [Referencia frontal y lateral](../tests/fixtures/fitting-poses.png)

<details>
<summary>Instrucción de generación</summary>

Photorealistic single diptych of two full-length measurement reference photos of the same fictional adult, for testing a private garment fitting app. Landscape aspect ratio 3:2, split exactly at the horizontal midpoint into two equal panels. Left half a dead-on front view, both feet flat a little apart, standing tall, relaxed arms clearly separated from the torso by a small visible gap throughout. Right half a strict 90-degree side profile facing right, same adult, same camera height and distance, arms naturally bent a little forward so the waist and hip profile are visible, feet flat and legs slightly offset so the visible leg can be traced. One figure per panel, centered, from entire head and hair to entire bare feet, with at least 10% vertical empty margin above and below in both views. Fictional adult woman with medium brown skin, hair in a compact bun, conservative well-fitted opaque dark teal short-sleeve crewneck athletic top and opaque black leggings, no accessories. Warm light gray seamless background with even studio illumination, clean silhouette contrast, neutral expression, straight camera at chest height, no stylization, no borders, typography, other objects, or shadows on the wall.

</details>

## Imágenes de las nuevas piezas

Se generaron dos hojas de fotografías ficticias con ImageGen en modo de generación con fondo transparente. Los recortes en WebP se guardan en `public/images/catalog` y se reutilizan como referencias de prendas y para colocar los accesorios.

<details>
<summary>Instrucción para prendas</summary>

Create a photorealistic product photography asset sheet for ATTIRA's Dominican occasionwear virtual fitting catalog. Request true transparent background for the full sheet. Square or near-square layout with exactly 4 columns by 2 rows, equal cells. Each cell has one distinct complete object placed at its center, with generous transparent margins and no object crossing a cell boundary. Every object viewed straight-on, symmetrically displayed, hanging naturally on an invisible form or laid flat in an upright frontal orientation, with polished fine fabric folds, clean luxury editorial lighting, warm neutral white balance. No people, skin, mannequins, hangers, floor, text, labels, lines, logo, other props, shadows outside silhouettes or borders. TOP ROW, left to right: ivory satin square-neck sleeveless blouse, pale mist-blue sharp long-sleeve men's dress shirt, deep burgundy women's short-sleeve draped blouse, ivory women's single-breasted tailored blazer with long sleeves. BOTTOM ROW, left to right: terracotta flowy A-line midi skirt, champagne-pearl satin bias-cut midi skirt, ivory high-waisted women's wide leg tailored trousers with two legs separated and fully visible, warm sand-beige men's straight-leg tailored trousers with two legs separated and fully visible. Make all objects same visual scale relative to their cell, each about 74 percent of cell height, distinct silhouettes on transparent empty space. Each piece intended for stable isolated cutout in a web app.

</details>

<details>
<summary>Instrucción para accesorios</summary>

Make a photorealistic luxury product photography sprite sheet with true transparent background for Dominican occasionwear shop ATTIRA. Exactly 3 columns by 2 rows with six equal-sized imaginary cells, each asset completely centered in its cell with empty transparent gutters and no object crossing a cell boundary. Studio macro detail, realistic small highlights, well-exposed without cast shadows outside silhouettes, face-on from the front, image cutout ready. Upper left single sculptural polished gold hoop earring including its clasp, upper middle single silver/white crystal drop earring with an articulated teardrop, upper right delicate short white pearl necklace with pearls arranged in a graceful U of natural curvature, necklace ends oriented upwards. Lower left delicate warm gold chain necklace with a tiny dangling oval gold pendant and open U silhouette, lower middle polished gold slim open cuff bracelet lying in a natural horizontal oval, lower right elegant muted olive green leather evening clutch with a small brushed gold clasp, seen straight on. No text, people, mannequin body parts, typography, grid lines, props, shipping boxes, solid background or checkered fake transparency. All six items and only these six items.

</details>
