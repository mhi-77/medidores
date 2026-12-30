import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { getPlatformProxy } from 'wrangler'
import worker from '../worker/index.js'

// Corre el Worker contra una D1 y un R2 locales, en memoria. No toca Cloudflare.
let plataforma
let env
const sesiones = {}
const MES = '2026-11'

async function pedir(quien, metodo, ruta, cuerpo, tipo = 'application/json') {
  const headers = { Cookie: sesiones[quien] ?? '' }
  if (cuerpo !== undefined) {
    headers['Content-Type'] = tipo
    if (tipo === 'application/json') cuerpo = JSON.stringify(cuerpo)
    headers['Content-Length'] = String(cuerpo.length)
  }
  const esperas = []
  const res = await worker.fetch(
    new Request(`https://medidores.test${ruta}`, { method: metodo, headers, body: cuerpo }),
    env, { waitUntil: (p) => esperas.push(p) },
  )
  await Promise.all(esperas)
  const cookie = res.headers.get('Set-Cookie')
  if (cookie) sesiones[quien] = cookie.split(';')[0]
  return { estado: res.status, datos: res.headers.get('Content-Type').includes('json') ? await res.json() : await res.arrayBuffer() }
}

// Salta a un período sin pasar por los cierres.
const habilitar = (mes) => env.DB.prepare('INSERT INTO periodo (id, mes) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET mes = excluded.mes').bind(mes).run()

const deLote = async (lote, mes = MES) =>
  (await pedir('admin', 'GET', `/api/planilla/${mes}`)).datos.medidores.find((m) => m.lote === lote)

before(async () => {
  plataforma = await getPlatformProxy({ persist: false })
  env = { ...plataforma.env, CODIGO_INICIAL: 'codigo-de-prueba' }
  const carpeta = new URL('../migrations/', import.meta.url)
  const sql = readdirSync(carpeta).sort().map((f) => readFileSync(new URL(f, carpeta), 'utf8')).join('\n').replace(/--.*$/gm, '')
  await env.DB.batch(sql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => env.DB.prepare(s)))
})
after(() => plataforma.dispose())

test('primer uso: exige el código y sólo funciona una vez', async () => {
  assert.equal((await pedir('nadie', 'GET', '/api/yo')).datos.primerUso, true)
  const datos = { usuario: 'admin', nombre: 'Admin', clave: 'secreta1' }
  assert.equal((await pedir('nadie', 'POST', '/api/primer-uso', { ...datos, codigo: 'otro' })).estado, 403)
  assert.equal((await pedir('admin', 'POST', '/api/primer-uso', { ...datos, codigo: 'codigo-de-prueba' })).estado, 200)
  assert.equal((await pedir('nadie', 'POST', '/api/primer-uso', { ...datos, usuario: 'b', codigo: 'codigo-de-prueba' })).estado, 409)
})

test('usuarios y permisos', async () => {
  for (const u of ['ana', 'beto']) {
    assert.equal((await pedir('admin', 'POST', '/api/usuarios', { usuario: u, nombre: u, rol: 'lector', clave: 'lectura1' })).estado, 200)
    assert.equal((await pedir(u, 'POST', '/api/entrar', { usuario: u.toUpperCase(), clave: 'lectura1' })).estado, 200)
  }
  for (const [metodo, ruta] of [['PUT', '/api/padron'], ['GET', '/api/usuarios'], ['PUT', `/api/cierres/${MES}`]]) {
    assert.equal((await pedir('ana', metodo, ruta, metodo === 'GET' ? undefined : {})).estado, 403)
  }
  assert.equal((await pedir('nadie', 'GET', `/api/planilla/${MES}`)).estado, 401)
  assert.equal((await pedir('admin', 'PATCH', '/api/usuarios/1', { activo: false })).estado, 400)
})

test('al superusuario sólo lo cambia su propia sesión', async () => {
  const datos = { usuario: 'mhi', nombre: 'MHI', rol: 'admin', clave: 'secreta2' }
  const { id } = (await pedir('admin', 'POST', '/api/usuarios', datos)).datos
  const ruta = `/api/usuarios/${id}`
  assert.equal((await pedir('mhi', 'POST', '/api/entrar', datos)).estado, 200)
  for (const cambio of [{ activo: false }, { rol: 'lector' }, { clave: 'otraclave' }]) {
    assert.equal((await pedir('admin', 'PATCH', ruta, cambio)).estado, 403)
  }
  assert.equal((await pedir('mhi', 'GET', '/api/yo')).estado, 200)
  assert.equal((await pedir('mhi', 'PATCH', ruta, { activo: false })).estado, 400)
  assert.equal((await pedir('mhi', 'PATCH', ruta, { clave: 'nuevaclave' })).estado, 200)
  assert.equal((await pedir('mhi', 'POST', '/api/entrar', { usuario: 'mhi', clave: 'nuevaclave' })).estado, 200)
  const { usuarios } = (await pedir('mhi', 'GET', '/api/usuarios')).datos
  assert.deepEqual(usuarios.filter((u) => u.superusuario).map((u) => u.usuario), ['mhi'])
})

test('frena a quien prueba contraseñas', async () => {
  for (let i = 0; i < 5; i++) assert.equal((await pedir('x', 'POST', '/api/entrar', { usuario: 'beto', clave: 'mal' })).estado, 403)
  assert.equal((await pedir('x', 'POST', '/api/entrar', { usuario: 'beto', clave: 'lectura1' })).estado, 429)
})

test('la administración elige el primer período y lo puede cambiar si está vacío', async () => {
  assert.equal((await pedir('ana', 'GET', '/api/yo')).datos.periodos.habilitado, null)
  assert.equal((await pedir('ana', 'PUT', '/api/periodo', { mes: MES })).estado, 403)
  assert.equal((await pedir('admin', 'PUT', '/api/periodo', { mes: '2026-13' })).estado, 400)
  assert.equal((await pedir('admin', 'PUT', '/api/periodo', { mes: '2026-10' })).estado, 200)
  assert.deepEqual((await pedir('admin', 'PUT', '/api/periodo', { mes: MES })).datos.periodos, { habilitado: MES, cerrados: [] })
})

test('padrón: importa, rechaza repetidos y conserva lo que sale', async () => {
  const importar = (medidores, mes = MES) => pedir('admin', 'PUT', '/api/padron', { mes, medidores })
  const medidores = [
    { lote: '1', hilera: 'A', medidorCalle: '1', socio: '10', titular: 'Socio Uno', anterior: 100 },
    { lote: '129 A', hilera: 'C', medidorCalle: '1', socio: 'x', titular: 'Socio Dos' },
    { lote: '129 B', hilera: 'C', medidorCalle: '1', socio: '0', titular: 'Socio Tres' },
  ]
  assert.equal((await importar([...medidores, medidores[0]])).estado, 400)
  assert.equal((await importar(medidores, '2026-12')).estado, 409, 'no es el período habilitado')
  assert.equal((await importar(medidores)).estado, 200)
  const { datos } = await pedir('ana', 'GET', `/api/planilla/${MES}`)
  assert.deepEqual(datos.medidores.map((m) => [m.lote, m.anterior, m.anteriorMes]), [['1', 100, '2026-10'], ['129 A', null, null], ['129 B', null, null]])
  await importar(medidores.slice(0, 2))
  assert.equal(await deLote('129 B'), undefined)
  // Si la planilla viene sin el estado, no queda el de una importación anterior.
  await importar(medidores.map((m) => ({ ...m, anterior: null })))
  assert.equal((await deLote('1')).anterior, null)
  await importar(medidores)
  assert.equal((await deLote('1')).anterior, 100)
})

test('la calle del medidor define la recorrida, y la administración puede agregar un lote', async () => {
  const importar = (calle200) => pedir('admin', 'PUT', '/api/padron', {
    mes: MES, medidores: ['1', '129 A', '129 B', '200', '201'].map((lote) => ({ lote, titular: 'x', medidorCalle: { 200: calle200, 201: '2' }[lote] ?? '1' })),
  })
  const cambiar = (lote, datos) => pedir('admin', 'PATCH', `/api/padron/${lote}`, datos)
  const estado = async (lote) => {
    const { enRecorrida, recorridaManual, calle } = await deLote(lote)
    return [enRecorrida, recorridaManual, calle]
  }
  assert.equal((await importar('4')).estado, 400)
  await importar('0')
  assert.deepEqual(await estado('200'), [false, false, '0'])
  assert.deepEqual(await estado('201'), [true, false, '2'])

  assert.equal((await cambiar('200', { enRecorrida: true })).estado, 400, 'sin medidor en la planilla: falta decir la calle')
  assert.equal((await cambiar('200', { enRecorrida: true, calle: '3' })).estado, 200)
  assert.deepEqual(await estado('200'), [true, true, '3'])
  await cambiar('200', { enRecorrida: false })
  assert.deepEqual(await estado('200'), [false, false, '0'])
  await cambiar('200', { enRecorrida: true, calle: '3' })
  await cambiar('201', { enRecorrida: false })
  assert.deepEqual(await estado('201'), [false, true, '2'])

  await importar('0')
  assert.deepEqual(await estado('200'), [false, false, '0'], 'importar deshace lo elegido a mano')
  assert.deepEqual(await estado('201'), [true, false, '2'])
  assert.equal((await cambiar('999', { enRecorrida: true })).estado, 404)
})

test('lectura con foto, corrección y reemplazo de la foto', async () => {
  const ruta = `/api/lecturas/${MES}/129%20A`
  const [foto, otra] = [crypto.randomUUID(), crypto.randomUUID()]
  const subir = (id) => pedir('ana', 'PUT', `/api/fotos/${MES}/129%20A/${id}`, new Uint8Array([1, 2, 3]), 'image/jpeg')

  assert.equal((await pedir('ana', 'PUT', ruta, { valor: 50 })).estado, 400, 'sin foto ni motivo')
  assert.equal((await pedir('ana', 'PUT', ruta, { valor: 50, fotoId: foto })).estado, 400, 'la foto no llegó')
  assert.equal((await subir(foto)).estado, 200)
  assert.equal((await subir(foto)).estado, 200, 'reintento')
  assert.equal((await pedir('ana', 'PUT', ruta, { valor: 50, fotoId: foto })).estado, 200)
  assert.equal((await pedir('ana', 'PUT', ruta, { valor: 55 })).estado, 200, 'corrige sólo el número')

  const lectura = (await deLote('129 A')).lectura
  assert.equal(lectura.valor, 55)
  assert.equal((await pedir('ana', 'GET', lectura.foto)).datos.byteLength, 3)

  await subir(otra)
  await pedir('ana', 'PUT', ruta, { valor: 55, fotoId: otra })
  assert.equal((await env.FOTOS.list()).objects.length, 1, 'borra la foto reemplazada')
  assert.equal((await pedir('ana', 'PUT', `/api/fotos/${MES}/1/${foto}`, new Uint8Array(3), 'text/html')).estado, 415)
})

test('con lectura no se puede quitar de la recorrida; al borrarla, sí', async () => {
  const cambiar = (enRecorrida) => pedir('admin', 'PATCH', '/api/padron/201', { enRecorrida })
  await pedir('ana', 'PUT', `/api/lecturas/${MES}/201`, { valor: 5, sinFoto: 'x' })
  assert.equal((await cambiar(false)).estado, 409)
  assert.equal((await deLote('201')).enRecorrida, true)
  await pedir('ana', 'DELETE', `/api/lecturas/${MES}/201`)
  assert.equal((await cambiar(false)).estado, 200)
  assert.equal((await cambiar(true)).estado, 200)
})

test('una lectura atrasada de otra persona no pisa a la más nueva', async () => {
  const ruta = `/api/lecturas/${MES}/1`
  const ahora = Date.now()
  await pedir('ana', 'PUT', ruta, { valor: 120, sinFoto: 'tapa trabada', tomadaEn: ahora - 1000 })
  const tarde = await pedir('beto', 'PUT', ruta, { valor: 110, sinFoto: 'lluvia', tomadaEn: ahora - 5000 })
  assert.equal(tarde.datos.descartada, true)
  assert.equal((await deLote('1')).lectura.valor, 120)
})

test('la anterior sale del mes previo y la revisión se reinicia al corregir', async () => {
  const mes = '2026-12'
  await habilitar(mes)
  assert.equal((await deLote('1', mes)).anterior, 120)
  await pedir('ana', 'PUT', `/api/lecturas/${mes}/1`, { valor: 5, sinFoto: 'medidor nuevo' })
  await pedir('admin', 'POST', `/api/lecturas/${mes}/1/revisada`)
  assert.equal((await deLote('1', mes)).lectura.revisada, true)
  assert.ok((await deLote('1', mes)).lectura.revisadaPor && (await deLote('1', mes)).lectura.revisadaEn)
  assert.equal((await pedir('ana', 'DELETE', `/api/lecturas/${mes}/1/revisada`)).estado, 403)
  await pedir('admin', 'DELETE', `/api/lecturas/${mes}/1/revisada`)
  assert.deepEqual([(await deLote('1', mes)).lectura.revisada, (await deLote('1', mes)).lectura.revisadaEn], [false, null])
  await pedir('admin', 'POST', `/api/lecturas/${mes}/1/revisada`)
  await pedir('ana', 'PUT', `/api/lecturas/${mes}/1`, { valor: 6 })
  const { lectura } = await deLote('1', mes)
  assert.deepEqual([lectura.revisada, lectura.revisadaPor, lectura.revisadaEn], [false, null, null])
})

test('corregir sólo el número no cambia la fecha ni quién leyó; una foto nueva sí', async () => {
  const mes = '2027-05'
  await habilitar(mes)
  const ruta = `/api/lecturas/${mes}/1`
  const leida = Date.now() - 3 * 864e5
  await pedir('ana', 'PUT', ruta, { valor: 500, sinFoto: 'x', tomadaEn: leida })
  await pedir('admin', 'PUT', ruta, { valor: 505 })
  const { lectura } = await deLote('1', mes)
  assert.deepEqual([lectura.valor, lectura.tomadaEn, Boolean(lectura.corregidaEn)], [505, leida, true])
  assert.notEqual(lectura.por, lectura.corregidaPor)
  assert.equal((await deLote('1', '2027-06')).anteriorTomadaEn, leida)
  // Una lectura atrasada, posterior a la original pero anterior a la corrección, no la pisa.
  const tarde = await pedir('beto', 'PUT', ruta, { valor: 501, sinFoto: 'x', tomadaEn: leida + 1000 })
  assert.equal(tarde.datos.descartada, true)
  await pedir('ana', 'PUT', ruta, { valor: 506, sinFoto: 'x' })
  const nueva = (await deLote('1', mes)).lectura
  assert.ok(nueva.tomadaEn > leida && nueva.corregidaEn === null)
})

test('el estado corregido en la planilla le gana a la lectura, y la última corrección vale', async () => {
  const mes = '2026-12'
  await habilitar(mes)
  const medidores = ['1', '129 A', '129 B'].map((lote) => ({ lote, titular: 'x', medidorCalle: '1', anterior: lote === '1' ? 118 : null }))
  await pedir('admin', 'PUT', '/api/padron', { mes, medidores })
  assert.equal((await deLote('1', mes)).anterior, 118)
  assert.equal((await deLote('129 A', mes)).anterior, 55, 'sin estado en la planilla, queda la lectura')
  assert.equal((await deLote('1', '2027-01')).anterior, 6, 'el mes siguiente usa la lectura de diciembre')
  await habilitar(MES)
  await pedir('admin', 'PUT', `/api/lecturas/${MES}/1`, { valor: 119 })
  assert.equal((await deLote('1', mes)).anterior, 119)
})

test('guarda la observación y la quita si se corrige sin ella', async () => {
  const mes = '2027-03'
  await habilitar(mes)
  const ruta = `/api/lecturas/${mes}/1`
  await pedir('ana', 'PUT', ruta, { valor: 1, sinFoto: 'x', observacion: 'medidor nuevo' })
  assert.equal((await deLote('1', mes)).lectura.observacion, 'medidor nuevo')
  await pedir('ana', 'PUT', ruta, { valor: 900 })
  assert.equal((await deLote('1', mes)).lectura.observacion, null)
})

test('borrar saca la lectura y la foto, y respeta el cierre y las más nuevas', async () => {
  const mes = '2027-04'
  await habilitar(mes)
  const ruta = `/api/lecturas/${mes}/1`
  const cargar = async () => {
    const id = crypto.randomUUID()
    await pedir('ana', 'PUT', `/api/fotos/${mes}/1/${id}`, new Uint8Array(3), 'image/jpeg')
    await pedir('ana', 'PUT', ruta, { valor: 10, fotoId: id })
  }
  await cargar()
  assert.equal((await pedir('beto', 'DELETE', `${ruta}?en=${Date.now() - 60000}`)).datos.descartada, true)
  assert.equal((await pedir('ana', 'DELETE', ruta)).estado, 200)
  assert.equal((await deLote('1', mes)).lectura, null)
  assert.equal((await env.FOTOS.list({ prefix: `lecturas/${mes}/` })).objects.length, 0)
  assert.equal((await pedir('ana', 'DELETE', ruta)).estado, 200, 'reintento')
  await cargar()
  await pedir('admin', 'PUT', `/api/cierres/${mes}`, {})
  assert.equal((await pedir('ana', 'DELETE', ruta)).estado, 409)
  assert.equal((await pedir('admin', 'DELETE', ruta)).estado, 409)
  await pedir('admin', 'DELETE', `/api/cierres/${mes}`)
  assert.equal((await pedir('admin', 'DELETE', ruta)).estado, 200)
})

test('cerrar no habilita nada; el siguiente se habilita al importar o a mano', async () => {
  await env.DB.batch(['cierres', 'estados', 'lecturas'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)))
  await habilitar(MES)
  const cerrar = (mes) => pedir('admin', 'PUT', `/api/cierres/${mes}`, {})
  const reabrir = (mes) => pedir('admin', 'DELETE', `/api/cierres/${mes}`)
  const cargar = (quien, mes, valor = 130) => pedir(quien, 'PUT', `/api/lecturas/${mes}/1`, { valor, sinFoto: 'x' })
  const elegir = (mes) => pedir('admin', 'PUT', '/api/periodo', { mes })
  const importar = (mes, anterior) => pedir('admin', 'PUT', '/api/padron', { mes, medidores: [{ lote: '1', titular: 'x', medidorCalle: '1', anterior }] })

  await cargar('ana', MES)
  assert.equal((await elegir('2026-05')).estado, 409, 'ya tiene lecturas')
  assert.deepEqual((await cerrar(MES)).datos.periodos, { habilitado: null, cerrados: [MES] })
  assert.equal((await cerrar(MES)).estado, 409, 'doble clic')
  for (const mes of [MES, '2026-12']) assert.equal((await cargar('ana', mes)).estado, 409)
  assert.equal((await cargar('admin', '2026-12')).estado, 409)
  assert.equal((await cargar('admin', MES, 125)).estado, 409, 'cerrado también para la administración')
  assert.equal((await pedir('admin', 'POST', `/api/lecturas/${MES}/1/revisada`)).estado, 409)
  await reabrir(MES)
  assert.equal((await cargar('admin', MES, 125)).estado, 200, 'se corrige reabriendo')
  await cerrar(MES)

  // Sin importar: la anterior es la corregida.
  assert.equal((await elegir('2027-01')).estado, 409, 'no es el que sigue')
  assert.deepEqual((await elegir('2026-12')).datos.periodos, { habilitado: '2026-12', cerrados: [MES] })
  assert.equal((await deLote('1', '2026-12')).anterior, 125)
  assert.equal((await cargar('ana', '2026-12')).estado, 200)

  // Importar habilita; con uno abierto, sólo actualiza el padrón.
  await cerrar('2026-12')
  assert.equal((await importar('2026-12', 1)).estado, 409)
  assert.equal((await importar('2027-01', 128)).datos.periodos.habilitado, '2027-01')
  assert.equal((await importar('2027-01', 129)).datos.periodos.habilitado, '2027-01')
  assert.equal((await deLote('1', '2027-01')).anterior, 129)
  await cargar('ana', '2027-01', 140)
  const corregido = await deLote('1', '2026-12')
  assert.deepEqual([corregido.lectura.valor, corregido.enPlanilla], [130, 129], 'se conservan lo cargado y lo corregido')

  assert.equal((await reabrir(MES)).estado, 409, 'no es el último')
  assert.equal((await reabrir('2027-05')).estado, 409, 'nunca se cerró')
  assert.deepEqual((await reabrir('2026-12')).datos.periodos, { habilitado: '2026-12', cerrados: [MES] })
  assert.equal((await deLote('1', '2027-01')).lectura.valor, 140, 'lo cargado en el siguiente se conserva')
  await cerrar('2026-12')
  assert.equal((await reabrir('2026-12')).datos.periodos.habilitado, '2026-12', 'también sin haber habilitado el siguiente')
})

test('al habilitar se eliminan las fotos de dos períodos atrás y lo que pasa de 13', async () => {
  await env.DB.batch(['cierres', 'estados', 'lecturas'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)))
  for (const { key } of (await env.FOTOS.list()).objects) await env.FOTOS.delete(key)
  const meses = async (tabla) => (await env.DB.prepare(`SELECT DISTINCT mes FROM ${tabla} ORDER BY mes`).all()).results.map((f) => f.mes)
  const fotos = async () => (await env.FOTOS.list({ prefix: 'lecturas/' })).objects.map((o) => o.key.split('/')[1])
  const seElimina = async () => (await pedir('admin', 'GET', '/api/periodo/se-elimina')).datos
  const cargar = async (mes) => {
    const id = crypto.randomUUID()
    await pedir('ana', 'PUT', `/api/fotos/${mes}/1/${id}`, new Uint8Array(3), 'image/jpeg')
    assert.equal((await pedir('ana', 'PUT', `/api/lecturas/${mes}/1`, { valor: 10, fotoId: id })).estado, 200)
  }
  const cerrar = (mes) => pedir('admin', 'PUT', `/api/cierres/${mes}`, {})
  const importar = (mes) => pedir('admin', 'PUT', '/api/padron', { mes, medidores: [{ lote: '1', titular: 'x', medidorCalle: '1', anterior: 9 }] })

  await habilitar('2026-01')
  await cargar('2026-01')
  await cerrar('2026-01')
  for (let i = 2; i <= 13; i++) {
    const mes = i === 13 ? '2027-01' : `2026-${String(i).padStart(2, '0')}`
    await importar(mes)
    await cargar(mes)
    if (i < 13) await cerrar(mes)
  }
  assert.equal((await meses('lecturas')).length, 13)
  assert.deepEqual(await fotos(), ['2026-12', '2027-01'])
  const vieja = (await deLote('1', '2026-11')).lectura
  assert.deepEqual([vieja.valor, vieja.foto, vieja.fotoEliminada, vieja.sinFoto], [10, null, true, null])
  assert.equal((await pedir('ana', 'GET', '/api/fotos/2026-11/1')).estado, 404)

  // Reimportar con el período abierto no elimina nada.
  await env.DB.prepare("UPDATE lecturas SET foto = 'x' WHERE mes = '2026-05'").run()
  await importar('2027-01')
  assert.ok((await deLote('1', '2026-05')).lectura.foto)
  await env.DB.prepare("UPDATE lecturas SET foto = 'eliminada' WHERE mes = '2026-05'").run()

  await cerrar('2027-01')
  assert.equal((await pedir('ana', 'GET', '/api/periodo/se-elimina')).estado, 403)
  assert.deepEqual(await seElimina(), { mes: '2027-02', fotos: [{ mes: '2026-12', cantidad: 1 }], periodos: ['2026-01'] })
  assert.equal((await pedir('admin', 'PUT', '/api/periodo', { mes: '2027-02' })).estado, 200)
  for (const tabla of ['lecturas', 'estados', 'cierres']) assert.equal((await meses(tabla))[0], '2026-02', tabla)
  assert.deepEqual(await fotos(), ['2027-01'])
})

test('el resumen cuenta lecturas y fotos, y registra quién las descargó', async () => {
  const mes = '2030-01'
  await env.DB.prepare('DELETE FROM cierres').run()
  await habilitar(mes)
  const resumen = async () => (await pedir('admin', 'GET', '/api/periodos')).datos.resumen.find((r) => r.mes === mes)
  const cargarConFoto = async (lote, id, tomadaEn) => {
    assert.equal((await pedir('admin', 'PUT', `/api/fotos/${mes}/${lote}/${id}`, new Uint8Array([1]), 'image/jpeg')).estado, 200)
    assert.equal((await pedir('admin', 'PUT', `/api/lecturas/${mes}/${lote}`, { valor: 99999, fotoId: id, tomadaEn })).estado, 200)
  }
  const { lote: uno } = (await pedir('admin', 'GET', `/api/planilla/${mes}`)).datos.medidores.find((m) => m.enRecorrida)
  const vacio = await resumen()
  assert.deepEqual([vacio.lecturas, vacio.fotos, vacio.descarga, vacio.cierre], [0, 0, null, null])
  assert.ok(vacio.total > 0)

  const [a, b] = [crypto.randomUUID(), crypto.randomUUID()]
  const ahora = Date.now()
  await cargarConFoto(uno, a, ahora - 2000)
  assert.deepEqual([(await resumen()).fotos, (await resumen()).sinDescargar], [1, 1])

  const ruta = `/api/periodos/${mes}/descarga`
  assert.equal((await pedir('ana', 'POST', ruta, { fotos: [[uno, a]] })).estado, 403)
  assert.equal((await pedir('admin', 'POST', ruta, { fotos: [] })).estado, 400)
  assert.equal((await pedir('admin', 'POST', ruta, { fotos: [[uno, a]] })).estado, 200)
  assert.equal((await resumen()).sinDescargar, 0)
  assert.equal((await resumen()).descarga.por, 'Admin')

  // Si después cambia la foto, vuelve a faltar; y registrar la vieja no la da por descargada.
  await cargarConFoto(uno, b, ahora - 1000)
  assert.equal((await resumen()).sinDescargar, 1)
  assert.equal((await pedir('admin', 'POST', ruta, { fotos: [[uno, a]] })).estado, 200)
  assert.equal((await resumen()).sinDescargar, 1)

  // El total queda como estaba al cerrar, aunque después cambie el padrón.
  const { total } = await resumen()
  assert.equal((await pedir('admin', 'PUT', `/api/cierres/${mes}`)).estado, 200)
  await env.DB.prepare('UPDATE medidores SET activo = 0').run()
  assert.equal((await resumen()).total, total)
  assert.equal((await resumen()).cierre.por, 'Admin')
  await env.DB.prepare('UPDATE medidores SET activo = 1').run()
})

test('al cerrar se guarda el padrón, para comparar con el del período siguiente', async () => {
  await env.DB.batch(['cierres', 'estados', 'lecturas', 'padrones', 'importaciones'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)))
  await habilitar(MES)
  const importar = (mes, titular, calle = '1') => pedir('admin', 'PUT', '/api/padron', { mes, medidores: [{ lote: '1', titular, medidorCalle: calle }] })
  const comparar = async (mes) => (await pedir('admin', 'GET', `/api/padron/${mes}/anterior`)).datos
  assert.deepEqual(await comparar(MES), { previo: null, importado: null })
  await importar(MES, 'Uno')
  assert.equal((await comparar(MES)).importado.por, 'Admin')
  await pedir('admin', 'PUT', '/api/cierres/2027-05', {})
  await pedir('admin', 'PUT', `/api/cierres/${MES}`, {})
  const guardado = { mes: MES, total: 1, lotes: [{ lote: '1', titular: 'Uno', calle: '1', enRecorrida: true }] }
  assert.deepEqual(await comparar('2026-12'), { previo: guardado, importado: null })

  // Reabrir y corregir el padrón antes de importar el siguiente: vale el corregido.
  await pedir('admin', 'DELETE', `/api/cierres/${MES}`)
  await importar(MES, 'Dos')
  await pedir('admin', 'PUT', `/api/cierres/${MES}`, {})
  assert.equal((await comparar('2026-12')).previo.lotes[0].titular, 'Dos')

  // Reabrir con el siguiente ya importado: no lo pisa.
  await importar('2026-12', 'Tres', '0')
  await pedir('admin', 'DELETE', `/api/cierres/${MES}`)
  await pedir('admin', 'PUT', `/api/cierres/${MES}`, {})
  assert.equal((await comparar('2026-12')).previo.lotes[0].titular, 'Dos')
  assert.equal((await pedir('ana', 'GET', `/api/padron/${MES}/anterior`)).estado, 403)

  // Cerrado antes de que se guardara el padrón.
  await env.DB.prepare('DELETE FROM padrones').run()
  assert.deepEqual((await comparar('2026-12')).previo, { mes: MES, total: 0, lotes: null })
})

test('quitar el acceso corta la sesión abierta', async () => {
  const { datos } = await pedir('admin', 'GET', '/api/usuarios')
  await pedir('admin', 'PATCH', `/api/usuarios/${datos.usuarios.find((u) => u.usuario === 'beto').id}`, { activo: false })
  assert.equal((await pedir('beto', 'GET', '/api/yo')).estado, 401)
})
