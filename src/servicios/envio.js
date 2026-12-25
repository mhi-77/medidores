import { actualizarSiIgual, leerCola } from './almacen'
import { api, ErrorApi } from './api'

let enCurso = null

// Manda lo pendiente, una lectura por vez. Se corta si no hay señal o venció la sesión;
// lo que no salió queda en la cola para el próximo intento.
async function enviar(usuarioId) {
  const avisos = []
  for (const item of await leerCola(usuarioId)) {
    const { mes, lote, valor, tomadaEn, foto, sinFoto } = item
    try {
      if (foto && !item.fotoSubida) {
        await api.subirFoto(mes, lote, foto.id, foto)
        await actualizarSiIgual(item, { fotoSubida: true })
      }
      const res = await api.guardarLectura(mes, lote, { valor, tomadaEn, fotoId: foto?.id, sinFoto })
      if (res.descartada) avisos.push(`Lote ${lote}: ya había una lectura más nueva de otra persona y quedó esa.`)
      await actualizarSiIgual(item, null)
    } catch (error) {
      if (!(error instanceof ErrorApi) || error.estado >= 500 || error.estado === 429) return { avisos, sinConexion: true }
      if (error.estado === 401) return { avisos, sinSesion: true }
      await actualizarSiIgual(item, { error: error.message, fotoSubida: false })
    }
  }
  return { avisos }
}

export function enviarPendientes(usuarioId) {
  enCurso ??= enviar(usuarioId).finally(() => { enCurso = null })
  return enCurso
}
