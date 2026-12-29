import { diaMesCompleto, fechaParaExcel } from './fechas.js'
import { consumoDe, esMenor, estaCorregida, estaRevisada, valorFinal } from './valores.js'

// Las librerías de Excel se cargan sólo al usarlas: los que toman lecturas no las bajan.
export async function leerFilas(archivo) {
  const { readSheet } = await import('read-excel-file/browser')
  return readSheet(archivo)
}

const numeroOTexto = (valor) => (/^\d+$/.test(valor) ? Number(valor) : valor || null)

const observacion = (m) => [
  !m.enPadron ? 'Ya no está en el padrón' : !m.enRecorrida && 'Fuera de la recorrida',
  estaCorregida(m) && `Corregida en la planilla (se había cargado ${m.lectura.valor})`,
  !m.lectura && valorFinal(m) !== null && 'Valor de la planilla, sin lectura en la app',
  m.lectura?.observacion,
  m.lectura?.sinFoto && `Sin foto: ${m.lectura.sinFoto}`,
  esMenor(m) && 'Menor que la anterior',
  estaRevisada(m) && (m.lectura.revisadaEn ? `Revisada por ${m.lectura.revisadaPor} el ${diaMesCompleto(m.lectura.revisadaEn)}` : 'Revisada'),
].filter(Boolean).join('. ')

const COLUMNAS = [
  ['N° LOTE', 10, (m) => numeroOTexto(m.lote)],
  ['Medidor a Calle', 16, (m) => numeroOTexto(m.calle)],
  ['N° SOCIO', 10, (m) => numeroOTexto(m.socio)],
  ['TITULAR', 34, (m) => m.titular || null],
  ['ANTERIOR', 12, (m) => m.anterior],
  ['LECTURA', 12, valorFinal],
  ['CONSUMO', 12, consumoDe],
  ['FECHA', 12, (m) => (m.lectura ? { value: fechaParaExcel(m.lectura.tomadaEn), type: Date, format: 'dd/mm/yyyy' } : null)],
  ['TOMADA POR', 16, (m) => m.lectura?.por || null],
  ['OBSERVACIONES', 40, (m) => observacion(m) || null],
]

export const filasDeExcel = (medidores) => [
  COLUMNAS.map(([titulo]) => ({ value: titulo, fontWeight: 'bold' })),
  ...medidores.map((m) => COLUMNAS.map(([, , dato]) => dato(m))),
]

// Es para control: va en el orden de la planilla. Para facturar se usa "Copiar lecturas".
export async function exportarLecturas(mes, medidores) {
  const { default: escribir } = await import('write-excel-file/browser')
  await escribir(
    filasDeExcel(medidores),
    { sheet: `Lecturas ${mes}`, columns: COLUMNAS.map(([, width]) => ({ width })), stickyRowsCount: 1 },
  ).toFile(`lecturas-${mes}.xlsx`)
}

// Una celda por cada lote del padrón, en el orden de la planilla importada y vacía si no hay
// lectura: así, al pegarla en el Excel de cobros, cada valor cae en su fila. Van los corregidos, para no pisar las correcciones del Excel.
// Cada celda termina en salto de línea, como copia Excel: sin el último, no cuenta la última si está vacía.
export const columnaParaPegar = (medidores) =>
  medidores.filter((m) => m.enPadron).map((m) => `${valorFinal(m) ?? ''}\r\n`).join('')
