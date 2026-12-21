# Carrusel del inicio

- La bandera y el logo son imágenes locales activadas por defecto, que se pueden habilitar por separado. Inicio agrega las fotos vigentes que devuelve `GET /home-carousel`, en el orden guardado. Sin fotos vigentes ni imágenes predeterminadas habilitadas, el carrusel no ocupa espacio.
- `/admincarousel` es independiente de Avisos. Permite sumar hasta cinco JPG, PNG o WebP por tanda (10 MB por archivo, 30 fotos propias en total). Se pueden previsualizar y ordenar las fotos antes de enviarlas. **Publicar fotos** o **Programar fotos** sube y guarda toda la tanda con la vigencia elegida. Las fotos existentes se editan por separado.
- Las dos fechas parten en hoy (Santiago), con **Hasta** inclusive. La casilla **Sin vencimiento** desactiva **Hasta**. La descripción es opcional y se conserva como texto alternativo; Inicio no la muestra debajo de la foto. Ocultar una foto la conserva; eliminarla la quita del listado.
- El backend guarda una sola configuración con revisión para evitar sobrescribir cambios concurrentes. Los archivos viven en la cuenta Cloudinary ya configurada; no hay configuración nueva ni migración. Inicio actualiza al volver a la pestaña o cuando llega la próxima fecha de cambio, sin consultas periódicas.
- Cada foto permanece cinco segundos desde que termina de aparecer. La siguiente se carga con anticipación y entra con un fundido de 200 ms en móvil o 300 ms en escritorio. Las fotos que no cargan se omiten sin quitar la actual; con movimiento reducido se desactiva el fundido y la rotación parte pausada.

## Reacciones

- Inicio muestra cinco conteos públicos en una franja inferior dentro del recuadro del carrusel, separada de la imagen: 👍, ❤️, 👏, 🔥 y 🎾. Con sesión se elige una reacción, se reemplaza al tocar otra y se retira al tocar la misma. La rotación se pausa al interactuar con las reacciones. Cuando hay fotos del club, la franja mantiene su altura durante toda la rotación, pero no muestra reacciones para el logo ni la bandera.
- `/admincarousel` muestra el total y el detalle por reacción en la edición de cada foto, aunque esté oculta, programada o vencida. Volver a publicar conserva los conteos. La eliminación definitiva elimina también las reacciones.
- El frontend lee conteos de `GET /home-carousel/reactions` y preferencias de `GET /home-carousel/me/reactions`; las actualiza con `PUT` o `DELETE /home-carousel/photos/:id/reaction`. Administración consulta `GET /home-carousel/admin/reactions`. El carrusel de Inicio no comparte datos con Avisos.
- Las reacciones solo se pueden editar durante la vigencia en Santiago. Si el servidor indica que la foto ya no está disponible o que la cuenta no tiene acceso, Inicio deshabilita la reacción. Si se pierde la respuesta de una escritura, vuelve a leer los conteos y la selección sin repetir la escritura ni recargar el carrusel.
- Reactivar conserva el UUID y su historial. Subir la misma foto como publicación nueva genera un UUID distinto y empieza en cero.

## Verificación

- Frontend: `node --experimental-strip-types --test tests/homeCarousel.test.ts tests/carouselReactions.test.ts tests/retiredCarousel.test.mjs`.
- Backend: `npm test -- --runInBand home-carousel`.
- Navegador: con Vite apuntando a `VITE_API_URL=http://127.0.0.1:5175`, ejecutar `tests/e2e/homeCarousel.mjs` con URL local de Vite, carpeta de capturas y rutas a Playwright y Chrome. La prueba intercepta la API y no sube archivos reales.
