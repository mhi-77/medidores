# Lectura de Medidores

App web para tomar las lecturas de los medidores de luz del club. Se carga el número a mano y la foto queda como respaldo.

- **Quienes toman lecturas** recorren los lotes desde el celular. Sin señal, las lecturas y fotos quedan guardadas en el celular y se envían solas cuando vuelve.
- **La administración** pega cada mes la tabla de estados de su Excel de cobros (de ahí salen el padrón y la lectura anterior), revisa lecturas y fotos, cierra el período, crea usuarios y copia la columna con las lecturas para pegarla en ese Excel.
- **El superusuario** (`mhi`) es de la administración, pero nadie le puede quitar el acceso y su contraseña se cambia sólo desde su propia sesión. Si se olvida, hay que cambiarla en la base.

El **período** que se carga lo habilita la administración y no depende de la fecha: en diciembre se pueden estar tomando los estados de noviembre. El primero se elige una vez; al cerrar uno no queda ninguno habilitado, y el siguiente se habilita al importar el padrón (o, en casos excepcionales, sin importar). Un período cerrado no se corrige, tampoco desde la administración: hay que reabrir el último. Todo eso se hace desde "Período".

La **recorrida** la define la columna "Medidor a calle" de esa tabla: 1 (norte), 2 (centro) o 3 (sur) es la calle donde está el medidor, y 0 es que el lote no tiene. La administración puede agregar o quitar un lote desde "Padrón" (si la tabla lo trae con 0, elige la calle); esos cambios valen hasta la próxima importación, que vuelve a tomar todo de la tabla. Un lote con lectura en el período no se puede quitar. Al cerrar un período se guarda el padrón como estaba, para mostrar en "Padrón" qué cambió en el siguiente.

Se conservan 13 períodos, el habilitado y los 12 anteriores. De las fotos, sólo las del habilitado y las del anterior. Lo que queda afuera se elimina al habilitar un período; antes se muestra qué es y se pueden descargar las fotos en un zip, que también está en "Período" con el registro de quién las descargó y cuándo. En la app y en la base se llama `mes` (AAAA-MM).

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

Cloudflare está conectado a este repositorio: cada push a la rama configurada (Worker `medidores` > Settings > Builds) compila y publica solo. La base D1 ya existe y su id está en `wrangler.jsonc`; el espacio de fotos (R2) se crea en la primera publicación.

El secreto `CODIGO_INICIAL` se carga en el panel de Cloudflare. La app lo pide una sola vez, para crear el primer usuario de administración.

Las migraciones nuevas de la base no se aplican solas. Antes de publicar un cambio que las necesite:

```
npx wrangler d1 migrations apply DB --remote
```

## Datos de socios

El padrón tiene datos personales. No se sube al repositorio (los `.xlsx` están ignorados) y las pruebas usan nombres inventados.
