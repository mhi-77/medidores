import { nombreCalle } from './calles.js'

// Qué cambió en el padrón respecto del período anterior. `previo` son los lotes que había al
// cerrarlo: [{ lote, titular, calle, enRecorrida }]. Cada cambio es [medidor, nota].
export function cambiosDelPadron(actuales, previo) {
  const antes = new Map(previo.map((m) => [m.lote, m]))
  const ahora = new Set(actuales.map((m) => m.lote))
  const cambios = { lotes: [], recorrida: [], titulares: [] }
  for (const m of actuales) {
    const p = antes.get(m.lote)
    if (!p) cambios.lotes.push([m, 'lote nuevo'])
    if (m.enRecorrida !== Boolean(p?.enRecorrida)) cambios.recorrida.push([m, m.enRecorrida ? 'entró' : 'salió'])
    if (p && p.titular !== m.titular) cambios.titulares.push([m, `antes: ${p.titular || 'sin titular'}`])
  }
  for (const p of previo) {
    if (ahora.has(p.lote)) continue
    const m = { ...p, enPadron: false, enRecorrida: false, anterior: null }
    cambios.lotes.push([m, 'ya no está'])
    if (p.enRecorrida) cambios.recorrida.push([m, 'salió: ya no está'])
  }
  return cambios
}

// Los medidores de la recorrida en una calle: [medidor, nota]. Primero los que explican la
// diferencia con el período anterior, incluidos los que ya no están en esa calle; después, sin
// nota, los que siguen. `previo` es null si no se guardó el padrón anterior.
export function lotesDeCalle(actuales, previo, calle) {
  const esta = (m) => Boolean(m?.enRecorrida) && m.calle === calle
  const antes = new Map(previo?.map((m) => [m.lote, m]))
  const cambiaron = []
  const siguen = []
  for (const m of actuales) {
    const p = antes.get(m.lote)
    if (!previo || esta(m) === esta(p)) {
      if (esta(m)) siguen.push([m, null])
    } else if (esta(m)) cambiaron.push([m, p?.enRecorrida ? `antes en ${nombreCalle(p.calle)}` : 'entró'])
    else cambiaron.push([m, m.enRecorrida ? `pasó a ${nombreCalle(m.calle)}` : 'salió'])
  }
  const ahora = new Set(actuales.map((m) => m.lote))
  for (const p of previo ?? []) {
    if (esta(p) && !ahora.has(p.lote)) cambiaron.push([{ ...p, enPadron: false, enRecorrida: false, anterior: null }, 'salió: ya no está'])
  }
  return [...cambiaron, ...siguen]
}
