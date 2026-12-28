import { actualizarSiIgual, leerCola } from './almacen'
import { api, ErrorApi } from './api'

let enCurso = null

// Manda lo pendiente, de a uno, incluido lo que se agregue mientras tanto. Se corta si no hay señal o venció la sesión;
// lo que no salió queda en la cola para el próximo intento.
async function enviar(usuarioId) {
  const avisos = []
  const intentados = new Set()
  for (;;) {
    const item = (await leerCola(usuarioId)).find((i) => !intentados.has(i.version))
    if (!item) return { avisos }
    intentados.add(item.version)
    const { mes, lote, valor, tomadaEn, foto, sinFoto, observacion } = item
    try {
      if (foto && !item.fotoSubida) {
        await api.subirFoto(mes, lote, foto.id, foto)
        await actualizarSiIgual(item, { fotoSubida: true })
      }
      const res = item.borrar
        ? await api.borrarLectura(mes, lote, tomadaEn)
        : await api.guardarLectura(mes, lote, { valor, tomadaEn, fotoId: foto?.id, sinFoto, observacion })
      if (res.descartada) avisos.push(`Lote ${lote}: ya había una lectura más nueva de otra persona y quedó esa.`)
      await actualizarSiIgual(item, null)
    } catch (error) {
      if (!(error instanceof ErrorApi) || error.estado >= 500 || error.estado === 429) return { avisos, sinConexion: true }
      if (error.estado === 401) return { avisos, sinSesion: true }
      await actualizarSiIgual(item, { error: error.message, fotoSubida: false })
    }
  }
}

export function enviarPendientes(usuarioId) {
  enCurso ??= enviar(usuarioId).finally(() => { enCurso = null })
  return enCurso
}
