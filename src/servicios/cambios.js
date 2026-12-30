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
