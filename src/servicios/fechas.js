const ZONA = 'America/Argentina/Buenos_Aires'

export function mesActual() {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit' }).formatToParts()
  const de = (tipo) => partes.find((p) => p.type === tipo).value
  return `${de('year')}-${de('month')}`
}

export function restarMeses(mes, cantidad) {
  const [anio, numero] = mes.split('-').map(Number)
  return new Date(Date.UTC(anio, numero - 1 - cantidad, 1)).toISOString().slice(0, 7)
}

// El período habilitado o, si está cerrado, el que sigue. null: todavía no se eligió el primero.
export const proximoPeriodo = ({ habilitado, cerrados }) =>
  habilitado ?? (cerrados.length ? restarMeses(cerrados[0], -1) : null)

// Se conservan 13 períodos: el habilitado y los 12 anteriores. Este es el más viejo que queda.
export const primeroGuardado = (habilitado) => restarMeses(habilitado, 12)

// Las fotos ocupan mucho más: sólo se conservan las del habilitado y las del anterior.
export const primeroConFotos = (habilitado) => restarMeses(habilitado, 1)

// '2027-01' → 'Enero 2027'
export function nombreMes(mes) {
  const texto = new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-AR', { month: 'long', timeZone: 'UTC' })
  return `${texto[0].toUpperCase()}${texto.slice(1)} ${mes.slice(0, 4)}`
}

export const fechaHora = (ms) =>
  new Date(ms).toLocaleString('es-AR', { timeZone: ZONA, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })

// 2/12
export const diaMes = (ms) => new Date(ms).toLocaleDateString('es-AR', { timeZone: ZONA, day: 'numeric', month: 'numeric' })

// 02/12
export const diaMesCompleto = (ms) => new Date(ms).toLocaleDateString('es-AR', { timeZone: ZONA, day: '2-digit', month: '2-digit' })

// Días de calendario entre dos momentos, sin contar la hora.
export const diasEntre = (desde, hasta) => Math.round((fechaParaExcel(hasta) - fechaParaExcel(desde)) / 864e5)

// Excel no guarda zona horaria: se arma la fecha argentina como si fuera UTC.
export const fechaParaExcel = (ms) =>
  new Date(`${new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms)}T00:00:00Z`)
