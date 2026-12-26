// Error con mensaje pensado para mostrarle a la persona.
export class ErrorHttp extends Error {
  constructor(estado, mensaje, extra = {}) {
    super(mensaje)
    this.estado = estado
    this.extra = extra
  }
}

export function json(datos, init = {}) {
  return Response.json(datos, {
    ...init,
    headers: { 'Cache-Control': 'no-store', ...init.headers },
  })
}

export async function leerJson(request) {
  try {
    const datos = await request.json()
    if (datos && typeof datos === 'object') return datos
  } catch {
    // sigue abajo
  }
  throw new ErrorHttp(400, 'Los datos enviados no son válidos.')
}

export function texto(valor, maximo = 120) {
  return String(valor ?? '').trim().slice(0, maximo)
}
