import { consumoDe, valorFinal } from './valores.js'

// Qué se compara en cada columna de Revisión. null: no hay dato.
const DATO = {
  lote: (m) => m.lote,
  titular: (m) => m.titular || null,
  anterior: (m) => m.anterior,
  lectura: valorFinal,
  consumo: consumoDe,
  tomada: (m) => m.lectura?.tomadaEn ?? null,
  foto: (m) => (m.lectura?.foto ? '0' : m.lectura?.fotoEliminada ? '1' : m.lectura?.sinFoto || null), // con foto primero; después, por motivo
  observacion: (m) => m.lectura?.observacion || null,
}

// `numeric`: el lote 2 va antes que el 10, y el 129 A antes que el 129 B.
const { compare } = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })

// Los que no tienen dato quedan al final, tanto de menor a mayor como al revés.
// Sin orden elegido, o si empatan, queda el de la planilla.
export function ordenar(medidores, orden) {
  if (!orden) return medidores
  const dato = DATO[orden.columna]
  const sentido = orden.alReves ? -1 : 1
  return [...medidores].sort((a, b) => {
    const [x, y] = [dato(a) ?? null, dato(b) ?? null]
    if (x === null || y === null) return (x === null) - (y === null)
    return sentido * (typeof x === 'number' ? x - y : compare(x, y))
  })
}

// Primer toque, de menor a mayor; segundo, al revés; tercero, como la planilla.
export function siguienteOrden(orden, columna) {
  if (orden?.columna !== columna) return { columna, alReves: false }
  return orden.alReves ? null : { columna, alReves: true }
}
