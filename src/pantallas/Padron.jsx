import { useCallback, useEffect, useState } from 'react'
import ElegirCalle from '../components/ElegirCalle'
import { api, mensajeDe } from '../servicios/api'
import { nombreCalle } from '../servicios/calles'
import { conMiles } from '../servicios/valores'

const calleDe = (m) => (m.calle === '0' ? 'Sin medidor' : nombreCalle(m.calle))

// Quién está en la recorrida del período que se carga (o del que sigue). Se importa desde "Período".
export default function Padron({ mes }) {
  const [planilla, setPlanilla] = useState(null)
  const [error, setError] = useState('')
  const [agregar, setAgregar] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const buscado = busqueda.trim().toLowerCase()

  const cargar = useCallback(async () => {
    try {
      setPlanilla(await api.planilla(mes))
    } catch (err) {
      setError(mensajeDe(err))
    }
  }, [mes])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo cambia el estado cuando responde el servidor
    cargar()
  }, [cargar])

  const actual = planilla?.mes === mes ? planilla.medidores.filter((m) => m.enPadron) : null

  async function cambiarRecorrida(m, calle) {
    setAgregar(null)
    setError('')
    try {
      await api.patch(`/api/padron/${encodeURIComponent(m.lote)}`, { enRecorrida: !m.enRecorrida, calle })
      await cargar()
    } catch (err) {
      setError(mensajeDe(err))
    }
  }

  return (
    <>
      <h1>Padrón</h1>
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {agregar && <ElegirCalle medidor={agregar} onElegir={(calle) => cambiarRecorrida(agregar, calle)} onCancelar={() => setAgregar(null)} />}

      {actual?.length === 0 && <p className="centrado tenue">Todavía no hay un padrón. Importalo desde "Período".</p>}
      {actual?.length > 0 && (
        <>
          <p>{actual.filter((m) => m.enRecorrida).length} lotes en la recorrida y {actual.filter((m) => !m.enRecorrida).length} afuera. Si falta un lote, buscalo y marcá la tilde. Cada importación vuelve a tomar lo que diga la planilla.</p>
          <input type="search" placeholder="Buscar por lote o titular" aria-label="Buscar por lote o titular" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          <div className="tabla">
            <table className="fija t-padron">
              <thead><tr><th>Lote</th><th>Titular</th><th className="der">Anterior</th><th>Calle del medidor</th><th><span className="en-pc">En la recorrida</span><span className="en-celular">Recorrida</span></th></tr></thead>
              <tbody>
                {actual.filter((m) => !buscado || m.lote.toLowerCase().startsWith(buscado) || m.titular.toLowerCase().includes(buscado)).map((m) => (
                  <tr key={m.lote}>
                    <td>{m.lote}</td><td>{m.titular}<small className="en-celular">{calleDe(m)}</small></td><td className="der">{conMiles(m.anterior) ?? '—'}</td>
                    <td className={m.calle === '0' ? 'tenue' : undefined}>{calleDe(m)}</td>
                    <td><label className={`tilde ${m.recorridaManual ? 'manual' : ''}`}><input type="checkbox" aria-label={`Lote ${m.lote} en la recorrida`} checked={m.enRecorrida} onChange={() => (!m.enRecorrida && m.calle === '0' ? setAgregar(m) : cambiarRecorrida(m))} />{m.recorridaManual && <span className="tenue">{m.enRecorrida ? 'agregado' : 'quitado'}</span>}</label></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  )
}
