import { Lock } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import ElegirCalle from '../components/ElegirCalle'
import { api, mensajeDe } from '../servicios/api'
import { nombreCalle } from '../servicios/calles'
import { conMiles } from '../servicios/valores'

const calleDe = (m) => (m.calle === '0' ? 'Sin medidor' : nombreCalle(m.calle))

// Con lectura en el período no se puede quitar: seguiría en Recorrida igual.
const trabado = (m) => m.enRecorrida && Boolean(m.lectura)

// De cada grupo se elige uno o ninguno, y los dos grupos se combinan.
const conAnterior = (m) => m.anterior !== null && m.anterior !== undefined
const GRUPOS = [
  { id: 'anterior', rotulo: 'Anterior', opciones: [['Con', conAnterior], ['Sin', (m) => !conAnterior(m)]] },
  { id: 'recorrida', rotulo: 'Recorrida', opciones: [['Sí', (m) => m.enRecorrida], ['No', (m) => !m.enRecorrida]] },
]

// Quién está en la recorrida del período que se carga (o del que sigue). Se importa desde "Período".
export default function Padron({ mes }) {
  const [planilla, setPlanilla] = useState(null)
  const [error, setError] = useState('')
  const [agregar, setAgregar] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState({}) // por grupo, la posición de la opción elegida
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

  const cumple = (m, grupos) => grupos.every(({ id, opciones }) => filtros[id] === undefined || opciones[filtros[id]][1](m))
  const visibles = actual?.filter((m) => cumple(m, GRUPOS)
    && (!buscado || m.lote.toLowerCase().startsWith(buscado) || m.titular.toLowerCase().includes(buscado)))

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
          <p>{actual.filter((m) => m.enRecorrida).length} lotes en la recorrida y {actual.filter((m) => !m.enRecorrida).length} afuera. Si falta un lote, buscalo y marcá la tilde. Cada importación vuelve a tomar lo que diga la planilla.{actual.some(trabado) && <> Los que tienen candado <Lock size={14} className="candado" /> ya tienen lectura y no se pueden quitar.</>}</p>
          <div className="filtros-padron">
            <label className="rotulo"><span>Buscar:</span><input type="search" placeholder="Lote o titular" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} /></label>
            {GRUPOS.map(({ id, rotulo, opciones }) => {
              const resto = actual.filter((m) => cumple(m, GRUPOS.filter((g) => g.id !== id)))
              return (
                <div key={id} className="filtros" role="group" aria-label={rotulo}>
                  <span>{rotulo}:</span>
                  {opciones.map(([nombre, prueba], i) => (
                    <button key={nombre} aria-pressed={filtros[id] === i} onClick={() => setFiltros({ ...filtros, [id]: filtros[id] === i ? undefined : i })}>{nombre} <span className="en-pc">({resto.filter(prueba).length})</span></button>
                  ))}
                </div>
              )
            })}
          </div>
          <div className="tabla">
            <table className="fija t-padron">
              <thead><tr><th>Lote</th><th>Titular</th><th className="der">Anterior</th><th>Calle del medidor</th><th><span className="en-pc">En la recorrida</span><span className="en-celular">Recorrida</span></th></tr></thead>
              <tbody>
                {visibles.map((m) => (
                  <tr key={m.lote} className={m.enRecorrida ? undefined : 'afuera'}>
                    <td>{m.lote}</td><td><span className="nombre-padron">{m.titular}</span><small className="en-celular">{calleDe(m)}</small></td><td className="der">{conMiles(m.anterior) ?? '—'}</td>
                    <td className={m.calle === '0' ? 'tenue' : undefined}>{calleDe(m)}</td>
                    <td><label className={`tilde ${m.recorridaManual ? 'manual' : ''}`}><input type="checkbox" aria-label={`Lote ${m.lote} en la recorrida`} checked={m.enRecorrida} disabled={trabado(m)} onChange={() => (!m.enRecorrida && m.calle === '0' ? setAgregar(m) : cambiarRecorrida(m))} />{trabado(m) && <Lock size={14} className="candado" aria-label="Ya tiene lectura" />}{m.recorridaManual && <span className="tenue">{m.enRecorrida ? 'agregado' : 'quitado'}</span>}</label></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visibles.length && <p className="centrado tenue">No hay lotes con ese filtro.</p>}
        </>
      )}
    </>
  )
}
