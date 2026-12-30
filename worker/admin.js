import { proximoPeriodo, restarMeses } from '../src/servicios/fechas.js'
import { ErrorHttp, json, leerJson, texto } from './http.js'
import { borrarFotosViejas, habilitar, leerPeriodos, validarMes, verificarCarga } from './periodos.js'
import { cifrarClave } from './sesion.js'

// La administración da por buena una lectura dudosa, o deshace esa marca.
export async function marcarRevisada(env, usuario, [mes, lote], revisada) {
  await verificarCarga(env, validarMes(mes))
  const { meta } = await env.DB.prepare('UPDATE lecturas SET revisada = ?, revisada_por = ?, revisada_en = ? WHERE lote = ? AND mes = ?')
    .bind(...(revisada ? [1, usuario.id, Date.now()] : [0, null, null]), lote, mes).run()
  if (!meta.changes) throw new ErrorHttp(404, 'Esa lectura no existe.')
  return json({ ok: true })
}

// Reemplaza el padrón, con el estado de cada medidor antes de la recorrida de `mes`. Los lotes que ya no vienen se desactivan, no se borran,
// para no perder sus lecturas. Si `mes` todavía no estaba habilitado, queda habilitado.
export async function importarPadron(request, env, ctx, usuario) {
  const { mes, medidores } = await leerJson(request)
  const mesPrevio = restarMeses(validarMes(mes), 1)
  const periodos = await leerPeriodos(env)
  if (mes !== proximoPeriodo(periodos)) throw new ErrorHttp(409, 'Cambió el período habilitado. Recargá la página y volvé a pegar la tabla.')
  if (!Array.isArray(medidores) || !medidores.length || medidores.length > 2000) {
    throw new ErrorHttp(400, 'El padrón está vacío o es demasiado grande.')
  }
  const lotes = new Set()
  const filas = medidores.map((m, orden) => {
    const lote = texto(m?.lote, 20)
    if (!lote || lote.includes('/')) throw new ErrorHttp(400, `La fila ${orden + 1} no tiene un lote válido.`)
    if (lotes.has(lote)) throw new ErrorHttp(400, `El lote ${lote} está repetido.`)
    lotes.add(lote)
    const anterior = m.anterior ?? null
    if (anterior !== null && (!Number.isInteger(anterior) || anterior < 0)) {
      throw new ErrorHttp(400, `La lectura anterior del lote ${lote} no es un número entero.`)
    }
    const medidorCalle = texto(m.medidorCalle, 40)
    if (!/^[0-3]$/.test(medidorCalle)) throw new ErrorHttp(400, `"Medidor a calle" del lote ${lote} tiene que ser 0, 1, 2 o 3.`)
    return {
      lote, orden, anterior, medidorCalle,
      hilera: texto(m.hilera, 20),
      frenteCalle: texto(m.frenteCalle, 40),
      socio: texto(m.socio, 20),
      titular: texto(m.titular),
      enRecorrida: medidorCalle === '0' ? 0 : 1,
    }
  })
  const datos = JSON.stringify(filas)
  await env.DB.batch([
    env.DB.prepare('UPDATE medidores SET activo = 0, recorrida_manual = NULL, calle_manual = NULL'),
    env.DB.prepare(
      `INSERT INTO medidores (lote, orden, hilera, frente_calle, medidor_calle, socio, titular, en_recorrida)
       SELECT value ->> 'lote', value ->> 'orden', value ->> 'hilera', value ->> 'frenteCalle',
              value ->> 'medidorCalle', value ->> 'socio', value ->> 'titular', value ->> 'enRecorrida'
       FROM json_each(?) WHERE true
       ON CONFLICT (lote) DO UPDATE SET
         orden = excluded.orden, hilera = excluded.hilera, frente_calle = excluded.frente_calle,
         medidor_calle = excluded.medidor_calle, socio = excluded.socio, titular = excluded.titular,
         en_recorrida = excluded.en_recorrida, activo = 1`,
    ).bind(datos),
    env.DB.prepare(
      `INSERT INTO estados (lote, mes, valor)
       SELECT value ->> 'lote', ?2, value ->> 'anterior' FROM json_each(?1) WHERE value ->> 'anterior' IS NOT NULL
       ON CONFLICT (lote, mes) DO UPDATE SET valor = excluded.valor`,
    ).bind(datos, mesPrevio),
    // Con la celda vacía no queda el valor que haya dejado una importación equivocada.
    env.DB.prepare(
      `DELETE FROM estados WHERE mes = ?2 AND lote IN (SELECT value ->> 'lote' FROM json_each(?1) WHERE value ->> 'anterior' IS NULL)`,
    ).bind(datos, mesPrevio),
    env.DB.prepare(
      `INSERT INTO importaciones (mes, usuario_id, importado_en) VALUES (?, ?, ?)
       ON CONFLICT (mes) DO UPDATE SET usuario_id = excluded.usuario_id, importado_en = excluded.importado_en`,
    ).bind(mes, usuario.id, Date.now()),
    ...(periodos.habilitado ? [] : habilitar(env, mes)),
  ])
  if (!periodos.habilitado) ctx.waitUntil(borrarFotosViejas(env, mes))
  return json({ ok: true, cantidad: filas.length, periodos: await leerPeriodos(env) })
}

// Con qué comparar el padrón de `mes`: el del último período cerrado antes. De los cerrados
// cuando todavía no se guardaba el padrón queda sólo cuántos medidores había para leer.
export async function padronAnterior(env, [mes]) {
  validarMes(mes)
  const [cierre, lotes, importacion] = await env.DB.batch([
    env.DB.prepare('SELECT mes, total FROM cierres WHERE mes < ? ORDER BY mes DESC LIMIT 1').bind(mes),
    env.DB.prepare('SELECT lote, titular, calle, en_recorrida FROM padrones WHERE mes = (SELECT MAX(mes) FROM cierres WHERE mes < ?) ORDER BY orden').bind(mes),
    env.DB.prepare('SELECT i.importado_en, u.nombre FROM importaciones i JOIN usuarios u ON u.id = i.usuario_id WHERE i.mes = ?').bind(mes),
  ])
  const [previo] = cierre.results
  const [ultima] = importacion.results
  return json({
    previo: previo ? {
      mes: previo.mes,
      total: previo.total,
      lotes: lotes.results.length ? lotes.results.map((f) => ({ lote: f.lote, titular: f.titular, calle: f.calle, enRecorrida: f.en_recorrida === 1 })) : null,
    } : null,
    importado: ultima ? { en: ultima.importado_en, por: ultima.nombre } : null,
  })
}

export async function cambiarRecorrida(request, env, [lote]) {
  const { enRecorrida, calle } = await leerJson(request)
  const medidor = await env.DB.prepare('SELECT medidor_calle FROM medidores WHERE lote = ? AND activo = 1').bind(lote).first()
  if (!medidor) throw new ErrorHttp(404, 'Ese lote no está en el padrón.')
  // Con lectura seguiría en la recorrida igual, y saldría sin aviso si después se borra la lectura.
  if (!enRecorrida) {
    const mes = proximoPeriodo(await leerPeriodos(env))
    if (await env.DB.prepare('SELECT 1 FROM lecturas WHERE lote = ? AND mes = ?').bind(lote, mes).first()) {
      throw new ErrorHttp(409, `El lote ${lote} ya tiene lectura y no se puede quitar de la recorrida.`)
    }
  }
  // Si la planilla dice que no tiene medidor, para agregarlo hay que decir en qué calle está.
  const faltaCalle = Boolean(enRecorrida) && medidor.medidor_calle === '0'
  if (faltaCalle && !['1', '2', '3'].includes(calle)) throw new ErrorHttp(400, 'Falta la calle del medidor.')
  await env.DB.prepare('UPDATE medidores SET recorrida_manual = NULLIF(?, en_recorrida), calle_manual = ? WHERE lote = ?')
    .bind(Number(Boolean(enRecorrida)), faltaCalle ? calle : null, lote).run()
  return json({ ok: true })
}

export async function listarUsuarios(env) {
  const { results } = await env.DB.prepare('SELECT id, usuario, nombre, rol, activo FROM usuarios ORDER BY activo DESC, nombre').all()
  return json({ usuarios: results.map((u) => ({ ...u, activo: u.activo === 1, superusuario: esSuperusuario(u) })) })
}

// El superusuario maneja todo: nadie le quita el acceso ni la administración, y su
// contraseña se cambia sólo desde su propia sesión.
const SUPERUSUARIO = 'mhi'
const esSuperusuario = (u) => u.usuario.toLowerCase() === SUPERUSUARIO

const validarRol = (rol) => {
  if (rol !== 'lector' && rol !== 'admin') throw new ErrorHttp(400, 'El tipo de usuario no es válido.')
  return rol
}

export async function crearUsuario(request, env) {
  const datos = await leerJson(request)
  const usuario = texto(datos.usuario, 40)
  if (!usuario) throw new ErrorHttp(400, 'Falta el nombre de usuario.')
  const creado = await env.DB.prepare(
    'INSERT INTO usuarios (usuario, nombre, rol, clave) VALUES (?, ?, ?, ?) ON CONFLICT (usuario) DO NOTHING RETURNING id',
  ).bind(usuario, texto(datos.nombre) || usuario, validarRol(datos.rol), await cifrarClave(datos.clave)).first()
  if (!creado) throw new ErrorHttp(409, 'Ya existe un usuario con ese nombre.')
  return json({ ok: true, id: creado.id })
}

export async function cambiarUsuario(request, env, actual, [id]) {
  const datos = await leerJson(request)
  const fila = await env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(Number(id)).first()
  if (!fila) throw new ErrorHttp(404, 'Ese usuario no existe.')
  const rol = datos.rol === undefined ? fila.rol : validarRol(datos.rol)
  const activo = datos.activo === undefined ? fila.activo : Number(Boolean(datos.activo))
  if (esSuperusuario(fila) && fila.id !== actual.id) {
    throw new ErrorHttp(403, 'A este usuario sólo lo puede cambiar quien lo usa.')
  }
  if (fila.id === actual.id && (rol !== 'admin' || !activo)) {
    throw new ErrorHttp(400, 'No podés quitarte a vos el acceso de administración.')
  }
  const clave = datos.clave === undefined ? fila.clave : await cifrarClave(datos.clave)
  const cambios = [
    env.DB.prepare('UPDATE usuarios SET rol = ?, activo = ?, clave = ? WHERE id = ?').bind(rol, activo, clave, fila.id),
  ]
  // Con contraseña nueva, los celulares donde estaba abierta la sesión tienen que volver a entrar.
  if (datos.clave !== undefined && fila.id !== actual.id) {
    cambios.push(env.DB.prepare('DELETE FROM sesiones WHERE usuario_id = ?').bind(fila.id))
  }
  await env.DB.batch(cambios)
  return json({ ok: true })
}
