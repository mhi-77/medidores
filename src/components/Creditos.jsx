import { X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { version } from '../../package.json'
import { nombreMes } from '../servicios/fechas'

// Cada rodillo pasa por estos números antes de llegar a su letra: el último gira más.
const RODILLOS = [['M', '294850716382'], ['H', '835071629483507162'], ['I', '417294850617294850617283']]

export default function Creditos({ onCerrar }) {
  const dialogo = useRef(null)
  useEffect(() => { dialogo.current.showModal() }, [])

  return (
    <dialog ref={dialogo} className="tranquilo creditos" aria-labelledby="titulo-creditos" onClose={onCerrar} onClick={(e) => { if (e.target === dialogo.current) onCerrar() }}>
      <div className="contenido">
        <button type="button" className="cerrar" aria-label="Cerrar" onClick={onCerrar}><X size={22} aria-hidden /></button>
        <div className="app">
          <img src="/favicon.svg" alt="" />
          <div>
            <h2 id="titulo-creditos">Medidores</h2>
            <p className="tenue">Versión {version.split('.').slice(0, 2).join('.')}</p>
          </div>
        </div>
        <div className="autor">
          <p>Desarrollado por</p>
          <div className="rodillos" role="img" aria-label="MHI">
            {RODILLOS.map(([letra, numeros]) => (
              <span key={letra}><span>{[...numeros, letra].map((c, i) => <b key={i}>{c}</b>)}</span></span>
            ))}
          </div>
          <a href="https://www.mhi.com.ar" target="_blank" rel="noreferrer">www.mhi.com.ar</a>
          <a href="mailto:medidores@mhi.com.ar">medidores@mhi.com.ar</a>
        </div>
        <p>Gestor de toma, revisión y control de estados en medidores eléctricos.</p>
        <p>Villa Las Encadenadas<br />Club de Pesca Tornquist</p>
        <p className="tenue">Última actualización: {nombreMes(import.meta.env.VITE_ACTUALIZADA)}</p>
      </div>
    </dialog>
  )
}
