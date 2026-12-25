const limpiar = (valor) => String(valor ?? '').replace(/\s+/g, ' ').trim()
const normalizar = (valor) => limpiar(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const COLUMNAS = {
  lote: (t) => t.includes('lote'),
  hilera: (t) => t.startsWith('hilera'),
  frenteCalle: (t) => t.startsWith('fte') || t.startsWith('frente'),
  medidorCalle: (t) => t.startsWith('medidor a calle'),
  socio: (t) => t.includes('socio') && !t.includes('nombre'),
  titular: (t) => t.startsWith('titular') || t.includes('nombre'),
  anterior: (t) => t.includes('anterior'),
}

// Convierte las filas de la hoja en medidores. Busca los encabezados por nombre, así
// no importa el orden de las columnas ni si hay un título arriba.
export function interpretarPadron(filas) {
  let columnas
  const inicio = filas.slice(0, 20).findIndex((fila) => {
    const textos = Array.from(fila, normalizar)
    columnas = Object.fromEntries(Object.entries(COLUMNAS).map(([campo, es]) => [campo, textos.findIndex(es)]))
    return columnas.lote >= 0 && columnas.titular >= 0
  })
  if (inicio < 0) throw new Error('No encontré los encabezados. La hoja tiene que tener al menos las columnas "N° LOTE" y "TITULAR".')

  const errores = []
  const vistos = new Set()
  const medidores = []
  filas.slice(inicio + 1).forEach((fila, i) => {
    const numero = inicio + i + 2
    const celda = (campo) => limpiar(columnas[campo] < 0 ? '' : fila[columnas[campo]])
    const lote = celda('lote').toUpperCase()
    if (!lote) {
      if (celda('titular')) errores.push(`Fila ${numero}: falta el lote.`)
      return
    }
    if (vistos.has(lote)) errores.push(`Fila ${numero}: el lote ${lote} está repetido.`)
    vistos.add(lote)
    const anterior = celda('anterior')
    if (anterior && !/^\d+$/.test(anterior)) errores.push(`Fila ${numero}: la lectura anterior "${anterior}" no es un número entero.`)
    medidores.push({
      lote,
      hilera: celda('hilera'),
      frenteCalle: celda('frenteCalle'),
      medidorCalle: celda('medidorCalle'),
      socio: celda('socio'),
      titular: celda('titular'),
      anterior: anterior ? Number(anterior) : null,
    })
  })
  return { medidores, errores, conAnterior: columnas.anterior >= 0 }
}
