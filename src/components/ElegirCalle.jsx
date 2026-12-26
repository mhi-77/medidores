import { useEffect, useRef } from 'react'
import { CALLES, nombreCalle } from '../servicios/calles'

// La planilla dice que el lote no tiene medidor: para agregarlo hace falta saber en qué calle está.
export default function ElegirCalle({ medidor, onElegir, onCancelar }) {
  const dialogo = useRef(null)
  useEffect(() => { dialogo.current.showModal() }, [])

  return (
    <dialog ref={dialogo} className="tranquilo" aria-labelledby="titulo-calle" onClose={onCancelar}>
      <div className="previa">
        <h2 id="titulo-calle">Agregar el lote {medidor.lote} a la recorrida</h2>
        <p>{medidor.titular}</p>
        <p>¿En qué calle está el medidor?</p>
        {CALLES.map(([numero]) => <button key={numero} onClick={() => onElegir(numero)}>{nombreCalle(numero)}</button>)}
        <button className="enlace" onClick={onCancelar}>Cancelar</button>
      </div>
    </dialog>
  )
}
