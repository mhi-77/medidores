import { fechaParaExcel } from './fechas'
import { interpretarPadron } from './padron'

// Las librerías de Excel se cargan sólo al usarlas: los que toman lecturas no las bajan.
export async function leerPadron(archivo) {
  const { readSheet } = await import('read-excel-file/browser')
  return interpretarPadron(await readSheet(archivo))
}

const numeroOTexto = (valor) => (/^\d+$/.test(valor) ? Number(valor) : valor || null)

const observacion = ({ anterior, enRecorrida, lectura }) => [
  !enRecorrida && 'Sin medidor',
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
