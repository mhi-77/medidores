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

La base D1 ya existe y su id está en `wrangler.jsonc`. El espacio de fotos (R2) se crea solo la primera vez.

```
npm run deploy
npx wrangler secret put CODIGO_INICIAL
```

`npm run deploy` también aplica las migraciones nuevas de la base. Al abrir la app por primera vez, pide el código inicial para crear el usuario de administración.

## Datos de socios

El padrón tiene datos personales. No se sube al repositorio (los `.xlsx` están ignorados) y las pruebas usan nombres inventados.
