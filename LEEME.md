# Manual TITANS Veterinaria con control de acceso · versión 1.0 (02-12-2026)

Es el mismo manual web de TITANS Veterinaria (v9, con la intro de vídeo), ahora detrás de una portada con clave y con registro de uso.
Dirección: https://titans-veterinaria.electromedicaly.com

## Cómo funciona
1. **Portada pública** (`/`). Se ve el vídeo de presentación del TITANS y se pide la clave **ramason**. Vale en mayúsculas o en minúsculas. Sin la clave no se descarga nada del manual.
2. **Registro**. Se piden nombre, correo, ciudad y perfil (opcional: veterinario, fisioterapeuta o rehabilitador veterinario, auxiliar o técnico, yeguada o centro ecuestre, propietario/jinete/criador, distribuidor u otro), y hay que aceptar el aviso de privacidad.
   - Si el correo o el nombre ya existen, la portada pregunta «¿Eres X, de Y?».
   - Si la persona confirma, entra con su registro de siempre. Si no, se crea un registro nuevo.
3. **Vuelta a entrar**. Desde el mismo dispositivo se entra directamente durante 30 días. Cada visita cuenta como una entrada nueva; si vuelve antes de 30 minutos, es la misma visita.
4. **Vídeo de inicio**. Quien entra por primera vez lo ve en la portada (y el manual ya no lo repite). Quien vuelve con su dispositivo lo ve al abrir el manual, una vez por sesión.
5. **Medición**:
   - Tiempo activo real (deja de contar tras 2 minutos sin tocar nada o con la pestaña oculta), dispositivo e idioma.
   - Secciones abiertas (Qué es el TITANS VET, Programas, Aplicaciones en equinos, Casos clínicos…).
   - Protocolos y familias consultados, y programas cargados en el simulador.
   - Visor 3D: paciente (caballo o perro), modelo, escenas, zonas, energías y uso del simulador de pantalla.
   - Demostraciones y guías, vídeos reproducidos, búsquedas en el buscador de programas y origen del enlace.
6. **Panel de control** en `/panel`, con su propia clave de administración: resumen, conectados ahora, gráficas por día y por hora, rankings, tabla de personas con ficha individual, borrado de una persona y descargas a Excel.
7. **Informe semanal** por correo los lunes: preparado; se activa cuando configures Resend.

## Enlaces con origen
Añade `?o=` al enlace según dónde lo compartas, y el panel te dirá de dónde llega cada persona:
- `https://titans-veterinaria.electromedicaly.com/?o=whatsapp`
- `https://titans-veterinaria.electromedicaly.com/?o=instagram`
- `https://titans-veterinaria.electromedicaly.com/?o=qr-feria`
- `https://titans-veterinaria.electromedicaly.com/?o=sicab`
Un enlace a una sección concreta también funciona: `https://titans-veterinaria.electromedicaly.com/?o=whatsapp#s12` abre «Casos clínicos» al entrar.

## Qué hay en la carpeta
- `worker.js`: el servidor (clave, registro, medición, panel, aviso de privacidad, informe semanal).
- `wrangler.toml`: la configuración (clave, base de datos, dominio, datos del aviso de privacidad, informe).
- `schema.sql`: las tablas de la base de datos.
- `public/index.html`: la portada. `public/portada/`: vídeo de inicio, logo, fuentes, iconos e imágenes para WhatsApp.
- `public/app/`: el manual completo más `seguimiento.js`, que hace la medición.
- `public/sw.js`: retira de los móviles la copia guardada de la versión antigua abierta.
- `PUBLICAR.bat` / `publicar.ps1`: publican en Cloudflare (resultado en `publicar-registro.txt`).
- `CLAVE-PANEL.bat`: pone o cambia la clave del panel.
- Copia en GitHub: repositorio `electromedicaly/titans-veterinaria`.

## Publicación
- Worker `titans-veterinaria-acceso` con base D1 `titans-veterinaria-acceso`, en https://titans-veterinaria.electromedicaly.com.
- Para volver a publicar tras cualquier cambio: doble clic en **PUBLICAR.bat**. Si Cloudflare pide iniciar sesión, pulsa Permitir en el navegador.
- Clave del panel: doble clic en **CLAVE-PANEL.bat** (se puede cambiar cuando quieras de la misma forma).
- Publicación desde GitHub: preparada, pero el token guardado en GitHub solo tiene permiso de Pages. Si le añades en Cloudflare los permisos *Cuenta › Scripts de Workers › Editar*, *Cuenta › D1 › Editar* y *Zona electromedicaly.com › Rutas de Workers › Editar*, GitHub podrá publicar solo.

## Pendiente de tus datos
- **Aviso de privacidad**: en `wrangler.toml`, rellena `RESPONSABLE` (empresa o persona responsable de los datos) y `CONTACTO_PRIVACIDAD` (el correo para pedir el borrado) y vuelve a publicar. Mientras falten, el aviso muestra «pendiente» y el panel te lo recuerda.
- **Informe semanal**: crea una cuenta en Resend y verifica `electromedicaly.com`; guarda la clave con `npx wrangler secret put RESEND_API_KEY`; pon tu correo en `INFORME_PARA` y vuelve a publicar.
- **Versión antigua sin clave**: el proyecto de Pages `titans-vet` sigue abierto en https://titans-vet.pages.dev. Hay que borrarlo para que nadie entre sin clave (es irreversible: se hace solo cuando lo confirmes).

## Cambios habituales
- **Cambiar la clave ramason**: cambia `CLAVE` en `wrangler.toml` y vuelve a publicar. Quien ya haya entrado sigue dentro hasta que pasen sus 30 días.
- **Actualizar el manual**: sustituye los ficheros de `public/app/`. Si sustituyes `index.html`, vuelve a añadir antes de `</body>` la línea `<script src="seguimiento.js" defer></script>` y quita el registro del service worker.
- **Copia de seguridad de los datos**: `npx wrangler d1 export titans-veterinaria-acceso --remote --output=copia-titans.sql`

## Optimización (versión 1.0)
- Imágenes del manual en WebP (misma resolución, de 10,9 a 7,2 MB).
- Vídeos con el sonido en AAC mono 48k (la imagen no se toca): de 191 a 176 MB.
- El vídeo de bienvenida está una sola vez, en `public/portada/`, y lo usan la portada y el manual.
- Imagen para compartir (WhatsApp, redes, buscadores) con el TITANS VET montado: `portada/og.jpg` 1200×630 y `og-cuadrada.jpg` 600×600.
- Iconos de app propios (insignia R plateada y «VET» sobre grafito), también en versión adaptable (maskable) para Android.
- Se instala como app desde el navegador (Android: «Instalar aplicación»; iPhone: Compartir › «Añadir a pantalla de inicio»). Abre con `?o=app` para distinguirla en el panel.
- Datos estructurados para Google (aplicación web y producto TITANS VET EQUINO), mapa del sitio con imagen y robots que dejan fuera el manual privado.
- El manual (index.html) se guarda en el dispositivo y solo se vuelve a descargar si ha cambiado (huella `VERSION_APP`).

## Límites a tener en cuenta
- La clave es la misma para todos. Mide el uso real, pero cualquiera que la conozca puede entrar con un nombre falso.
- La base de datos D1 gratuita permite 100.000 escrituras y 5 millones de lecturas al día, de sobra para este uso.
