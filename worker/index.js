import * as admin from './admin.js'
import { ErrorHttp, json } from './http.js'
import * as lecturas from './lecturas.js'
import * as periodos from './periodos.js'
import * as sesion from './sesion.js'

// [método, ruta, acceso, función]. Cada ":x" de la ruta llega, en orden, en `partes`.
const RUTAS = [
  ['POST', '/api/entrar', 'publico', (c) => sesion.entrar(c.request, c.env)],
  ['POST', '/api/salir', 'publico', (c) => sesion.salir(c.request, c.env)],
  ['POST', '/api/primer-uso', 'publico', (c) => sesion.primerUso(c.request, c.env)],

  ['GET', '/api/yo', 'todos', async (c) => json({ usuario: c.usuario, periodos: await periodos.leerPeriodos(c.env) })],
  ['GET', '/api/planilla/:mes', 'todos', (c) => lecturas.planilla(c.env, c.partes[0])],
  ['PUT', '/api/fotos/:mes/:lote/:id', 'todos', (c) => lecturas.subirFoto(c.request, c.env, c.partes)],
  ['GET', '/api/fotos/:mes/:lote', 'todos', (c) => lecturas.verFoto(c.env, c.partes)],
  ['PUT', '/api/lecturas/:mes/:lote', 'todos', (c) => lecturas.guardarLectura(c.request, c.env, c.ctx, c.usuario, c.partes)],
  ['DELETE', '/api/lecturas/:mes/:lote', 'todos', (c) => lecturas.borrarLectura(c.request, c.env, c.usuario, c.partes)],

  ['POST', '/api/lecturas/:mes/:lote/revisada', 'admin', (c) => admin.marcarRevisada(c.env, c.usuario, c.partes, true)],
  ['DELETE', '/api/lecturas/:mes/:lote/revisada', 'admin', (c) => admin.marcarRevisada(c.env, c.usuario, c.partes, false)],
  ['GET', '/api/periodos', 'admin', (c) => periodos.resumir(c.env)],
  ['POST', '/api/periodos/:mes/descarga', 'admin', (c) => periodos.registrarDescarga(c.request, c.env, c.usuario, c.partes)],
  ['GET', '/api/periodo/se-elimina', 'admin', (c) => periodos.loQueSeElimina(c.env)],
  ['PUT', '/api/periodo', 'admin', (c) => periodos.elegirPeriodo(c.request, c.env, c.ctx)],
  ['PUT', '/api/cierres/:mes', 'admin', (c) => periodos.cerrarPeriodo(c.env, c.usuario, c.partes)],
  ['DELETE', '/api/cierres/:mes', 'admin', (c) => periodos.reabrirPeriodo(c.env, c.partes)],
  ['PUT', '/api/padron', 'admin', (c) => admin.importarPadron(c.request, c.env, c.ctx, c.usuario)],
  ['GET', '/api/padron/:mes/anterior', 'admin', (c) => admin.padronAnterior(c.env, c.partes)],
  ['PATCH', '/api/padron/:lote', 'admin', (c) => admin.cambiarRecorrida(c.request, c.env, c.partes)],
  ['GET', '/api/usuarios', 'admin', (c) => admin.listarUsuarios(c.env)],
  ['POST', '/api/usuarios', 'admin', (c) => admin.crearUsuario(c.request, c.env)],
  ['PATCH', '/api/usuarios/:id', 'admin', (c) => admin.cambiarUsuario(c.request, c.env, c.usuario, c.partes)],
].map(([metodo, ruta, acceso, atender]) => ({
  metodo, acceso, atender, patron: new RegExp(`^${ruta.replace(/:\w+/g, '([^/]+)')}$`),
}))

async function atender(request, env, ctx) {
  const { pathname } = new URL(request.url)
  for (const ruta of RUTAS) {
    const partes = ruta.metodo === request.method && pathname.match(ruta.patron)
    if (!partes) continue
    const usuario = ruta.acceso === 'publico' ? null : await sesion.usuarioDe(request, env)
    if (ruta.acceso === 'admin' && usuario.rol !== 'admin') {
      throw new ErrorHttp(403, 'Esto es sólo para la administración.')
    }
    return ruta.atender({ request, env, ctx, usuario, partes: partes.slice(1).map(decodeURIComponent) })
  }
  throw new ErrorHttp(404, 'No existe.')
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await atender(request, env, ctx)
    } catch (error) {
      if (error instanceof ErrorHttp) return json({ error: error.message, ...error.extra }, { status: error.estado })
      if (error instanceof URIError) return json({ error: 'La dirección no es válida.' }, { status: 400 })
      console.error(error)
      return json({ error: 'Error del servidor. Probá de nuevo en un rato.' }, { status: 500 })
    }
  },
}
