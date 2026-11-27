# Maniquí 3D del probador

El maniquí usa dos bases adultas derivadas de la malla, los morfos y los pesos de [MakeHuman](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482). El proyecto publica esos recursos gráficos bajo [CC0 1.0 Universal](https://www.makehumancommunity.org/about/license.html). ATTIRA adapta la postura y las dimensiones en su propio código y sirve la malla localmente desde el mismo sitio.

El flujo de construcción (`scripts/build-mannequin-asset.py`, ejecutable con Blender `bpy`/`bmesh` o Python con NumPy) aplica suavizado de articulaciones preservando volumen (Taubin fairing en hombros, axilas, codos y muñecas) y dos niveles de detalle (LOD) sobre un único paquete cuantizado (`AT32`):

- **LOD alto (`high`, escritorio):** 167,980 vértices y **335,750 triángulos** base en el activo (`246,470` en piel priorizando manos, dedos, hombros, cuello, articulaciones y silueta; `84,800` en la capa textil de corpiños y mangas; `4,480` en ojos), frente a los `129,344` triángulos previos.
- **LOD medio (`medium`, respuesta instantánea e interfaz móvil):** **129,344 triángulos** compartiendo el mismo búfer de vértices sin duplicación para eliminar cualquier latencia al arrastrar deslizadores o cambiar prendas, refinando automáticamente a `high` al estabilizar la vista.

La parte superior del cuerpo, el cuello, los hombros y los brazos se conservan continuos y los bordes de escotes, sisas, tirantes y puños convergen al ras sobre la piel (`flushBoundary`), evitando separaciones o huecos visibles al girar o alternar entre base femenina y masculina. Las faldas y pantalones usan interpolación cúbica monótona $C^1$ (Fritsch–Carlson) precalculada sin grillas discretas ni relieves cuadrados, además de variar visiblemente su entalle, vuelo y caída según la preferencia **Entallado**, **Regular** u **Holgado**.

El panel de vestimenta separa **Conjunto completo** (que bloquea automáticamente **Parte de arriba** y **Parte de abajo** mientras está activo), **Parte de arriba**, **Parte de abajo** y una zona independiente de **Aretes y accesorios** por zona y lado (`Ambos lados`, `Izquierdo` o `Derecho`).
