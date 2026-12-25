import { ErrorApi } from './api'
import { fotoDe } from './valores'

const A_LA_VEZ = 5
const EXTENSIONES = { 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif' }

async function bajar(ruta) {
  const res = await fetch(ruta, { signal: AbortSignal.timeout(60000) })
  if (res.status === 404) return null
  if (!res.ok) throw new ErrorApi(res.status, await res.json().catch(() => null))
  return { datos: new Uint8Array(await res.arrayBuffer()), extension: EXTENSIONES[res.headers.get('Content-Type')] ?? 'jpg' }
}

// Baja las fotos de un período y las entrega en un zip. Si falla la conexión no entrega nada,
// para que no parezca completo. Devuelve los lotes cuya foto ya no está en el servidor.
export async function descargarFotos(mes, medidores, onAvance) {
  const { zipSync } = await import('fflate')
  const pendientes = medidores.filter(fotoDe)
  const total = pendientes.length
  const archivos = {}
  const faltan = []
  let listas = 0
  onAvance(0, total)
  await Promise.all(Array.from({ length: A_LA_VEZ }, async () => {
    for (let m = pendientes.shift(); m; m = pendientes.shift()) {
      const foto = await bajar(fotoDe(m))
      if (foto) archivos[`lote-${m.lote.replace(/[^\p{L}\p{N}]+/gu, '-')}_${mes}.${foto.extension}`] = foto.datos
      else faltan.push(m.lote)
      onAvance(++listas, total)
    }
  }))
  // Las fotos ya vienen comprimidas: se guardan tal cual.
  const url = URL.createObjectURL(new Blob([zipSync(archivos, { level: 0 })], { type: 'application/zip' }))
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = `fotos-${mes}.zip`
  enlace.click()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
  return faltan
}
