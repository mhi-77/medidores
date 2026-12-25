import { restarMeses } from '../src/servicios/fechas.js'
import { ErrorHttp, json, leerJson } from './http.js'

export function validarMes(mes) {
  if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(mes ?? '')) throw new ErrorHttp(400, 'El período no es válido.')
  return mes
}

// { habilitado: 'AAAA-MM' o null, cerrados: del más nuevo al más viejo }
export async function leerPeriodos(env) {
  const [periodo, cierres] = await env.DB.batch([
    env.DB.prepare('SELECT mes FROM periodo'),
    env.DB.prepare('SELECT mes FROM cierres ORDER BY mes DESC'),
  ])
  return { habilitado: periodo.results[0]?.mes ?? null, cerrados: cierres.results.map((c) => c.mes) }
}

// Se carga en el período habilitado. Los cerrados los corrige sólo la administración.
export async function verificarCarga(env, mes, usuario) {
  const { habilitado, cerrados } = await leerPeriodos(env)
  if (mes === habilitado) return
  if (!cerrados.includes(mes)) throw new ErrorHttp(409, 'Este período no está habilitado. Se envía cuando la administración lo habilite.')
  if (usuario.rol !== 'admin') throw new ErrorHttp(409, 'La administración ya cerró este período.')
}

// Elige el primer período. Después avanza solo con cada cierre; mientras no haya nada
// cargado ni cerrado se puede cambiar, por si se eligió mal.
export async function elegirPeriodo(request, env) {
  const mes = validarMes((await leerJson(request)).mes)
  const { meta } = await env.DB.prepare(
    `INSERT INTO periodo (id, mes) SELECT 1, ?
     WHERE NOT EXISTS (SELECT 1 FROM cierres)
       AND NOT EXISTS (SELECT 1 FROM lecturas l JOIN periodo p ON p.mes = l.mes)
     ON CONFLICT (id) DO UPDATE SET mes = excluded.mes`,
  ).bind(mes).run()
  if (!meta.changes) throw new ErrorHttp(409, 'El período ya tiene lecturas o cierres y no se puede cambiar.')
  return json({ periodos: await leerPeriodos(env) })
}

export async function cerrarPeriodo(env, usuario, [mes]) {
  validarMes(mes)
  const [cierre] = await env.DB.batch([
    env.DB.prepare('INSERT INTO cierres (mes, usuario_id, cerrado_en) SELECT mes, ?, ? FROM periodo WHERE mes = ?')
      .bind(usuario.id, Date.now(), mes),
    env.DB.prepare('UPDATE periodo SET mes = ? WHERE mes = ?').bind(restarMeses(mes, -1), mes),
  ])
  if (!cierre.meta.changes) throw new ErrorHttp(409, 'Ese período no es el habilitado. Recargá la página.')
  return json({ periodos: await leerPeriodos(env) })
}

// Sólo el último cerrado: vuelve a ser el habilitado, y lo cargado en el siguiente se conserva.
export async function reabrirPeriodo(env, [mes]) {
  const siguiente = restarMeses(validarMes(mes), -1)
  const [cierre] = await env.DB.batch([
    env.DB.prepare('DELETE FROM cierres WHERE mes = ? AND EXISTS (SELECT 1 FROM periodo WHERE mes = ?)').bind(mes, siguiente),
    env.DB.prepare('UPDATE periodo SET mes = ?1 WHERE mes = ?2 AND NOT EXISTS (SELECT 1 FROM cierres WHERE mes = ?1)').bind(mes, siguiente),
  ])
  if (!cierre.meta.changes) throw new ErrorHttp(409, 'Sólo se puede reabrir el último período cerrado.')
  return json({ periodos: await leerPeriodos(env) })
}
