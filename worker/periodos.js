import { primeroConFotos, primeroGuardado, proximoPeriodo } from '../src/servicios/fechas.js'
import { ErrorHttp, json, leerJson } from './http.js'

export function validarMes(mes) {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes ?? '')) throw new ErrorHttp(400, 'El período no es válido.')
  return mes
}

// { habilitado: 'AAAA-MM' o null, cerrados: del más nuevo al más viejo }
// Entre que se cierra un período y se habilita el siguiente, no hay ninguno habilitado.
export async function leerPeriodos(env) {
  const [periodo, cierres] = await env.DB.batch([
    env.DB.prepare('SELECT mes FROM periodo'),
    env.DB.prepare('SELECT mes FROM cierres ORDER BY mes DESC'),
  ])
  return { habilitado: periodo.results[0]?.mes ?? null, cerrados: cierres.results.map((c) => c.mes) }
}

// Sólo se carga y corrige en el período habilitado. Para corregir uno cerrado hay que reabrirlo.
export async function verificarCarga(env, mes) {
  const { habilitado, cerrados } = await leerPeriodos(env)
  if (mes === habilitado) return
  throw new ErrorHttp(409, cerrados.includes(mes)
    ? 'Este período está cerrado.'
    : 'Este período no está habilitado. Se envía cuando la administración lo habilite.')
}

// Lo que queda en lecturas.foto cuando se elimina la foto, para distinguirla de una lectura
// cargada sin foto.
export const FOTO_ELIMINADA = 'eliminada'

// Habilita un período y elimina lo que ya no se conserva: las fotos anteriores al período
// previo y los períodos que quedan fuera de los 13. Los archivos, con borrarFotosViejas.
export const habilitar = (env, mes) => [
  env.DB.prepare('INSERT INTO periodo (id, mes) VALUES (1, ?) ON CONFLICT (id) DO NOTHING').bind(mes),
  env.DB.prepare('UPDATE lecturas SET foto = ? WHERE foto IS NOT NULL AND mes < ?').bind(FOTO_ELIMINADA, primeroConFotos(mes)),
  ...['lecturas', 'estados', 'cierres'].map((tabla) =>
    env.DB.prepare(`DELETE FROM ${tabla} WHERE mes < ?`).bind(primeroGuardado(mes))),
]

// Las claves son lecturas/AAAA-MM/… y R2 las lista en orden, así que las viejas vienen
// primero. Si falla, lo que quede se borra la próxima vez.
export async function borrarFotosViejas(env, mes) {
  const limite = `lecturas/${primeroConFotos(mes)}`
  for (;;) {
    const { objects } = await env.FOTOS.list({ prefix: 'lecturas/' })
    const viejas = objects.map((o) => o.key).filter((clave) => clave < limite)
    if (!viejas.length) return
    await env.FOTOS.delete(viejas)
  }
}

// Qué se eliminaría al habilitar el período que sigue, para avisarlo antes de confirmar.
export async function loQueSeElimina(env) {
  const mes = proximoPeriodo(await leerPeriodos(env))
  if (!mes) return json({ mes, fotos: [], periodos: [] })
  const [fotos, periodos] = await env.DB.batch([
    env.DB.prepare('SELECT mes, COUNT(*) AS cantidad FROM lecturas WHERE mes < ? AND foto <> ? GROUP BY mes ORDER BY mes').bind(primeroConFotos(mes), FOTO_ELIMINADA),
    env.DB.prepare('SELECT mes FROM lecturas WHERE mes < ?1 UNION SELECT mes FROM cierres WHERE mes < ?1 ORDER BY mes').bind(primeroGuardado(mes)),
  ])
  return json({ mes, fotos: fotos.results, periodos: periodos.results.map((p) => p.mes) })
}

// Elige el primer período, que se puede cambiar mientras no tenga lecturas, o habilita el
// que sigue al último cerrado sin importar el padrón.
export async function elegirPeriodo(request, env, ctx) {
  const mes = validarMes((await leerJson(request)).mes)
  const periodos = await leerPeriodos(env)
  if (periodos.cerrados.length) {
    if (periodos.habilitado || mes !== proximoPeriodo(periodos)) {
      throw new ErrorHttp(409, 'Sólo se puede habilitar el período que sigue al último cerrado. Recargá la página.')
    }
    await env.DB.batch(habilitar(env, mes))
    ctx.waitUntil(borrarFotosViejas(env, mes))
  } else {
    const { meta } = await env.DB.prepare(
      `INSERT INTO periodo (id, mes) SELECT 1, ?
       WHERE NOT EXISTS (SELECT 1 FROM lecturas l JOIN periodo p ON p.mes = l.mes)
       ON CONFLICT (id) DO UPDATE SET mes = excluded.mes`,
    ).bind(mes).run()
    if (!meta.changes) throw new ErrorHttp(409, 'El período ya tiene lecturas y no se puede cambiar.')
  }
  return json({ periodos: await leerPeriodos(env) })
}

export async function cerrarPeriodo(env, usuario, [mes]) {
  validarMes(mes)
  const [cierre] = await env.DB.batch([
    env.DB.prepare('INSERT INTO cierres (mes, usuario_id, cerrado_en) SELECT mes, ?, ? FROM periodo WHERE mes = ?')
      .bind(usuario.id, Date.now(), mes),
    env.DB.prepare('DELETE FROM periodo WHERE mes = ?').bind(mes),
  ])
  if (!cierre.meta.changes) throw new ErrorHttp(409, 'Ese período no es el habilitado. Recargá la página.')
  return json({ periodos: await leerPeriodos(env) })
}

// Sólo el último cerrado. Si ya se había habilitado el siguiente, deja de estarlo, pero lo
// cargado ahí se conserva.
export async function reabrirPeriodo(env, [mes]) {
  validarMes(mes)
  const [, cierre] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO periodo (id, mes) SELECT 1, ?1 WHERE ?1 = (SELECT MAX(mes) FROM cierres)
       ON CONFLICT (id) DO UPDATE SET mes = excluded.mes`,
    ).bind(mes),
    env.DB.prepare('DELETE FROM cierres WHERE mes = ?1 AND EXISTS (SELECT 1 FROM periodo WHERE mes = ?1)').bind(mes),
  ])
  if (!cierre.meta.changes) throw new ErrorHttp(409, 'Sólo se puede reabrir el último período cerrado.')
  return json({ periodos: await leerPeriodos(env) })
}
