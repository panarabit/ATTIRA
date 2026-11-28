# Privacidad

Para probar la demostración, usa datos ficticios. Las cuentas registradas, medidas, looks, preferencias, pedidos y citas se guardan en el navegador. El registro conserva un verificador de contraseña PBKDF2 con una sal aleatoria por cuenta. La administración de la demo puede consultar los perfiles creados en ese mismo navegador. [Almacenamiento de contraseñas](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

## Consentimiento y control

- El avatar puede cambiar en pantalla sin guardar medidas.
- El probador con foto requiere consentimiento específico. Lee los archivos en memoria, aplica la orientación y elimina los metadatos. El sitio publicado pide permiso adicional para que Netlify y Google Gemini procesen la copia frontal reducida al generar una prueba. La foto, las vistas y las medidas revisadas se eliminan de la sesión al quitar la foto, cambiar de perfil o salir. [Tratamiento de las fotos](PHOTO_FITTING.md#privacidad)
- El perfil requiere aceptar guardar antes de persistir. El usuario puede modificar o borrar medidas.
- La copia de una cita o un ajuste requiere activar su opción de compartir. El personal con rol autorizado ve la copia correspondiente. Borrar medidas quita también las copias guardadas.
- Exportar incluye los registros propios. Al borrar un perfil registrado se eliminan sus credenciales y se desvinculan las operaciones conservadas para el historial. Restablecer la demo elimina las cuentas registradas y los cambios de ese navegador.
- Los enlaces a looks contienen identificadores de productos, tallas y modalidad. Las medidas y nombres se quedan en el perfil local.
- Analítica local registra recuentos agregados de navegación y confirmaciones.

Antes de una operación comercial en República Dominicana, revisa la normativa con asesoría local, define la finalidad, acceso, retención, exportación y eliminación, y evalúa contratos y transferencias de proveedores. Verifica las políticas RLS con usuarios y roles distintos. [Ley 172-13, DGII](https://dgii.gov.do/transparencia/marcoLegal/Documents/Leyes/172-13.pdf)
