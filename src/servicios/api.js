// Error que contestó el servidor. Si no hay conexión, fetch tira otro tipo de error.
export class ErrorApi extends Error {
  constructor(estado, datos) {
    super(datos?.error || 'El servidor no respondió bien. Probá de nuevo.')
    this.estado = estado
    this.datos = datos
  }
}

export const mensajeDe = (error) =>
  error instanceof ErrorApi ? error.message : 'No hay conexión. Probá de nuevo cuando tengas señal.'

async function pedir(metodo, ruta, { cuerpo, tipo, espera = 20000 } = {}) {
  const res = await fetch(ruta, {
    method: metodo,
    headers: tipo ? { 'Content-Type': tipo } : undefined,
    body: cuerpo,
    signal: AbortSignal.timeout(espera),
  })
  const datos = await res.json().catch(() => null)
  if (!res.ok || !datos) throw new ErrorApi(res.status, datos)
  return datos
}

const conJson = (metodo) => (ruta, datos) =>
  pedir(metodo, ruta, { cuerpo: JSON.stringify(datos ?? {}), tipo: 'application/json' })

const rutaLote = (mes, lote) => `${mes}/${encodeURIComponent(lote)}`

export const api = {
  get: (ruta) => pedir('GET', ruta),
  post: conJson('POST'),
  put: conJson('PUT'),
  patch: conJson('PATCH'),
  borrar: (ruta) => pedir('DELETE', ruta),
  planilla: (mes) => pedir('GET', `/api/planilla/${mes}`),
  subirFoto: (mes, lote, id, foto) =>
    pedir('PUT', `/api/fotos/${rutaLote(mes, lote)}/${id}`, { cuerpo: foto.datos, tipo: foto.tipo, espera: 90000 }),
  guardarLectura: (mes, lote, datos) => conJson('PUT')(`/api/lecturas/${rutaLote(mes, lote)}`, datos),
  borrarLectura: (mes, lote, en) => pedir('DELETE', `/api/lecturas/${rutaLote(mes, lote)}?en=${en}`),
  // Va el id de cada foto: si mientras tanto llegó otra, ésa sigue sin descargar.
  registrarDescarga: (mes, medidores) =>
    conJson('POST')(`/api/periodos/${mes}/descarga`, { fotos: medidores.map((m) => [m.lote, m.lectura.foto.split('?v=')[1]]) }),
  marcarRevisada: (mes, lote) => conJson('POST')(`/api/lecturas/${rutaLote(mes, lote)}/revisada`),
  desmarcarRevisada: (mes, lote) => conJson('DELETE')(`/api/lecturas/${rutaLote(mes, lote)}/revisada`),
}
