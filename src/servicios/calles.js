// Calle donde está el medidor, según la columna "Medidor a calle" del padrón. '0': no tiene medidor.
export const CALLES = [['1', 'norte'], ['2', 'centro'], ['3', 'sur']]

export function nombreCalle(calle) {
  const nombre = CALLES.find(([numero]) => numero === calle)?.[1]
  return nombre ? `Calle ${calle} (${nombre})` : 'Sin calle'
}
