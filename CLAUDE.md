# Instrucciones para Claude (Golf B)

Esta app es parte de **Golf B**, la suite de apps de gestión de Golf Ciudad Real
(React + Vite + Firebase, publicada en GitHub Pages). El propietario es José,
que no programa: necesita que Claude haga todos los cambios.

## Cómo trabajar
- Responde siempre **en español**, directo y sin tecnicismos innecesarios.
- Trabaja **directamente en la rama `main`** y haz **push a `main`** al terminar.
  No crees ramas nuevas ni pull requests salvo que José lo pida.
- Al hacer push a `main`, GitHub Actions compila y publica la app sola
  (workflow "Publicar app"). Avisa a José de que estará publicada en 2–3 minutos.
- Antes de hacer push, comprueba que la app compila: `npm ci && npm run build`.
- Haz cambios pequeños y revisables; al terminar, explica en pocas líneas
  qué ha cambiado y cómo comprobarlo en la app.
- Si falta un dato, haz **una sola pregunta** antes de seguir.

## Precauciones
- **No modifiques reglas de Firestore/Storage ni datos de Firebase** sin avisar:
  las reglas se publican a mano en la consola de Firebase. Si un cambio necesita
  reglas nuevas, prepara el texto completo y explica a José cómo publicarlo.
- No borres ni cambies la estructura de colecciones existentes sin avisar.
- No toques `public/CNAME` ni `.github/workflows/` salvo que José lo pida.
- Las apps comparten el proyecto Firebase `golf-ciudad-real-50819`.
- Privacidad: los fichajes y documentos de empleados son privados; solo el
  superadmin (José) ve los de todos.
