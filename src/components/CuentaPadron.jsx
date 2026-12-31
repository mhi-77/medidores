import { CALLES } from '../servicios/calles'
import { diaMes, nombreMes } from '../servicios/fechas'

// `antes` es null si no se sabe: no hay un período cerrado o es de cuando no se guardaba.
function Diferencia({ ahora, antes }) {
  if (antes === null) return null
  if (ahora === antes) return <span className="tenue">=</span>
  return <span className="cambio">{ahora > antes ? '+' : '−'}{Math.abs(ahora - antes)}</span>
}

// Se toca sólo si hay cambios para ver.
function Recuadro({ titulo, elegido, onTocar, children }) {
  const contenido = <><span>{titulo}</span>{children}{onTocar && <small className="ver">{elegido ? 'Ver todos' : 'Ver cuáles'}</small>}</>
  return onTocar
    ? <button className="ficha" aria-pressed={elegido} onClick={onTocar}>{contenido}</button>
    : <div className="ficha">{contenido}</div>
}

// Cuántos lotes hay en el padrón y qué cambió respecto del período anterior.
export default function CuentaPadron({ mes, actual, comparar, cambios, elegido, onElegir }) {
  if (!comparar) return null
  const { previo, importado } = comparar
  const mesPrevio = previo && nombreMes(previo.mes).split(' ')[0]
  const enRecorrida = actual.filter((m) => m.enRecorrida)
  const previos = previo?.lotes?.filter((m) => m.enRecorrida)
  const deCalle = (lista, numero) => lista?.filter((m) => m.calle === numero).length ?? null
  const tocar = (cual) => (cambios?.[cual].length ? () => onElegir(elegido === cual ? null : cual) : undefined)

  const cuenta = (cual, titulo, ahora, antes) => (
    <Recuadro titulo={titulo} elegido={elegido === cual} onTocar={tocar(cual)}>
      <p><strong>{ahora}</strong> <Diferencia ahora={ahora} antes={antes} /></p>
      {previo && <small>{mesPrevio}: {antes ?? '—'}</small>}
    </Recuadro>
  )

  return (
    <div className="cuenta-padron">
      <div className="de-periodo">
        <span className="periodo"><span>Período:</span> <strong>{nombreMes(mes)}</strong></span>
        <small className="tenue">{importado ? `Importado el ${diaMes(importado.en)} por ${importado.por}` : 'Sin importación registrada'}</small>
      </div>
      <div className="fichas">
        {cuenta('lotes', 'Lotes', actual.length, previo?.lotes?.length ?? null)}
        {cuenta('recorrida', 'En la recorrida', enRecorrida.length, previos?.length ?? previo?.total ?? null)}
        <div className="calles" role="group" aria-label="Calle">
          {CALLES.map(([numero, nombre]) => {
            const ahora = deCalle(enRecorrida, numero)
            return (
              <button key={numero} className="ficha" aria-pressed={elegido === numero} disabled={!ahora} onClick={() => onElegir(elegido === numero ? null : numero)}>
                <span>{nombre[0].toUpperCase() + nombre.slice(1)}</span>
                <p><strong>{ahora}</strong> <Diferencia ahora={ahora} antes={deCalle(previos, numero)} /></p>
                {previos && <span className="globo">{mesPrevio}: {deCalle(previos, numero)}</span>}
              </button>
            )
          })}
        </div>
        <Recuadro titulo="Nuevo titular" elegido={elegido === 'titulares'} onTocar={tocar('titulares')}>
          <p><strong>{cambios?.titulares.length ?? '—'}</strong></p>
          {previo && <small>desde {mesPrevio.toLowerCase()}</small>}
        </Recuadro>
      </div>
    </div>
  )
}
