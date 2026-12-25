# Lectura de Medidores

App web para tomar las lecturas de los medidores de luz del club. Se carga el número a mano y la foto queda como respaldo.

- **Quienes toman lecturas** recorren los lotes desde el celular. Sin señal, las lecturas y fotos quedan guardadas en el celular y se envían solas cuando vuelve.
- **La administración** importa el padrón desde Excel, revisa lecturas y fotos, cierra el mes, crea usuarios y exporta un Excel con el valor de cada medidor.

## Cómo está armada

Todo corre en un solo Worker de Cloudflare:

| Carpeta | Qué hay |
| --- | --- |
| `src/` | Pantallas en React. `servicios/almacen.js` y `servicios/envio.js` manejan lo que espera señal |
| `public/sw.js` | Service worker: guarda la app en el celular para que abra sin señal |
| `worker/` | API: usuarios, lecturas, fotos y administración |
| `migrations/` | Tablas de la base de datos (D1). Las fotos van a R2 |

## Probar en la computadora

Crear un archivo `.dev.vars` con `CODIGO_INICIAL=algo` (no se sube a GitHub) y después:

```
npm install
npm run dev:api   # API con base y fotos locales
npm run dev       # pantallas, en otra terminal
```

`npm test` corre las pruebas de la API y `npm run lint` revisa el código.

## Publicar

La primera vez hay que activar R2 en el panel de Cloudflare. Después:

```
npm run deploy
npx wrangler secret put CODIGO_INICIAL
```

La primera publicación crea la base y el espacio de fotos, y anota el id de la base en `wrangler.jsonc`: hay que subir ese cambio. Al abrir la app por primera vez, pide el código inicial para crear el usuario de administración.

## Datos de socios

El padrón tiene datos personales. No se sube al repositorio (los `.xlsx` están ignorados) y las pruebas usan nombres inventados.
