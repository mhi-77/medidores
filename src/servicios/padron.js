import { restarMeses } from './fechas.js'

const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC']
const ES_MES = /^(ene(ro)?|feb(rero)?|mar(zo)?|abr(il)?|mayo?|jun(io)?|jul(io)?|ago(sto)?|se[pt](t?iembre)?|oct(ubre)?|nov(iembre)?|dic(iembre)?)\.?([ \-/]*\d{2,4})?$/

export const columnaDe = (mes) => MESES[Number(mes.slice(5)) - 1]

const limpiar = (valor) => String(valor ?? '').replace(/\s+/g, ' ').trim()
const normalizar = (valor) => limpiar(valor).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const COLUMNAS = {
  lote: (t) => t.includes('lote'),
  hilera: (t) => t.startsWith('hilera'),
  frenteCalle: (t) => t.startsWith('fte') || t.startsWith('frente'),
  medidorCalle: (t) => t.startsWith('medidor a calle'),
  socio: (t) => t.includes('socio') && !t.includes('nombre'),
  titular: (t) => t.startsWith('titular') || t.includes('nombre'),
}

// 'ANTES', 'ENE'… 'DIC' si el encabezado es de una columna de estados; si no, null.
function columnaDeEstado(celda) {
  if (celda instanceof Date) return MESES[celda.getUTCMonth()]
  const texto = normalizar(celda)
  if (texto === 'antes') return 'ANTES'
  if (!ES_MES.test(texto)) return null
  return texto.startsWith('set') ? 'SEP' : texto.slice(0, 3).toUpperCase()
}

// Separa en celdas lo que Excel deja en el portapapeles: tabulaciones entre columnas y
// comillas alrededor de las celdas que tienen saltos de línea.
export function separarCeldas(texto) {
  const celda = /"((?:[^"]|"")*)"(?=\t|\r?\n|$)|[^\t\r\n]*/y
  const filas = [[]]
  let i = 0
  while (i <= texto.length) {
    celda.lastIndex = i
    const [todo, conComillas] = celda.exec(texto)
    filas.at(-1).push(conComillas === undefined ? todo : conComillas.replaceAll('""', '"'))
    i += todo.length
    if (texto[i] === '\r') i++
    if (texto[i] === '\n') filas.push([])
    i++
  }
  return filas
}

// Un estado es un número entero. Al pegar llega como se ve en Excel, así que puede traer
// separador de miles. Devuelve null si está vacío y undefined si no es un entero.
function leerEstado(celda) {
  if (typeof celda === 'number') return Number.isInteger(celda) && celda >= 0 ? celda : undefined
  const texto = limpiar(celda)
  if (!texto) return null
  if (/^\d+$/.test(texto) || /^\d{1,3}([., ]\d{3})+$/.test(texto)) return Number(texto.replace(/\D/g, ''))
  return undefined
}

// Convierte las filas de la planilla en el padrón para la recorrida de `mes`. Busca los
// encabezados por nombre, así no importa el orden de las columnas ni si hay un título arriba.
export function interpretarPadron(filas, mes) {
  let columnas
  const inicio = filas.slice(0, 20).findIndex((fila) => {
    const textos = Array.from(fila, normalizar)
    columnas = Object.fromEntries(Object.entries(COLUMNAS).map(([campo, es]) => [campo, textos.findIndex(es)]))
    return columnas.lote >= 0 && columnas.titular >= 0
  })
  if (inicio < 0) throw new Error('No encontré los encabezados. Copiá la tabla incluyendo la fila de títulos, con las columnas "N° LOTE" y "TITULAR".')

  if (columnas.medidorCalle < 0) throw new Error('Falta la columna "Medidor a calle", que indica qué lotes entran en la recorrida.')

  const estados = new Map()
  Array.from(filas[inicio]).forEach((celda, i) => {
    const nombre = columnaDeEstado(celda)
    if (!nombre) return
    if (estados.has(nombre)) throw new Error(`Hay dos columnas "${nombre}". Copiá sólo la tabla de estados.`)
    estados.set(nombre, i)
  })
  const datos = filas.slice(inicio + 1)
  // Una columna toda en blanco o en 0 todavía no se cargó.
  const tieneDatos = (nombre) => estados.has(nombre) && datos.some((fila) => leerEstado(fila[estados.get(nombre)]) || leerEstado(fila[estados.get(nombre)]) === undefined)

  let previa = columnaDe(restarMeses(mes, 1))
  if (!estados.has(previa)) throw new Error(`Falta la columna "${previa}", de donde sale la lectura anterior.`)
  // Al empezar el año la planilla se vacía y el estado de diciembre queda en ANTES. ENE puede
  // estar ya cargada. Si hay datos en otros meses, es la planilla del año que termina: ahí
  // ANTES es el estado de un año atrás y lo que falta es completar DIC.
  if (previa === 'DIC' && !tieneDatos('DIC')) {
    if (MESES.slice(1).some(tieneDatos)) throw new Error('La columna "DIC" está vacía y hay otros meses con datos. Completá DIC, de donde sale la lectura anterior.')
    previa = 'ANTES'
    if (!estados.has(previa)) throw new Error('Falta la columna "ANTES": con DIC vacía, de ahí sale la lectura anterior.')
    if (!tieneDatos(previa)) throw new Error('Las columnas "DIC" y "ANTES" están vacías. Tiene que estar completa la que trae la lectura anterior.')
  }
  if (!tieneDatos(previa)) throw new Error(`La columna "${previa}" está vacía. Completala: de ahí sale la lectura anterior.`)

  const errores = []
  const vistos = new Set()
  const medidores = []
  let vacia = null
  datos.forEach((fila, i) => {
    const numero = inicio + i + 2
    const celda = (campo) => limpiar(columnas[campo] < 0 ? '' : fila[columnas[campo]])
    const lote = celda('lote').toUpperCase()
    if (!lote) {
      if (celda('titular')) errores.push(`Fila ${numero}: falta el lote.`)
      else vacia ??= numero
      return
    }
    // "Copiar lecturas" devuelve una celda por lote: con filas vacías en el medio, se correría.
    if (vacia) errores.push(`Fila ${vacia}: está vacía o sin lote en medio de la tabla.`)
    vacia = null
    if (vistos.has(lote)) errores.push(`Fila ${numero}: el lote ${lote} está repetido.`)
    vistos.add(lote)
    const anterior = leerEstado(fila[estados.get(previa)])
    if (anterior === undefined) errores.push(`Lote ${lote}: "${limpiar(fila[estados.get(previa)])}" en ${previa} no es un número entero.`)
    const medidorCalle = celda('medidorCalle')
    if (!/^[0-3]$/.test(medidorCalle)) errores.push(`Lote ${lote}: "Medidor a calle" ${medidorCalle ? `dice "${medidorCalle}"` : 'está vacío'}. Tiene que ser 1, 2, 3 o 0 si no tiene medidor.`)
    medidores.push({
      lote,
      hilera: celda('hilera'),
      frenteCalle: celda('frenteCalle'),
      medidorCalle,
      socio: celda('socio'),
      titular: celda('titular'),
      anterior: anterior ?? null,
      enRecorrida: medidorCalle !== '0',
    })
  })
  return { medidores, errores, previa }
}

// Qué cambia si se importa `nuevos` sobre el padrón que ya tiene la app.
export function compararPadron(nuevos, actuales, mes) {
  const antes = new Map(actuales.map((m) => [m.lote, m]))
  const ahora = new Set(nuevos.map((m) => m.lote))
  const mesPrevio = restarMeses(mes, 1)
  const cambios = { entran: [], salen: [], calles: [], altas: [], bajas: [], titulares: [], estados: [] }
  for (const m of nuevos) {
    const previo = antes.get(m.lote)
    if (m.enRecorrida && !previo?.enRecorrida) cambios.entran.push({ ...m, previo })
    else if (!m.enRecorrida && previo?.enRecorrida) cambios.salen.push({ ...m, previo })
    else if (m.enRecorrida && previo.calle !== m.medidorCalle) cambios.calles.push({ ...m, previo })
    else if (!previo) cambios.altas.push(m)
    if (!previo) continue
    if (previo.titular !== m.titular || previo.socio !== m.socio) cambios.titulares.push({ ...m, previo })
    // Sólo es una corrección si la app ya tenía el estado de ese mismo mes.
    if (m.anterior !== null && previo.anteriorMes === mesPrevio && previo.anterior !== m.anterior) cambios.estados.push({ ...m, previo })
  }
  for (const m of actuales) {
    if (!ahora.has(m.lote)) cambios[m.enRecorrida ? 'salen' : 'bajas'].push({ ...m, anterior: null, baja: true, previo: m })
  }
  return cambios
}
