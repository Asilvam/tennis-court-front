# Carrusel del inicio

- La bandera y el logo son imágenes locales activadas por defecto, que se pueden habilitar por separado. Inicio agrega las fotos vigentes que devuelve `GET /home-carousel`, en el orden guardado. Sin fotos vigentes ni imágenes predeterminadas habilitadas, el carrusel no ocupa espacio.
- `/admincarousel` es independiente de Avisos. Permite sumar hasta cinco JPG, PNG o WebP por tanda (10 MB por archivo, 30 fotos propias en total). Se pueden previsualizar y ordenar las fotos antes de enviarlas. **Publicar fotos** o **Programar fotos** sube y guarda toda la tanda con la vigencia elegida. Las fotos existentes se editan por separado.
- Las dos fechas parten en hoy (Santiago), con **Hasta** inclusive. La casilla **Sin vencimiento** desactiva **Hasta**. La descripción es opcional y se conserva como texto alternativo; Inicio no la muestra debajo de la foto. Ocultar una foto la conserva; eliminarla la quita del listado.
- El backend guarda una sola configuración con revisión para evitar sobrescribir cambios concurrentes. Los archivos viven en la cuenta Cloudinary ya configurada; no hay configuración nueva ni migración. Inicio actualiza al volver a la pestaña o cuando llega la próxima fecha de cambio, sin consultas periódicas.

## Verificación

- Frontend: `node --experimental-strip-types --test tests/homeCarousel.test.ts tests/retiredCarousel.test.mjs`.
- Backend: `npm test -- --runInBand home-carousel`.
- Navegador: con Vite apuntando a `VITE_API_URL=http://127.0.0.1:5175`, ejecutar `tests/e2e/homeCarousel.mjs` con URL local de Vite, carpeta de capturas y rutas a Playwright y Chrome. La prueba intercepta la API y no sube archivos reales.
