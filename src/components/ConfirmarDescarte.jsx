import { useEffect, useRef } from 'react'
import { nombreMes } from '../servicios/fechas'
import { conMiles } from '../servicios/valores'

// Lecturas que quedaron en el celular porque el período se cerró antes de enviarlas.
export default function ConfirmarDescarte({ lecturas, onDescartar, onCancelar }) {
  const dialogo = useRef(null)
  useEffect(() => { dialogo.current.showModal() }, [])

  return (
    <dialog ref={dialogo} aria-labelledby="titulo-descarte" onClose={onCancelar}>
      <div className="previa">
        <h2 id="titulo-descarte">{lecturas.length === 1 ? '¿Descartar 1 lectura?' : `¿Descartar ${lecturas.length} lecturas?`}</h2>
        <ul className="descarte">
          {lecturas.map((i) => (
            <li key={i.clave}><span><strong>Lote {i.lote}</strong> · {nombreMes(i.mes)}</span><strong>{i.borrar ? 'borrada' : conMiles(i.valor)}</strong></li>
          ))}
        </ul>
        <p>Se borran de este celular y no se pueden recuperar.</p>
        <button className="peligro" onClick={onDescartar}>Descartar</button>
        <button className="enlace" onClick={onCancelar}>Cancelar</button>
      </div>
    </dialog>
  )
}
