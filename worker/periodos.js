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

export const claveFoto = (mes, lote, id) => `lecturas/${mes}/${lote}/${id}`

// Habilita un período y elimina lo que ya no se conserva: las fotos anteriores al período
// previo y los períodos que quedan fuera de los 13. Los archivos, con borrarFotosViejas.
export const habilitar = (env, mes) => [
  env.DB.prepare('INSERT INTO periodo (id, mes) VALUES (1, ?) ON CONFLICT (id) DO NOTHING').bind(mes),
  env.DB.prepare('UPDATE lecturas SET foto = ? WHERE foto IS NOT NULL AND mes < ?').bind(FOTO_ELIMINADA, primeroConFotos(mes)),
  ...['lecturas', 'estados', 'cierres', 'descargas', 'padrones', 'importaciones'].map((tabla) =>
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

// Cuántos medidores hay para leer en un período: los de la recorrida y los que ya tienen lectura.
const totalDe = (mes) => `(
  SELECT COUNT(*) FROM medidores m LEFT JOIN lecturas ll ON ll.lote = m.lote AND ll.mes = ${mes}
  WHERE ll.lote IS NOT NULL OR (m.activo = 1 AND COALESCE(m.recorrida_manual, m.en_recorrida) = 1))`

// Cómo está cada período, el habilitado y los cerrados, del más nuevo al más viejo.
export async function resumir(env) {
  const { results } = await env.DB.prepare(
    `SELECT p.mes, p.cerrado_en, uc.nombre AS cerro, COALESCE(p.total, ${totalDe('p.mes')}) AS total,
       COUNT(l.lote) AS lecturas,
       COALESCE(SUM(l.foto <> ?1), 0) AS fotos,
       COALESCE(SUM(l.foto <> ?1 AND l.foto IS NOT l.foto_descargada), 0) AS sin_descargar,
       COALESCE(SUM(l.foto = ?1), 0) AS eliminadas,
       d.descargada_en, ud.nombre AS descargo
     FROM (
       SELECT mes, NULL AS cerrado_en, NULL AS usuario_id, NULL AS total FROM periodo
       UNION ALL
       SELECT mes, cerrado_en, usuario_id, total FROM cierres
     ) p
     LEFT JOIN usuarios uc ON uc.id = p.usuario_id
     LEFT JOIN descargas d ON d.mes = p.mes
     LEFT JOIN usuarios ud ON ud.id = d.usuario_id
     LEFT JOIN lecturas l ON l.mes = p.mes
     GROUP BY p.mes ORDER BY p.mes DESC`,
  ).bind(FOTO_ELIMINADA).all()
  return json({
    resumen: results.map((f) => ({
      mes: f.mes,
      total: f.total,
      lecturas: f.lecturas,
      fotos: f.fotos,
      sinDescargar: f.sin_descargar,
      eliminadas: f.eliminadas,
      descarga: f.descargada_en && { en: f.descargada_en, por: f.descargo },
      cierre: f.cerrado_en && { en: f.cerrado_en, por: f.cerro },
    })),
  })
}

// Lo avisa el navegador después de armar el zip. `fotos`: [[lote, id], …], las que entraron.
export async function registrarDescarga(request, env, usuario, [mes]) {
  validarMes(mes)
  const { fotos } = await leerJson(request)
  if (!Array.isArray(fotos) || !fotos.length || !fotos.every((f) => Array.isArray(f) && f.length === 2)) {
    throw new ErrorHttp(400, 'Faltan las fotos descargadas.')
  }
  const claves = JSON.stringify(fotos.map(([lote, id]) => claveFoto(mes, lote, id)))
  await env.DB.batch([
    env.DB.prepare('UPDATE lecturas SET foto_descargada = foto WHERE mes = ? AND foto IN (SELECT value FROM json_each(?))').bind(mes, claves),
    env.DB.prepare(
      `INSERT INTO descargas (mes, usuario_id, descargada_en) VALUES (?, ?, ?)
       ON CONFLICT (mes) DO UPDATE SET usuario_id = excluded.usuario_id, descargada_en = excluded.descargada_en`,
    ).bind(mes, usuario.id, Date.now()),
  ])
  return json({ ok: true })
}

// Guarda el padrón del período que se cierra. Si se había reabierto después de importar el del
// siguiente, el que está ahora es ése, y queda el que se guardó la primera vez.
const guardarPadron = (env, mes) => {
  const corresponde = `EXISTS (SELECT 1 FROM periodo WHERE mes = ?1) AND NOT EXISTS (
    SELECT 1 FROM importaciones WHERE mes > ?1 AND importado_en > COALESCE((SELECT importado_en FROM importaciones WHERE mes = ?1), 0))`
  return [
    env.DB.prepare(`DELETE FROM padrones WHERE mes = ?1 AND ${corresponde}`).bind(mes),
    env.DB.prepare(
      `INSERT INTO padrones (mes, lote, orden, titular, calle, en_recorrida)
       SELECT ?1, lote, orden, titular, COALESCE(calle_manual, medidor_calle), COALESCE(recorrida_manual, en_recorrida)
       FROM medidores WHERE activo = 1 AND ${corresponde}`,
    ).bind(mes),
  ]
}

export async function cerrarPeriodo(env, usuario, [mes]) {
  validarMes(mes)
  const [cierre] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO cierres (mes, usuario_id, cerrado_en, total) SELECT mes, ?, ?, ${totalDe('periodo.mes')} FROM periodo WHERE mes = ?`)
      .bind(usuario.id, Date.now(), mes),
    ...guardarPadron(env, mes),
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
