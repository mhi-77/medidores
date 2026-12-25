import { fechaParaExcel } from './fechas.js'

// Las librerías de Excel se cargan sólo al usarlas: los que toman lecturas no las bajan.
export async function leerFilas(archivo) {
  const { readSheet } = await import('read-excel-file/browser')
  return readSheet(archivo)
}

const numeroOTexto = (valor) => (/^\d+$/.test(valor) ? Number(valor) : valor || null)

const observacion = ({ anterior, enPadron, enRecorrida, lectura }) => [
  !enPadron ? 'Ya no está en el padrón' : !enRecorrida && 'Fuera de la recorrida',
  lectura?.observacion,
  lectura?.sinFoto && `Sin foto: ${lectura.sinFoto}`,
  lectura && anterior !== null && lectura.valor < anterior && 'Menor que la anterior',
].filter(Boolean).join('. ')

export async function exportarLecturas(mes, medidores) {
  const { default: escribir } = await import('write-excel-file/browser')
  const titulos = ['N° LOTE', 'HILERA', 'Fte a Calle', 'Medidor a Calle', 'N° SOCIO', 'TITULAR', 'LECTURA', 'FECHA', 'OBSERVACIONES']
  const filas = medidores.map((m) => [
    numeroOTexto(m.lote), m.hilera || null, numeroOTexto(m.frenteCalle), numeroOTexto(m.medidorCalle), numeroOTexto(m.socio), m.titular || null,
    m.lectura?.valor ?? null,
    m.lectura ? { value: fechaParaExcel(m.lectura.tomadaEn), type: Date, format: 'dd/mm/yyyy' } : null,
    observacion(m) || null,
  ])
  await escribir(
    [titulos.map((value) => ({ value, fontWeight: 'bold' })), ...filas],
    { sheet: `Lecturas ${mes}`, columns: [10, 8, 12, 16, 10, 34, 12, 12, 40].map((width) => ({ width })), stickyRowsCount: 1 },
  ).toFile(`lecturas-${mes}.xlsx`)
}

// Una celda por cada lote del padrón, en el orden de la planilla importada y vacía si no hay
// lectura: así, al pegarla en el Excel de cobros, cada valor cae en su fila.
// Cada celda termina en salto de línea, como copia Excel: sin el último, no cuenta la última si está vacía.
export const columnaParaPegar = (medidores) =>
  medidores.filter((m) => m.enPadron).map((m) => `${m.lectura?.valor ?? ''}\r\n`).join('')
