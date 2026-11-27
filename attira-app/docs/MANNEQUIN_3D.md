# Maniquí 3D del probador

El maniquí usa dos bases adultas derivadas de la malla, los morfos y los pesos de [MakeHuman](https://github.com/makehumancommunity/makehuman/tree/a8bc2d54ff0ac92e78ff71431b1023eda42bf482). El proyecto publica esos recursos gráficos bajo [CC0 1.0 Universal](https://www.makehumancommunity.org/about/license.html). Attira adapta la postura y las dimensiones en su propio código y sirve la malla localmente desde el mismo sitio.

Las prendas del catálogo se representan mediante formas paramétricas con el color, las medidas de la variante y la elasticidad registrada. Los vestidos de muestra tienen cortes propios inspirados en las fotos del catálogo. La falda de muestra permite ver cómo sube el ruedo y se suavizan los pliegues cuando la cintura o la cadera superan el contorno disponible. La vista sirve como aproximación visual. La recomendación de talla usa las medidas ingresadas y las reglas de ajuste del catálogo.

Para regenerar la malla cuando se cambie su postura o su origen, ejecuta `python scripts/build-mannequin-asset.py` con NumPy disponible. El script descarga los recursos gráficos de la revisión fija y genera `src/features/fitting/mannequin-cc0.bin`. La aplicación incluye ese archivo en la compilación.
