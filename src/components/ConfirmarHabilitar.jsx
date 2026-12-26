import { useEffect, useRef } from 'react'
import { nombreMes } from '../servicios/fechas'
import DescargarFotos from './DescargarFotos'

const lista = new Intl.ListFormat('es')

// `seElimina` lo calcula el servidor: { fotos: [{ mes, cantidad }], periodos: ['AAAA-MM'] }
export default function ConfirmarHabilitar({ mes, seElimina, ocupado, onAceptar, onCancelar, children }) {
  const dialogo = useRef(null)
  useEffect(() => { dialogo.current.showModal() }, [])
  const { fotos, periodos } = seElimina
  const algo = fotos.length > 0 || periodos.length > 0

  return (
    <dialog ref={dialogo} className={algo ? '' : 'tranquilo'} aria-labelledby="titulo-habilitar" onCancel={(e) => { e.preventDefault(); if (!ocupado) onCancelar() }}>
      <div className="previa">
        <h2 id="titulo-habilitar">Habilitar {nombreMes(mes)}</h2>
        {children}
        {fotos.map((f) => (
          <div key={f.mes} className="previa">
            <p><strong>Se eliminan las fotos de {nombreMes(f.mes)}</strong> ({f.cantidad}). Quedan las del período anterior y las que se carguen en {nombreMes(mes)}.</p>
            <DescargarFotos mes={f.mes} cantidad={f.cantidad} />
          </div>
        ))}
        {periodos.length > 0 && <p><strong>Se elimina todo lo de {lista.format(periodos.map(nombreMes))}</strong>, porque se conservan 13 períodos.</p>}
        {algo ? <p>Lo eliminado no se puede recuperar.</p> : <p>No se elimina nada.</p>}
        <button type="button" onClick={onCancelar} disabled={ocupado}>Cancelar</button>
        <button type="button" className={algo ? 'peligro' : 'principal'} onClick={onAceptar} disabled={ocupado}>{ocupado ? 'Habilitando…' : algo ? 'Habilitar y eliminar' : 'Habilitar'}</button>
      </div>
    </dialog>
  )
}
