# Franja y publicaciones CTQ

- La portada consulta `GET /news-ctq/ticker?limit=10`. La franja muestra los
  titulares del club y luego hasta tres noticias externas, hasta recorrer todas las externas recibidas.
- La franja gira cada ocho segundos y consulta cada 60 mientras no este pausada y
  la pestana sea visible. La preferencia de movimiento reducido inicia en modo manual.
  Los avisos vencidos se retiran incluso si la red falla o la franja esta pausada.
- `/adminnews` separa el editor del historial. El historial muestra Desde y Hasta inclusive.
  La vista previa reutiliza el titular de la portada y no ejecuta enlaces ni escrituras.
  El calendario CTQ solo selecciona fechas de Chile continental. Una publicacion
  nueva parte hoy y dura hasta manana inclusive; si se publica hoy, aparece de
  inmediato. Para programar, elige un dia futuro y la ultima fecha visible.
  Para un recordatorio, elige **Cada mes** (por defecto, del 1 al 5). La vista
  previa muestra la vigencia actual o la siguiente. El dia 5 es inclusivo:
  el aviso se retira al comenzar el dia 6 y vuelve el mes siguiente.
  Las publicaciones de una sola vez se archivan automaticamente al vencer; las
  mensuales siguen programadas. Archivar manualmente cancela sus apariciones futuras.
- Si se pierde la respuesta de una creacion, se conserva el formulario y se bloquea
  el reenvio. El listado se vuelve a consultar para que el administrador pueda
  recuperar la publicacion guardada sin repetir el POST.

## Revisar sin backend

En dos terminales, desde la carpeta del frontend:

```sh
node tests/e2e/newsFixture.mjs 5175
VITE_API_URL=http://127.0.0.1:5175 npm run dev -- --host 127.0.0.1 --port 5174
```

Abrir `http://127.0.0.1:5174/` para la franja o iniciar sesion con
`admin@example.invalid` y clave `ctq-demo` antes de entrar a `/adminnews`.
La API de muestra solo escucha en localhost. Los datos son ficticios y se
pierden al detenerla. Para sesion sin permisos se puede usar `socio@example.invalid`
con la misma clave. Este servidor no es para despliegue.

## Comprobaciones

```sh
node --experimental-strip-types --test tests/newsPublication.test.ts
npx --no-install tsc -p tsconfig.app.json --noEmit --incremental false
npm run lint
npm run build
node tests/e2e/newsFront.mjs http://127.0.0.1:5174 OUTPUT PLAYWRIGHT_MODULE CHROME_EXECUTABLE
```

Playwright redirige las solicitudes a una instancia aislada de la API simulada.
No llama al backend, Atlas ni servicios de produccion.
