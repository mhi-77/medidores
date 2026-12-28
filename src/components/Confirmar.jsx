import { useEffect, useRef } from 'react'

// Ventana de la app para confirmar algo. Con `peligro` va en rojo: se pierde o se bloquea algo.
// Sin `onAceptar` es sólo un aviso, con "Entendido".
export default function Confirmar({ titulo, aceptar, peligro = false, onAceptar, onCancelar, children }) {
  const dialogo = useRef(null)
  useEffect(() => { dialogo.current.showModal() }, [])

  return (
    <dialog ref={dialogo} className={peligro ? '' : 'tranquilo'} aria-labelledby="titulo-confirmar" onClose={onCancelar}>
      <div className="previa">
        <h2 id="titulo-confirmar">{titulo}</h2>
        {children}
        <div className="fila">
          {onAceptar && <button type="button" onClick={onCancelar}>Cancelar</button>}
          <button type="button" className={peligro ? 'peligro' : 'principal'} onClick={onAceptar ?? onCancelar}>{onAceptar ? aceptar : 'Entendido'}</button>
        </div>
      </div>
    </dialog>
  )
}
