import { Lock } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import CuentaPadron from '../components/CuentaPadron'
import ElegirCalle from '../components/ElegirCalle'
import { api, mensajeDe } from '../servicios/api'
import { CALLES, nombreCalle } from '../servicios/calles'
import { cambiosDelPadron, lotesDeCalle } from '../servicios/cambios'
import { conMiles } from '../servicios/valores'

const calleDe = (m) => (m.calle === '0' ? 'Sin medidor' : nombreCalle(m.calle))

// Con lectura en el período no se puede quitar: seguiría en Recorrida igual.
const trabado = (m) => m.enRecorrida && Boolean(m.lectura)

// El texto sale al pasar el mouse o, en el celular, al tocarlo.
const Candado = () => (
  <button type="button" className="candado" aria-label="Ya tiene lectura: no se puede quitar"><Lock size={14} /><span className="globo" aria-hidden="true">Ya tiene lectura: no se puede quitar</span></button>
)

// De cada grupo se elige uno o ninguno, y los dos grupos se combinan.
const conAnterior = (m) => m.anterior !== null && m.anterior !== undefined
// En el celular no entra "lectura".
const CON_LECTURA = <>Con<span className="en-pc"> lectura</span></>
const SIN_LECTURA = <>Sin<span className="en-pc"> lectura</span></>
const GRUPOS = [
  { id: 'anterior', rotulo: 'Anterior', opciones: [[CON_LECTURA, conAnterior], [SIN_LECTURA, (m) => !conAnterior(m)]] },
  { id: 'recorrida', rotulo: 'Recorrida', opciones: [['Sí', (m) => m.enRecorrida], ['No', (m) => !m.enRecorrida]] },
]

// Quién está en la recorrida del período que se carga (o del que sigue). Se importa desde "Período".
export default function Padron({ mes }) {
  const [planilla, setPlanilla] = useState(null)
  const [comparar, setComparar] = useState(null) // { previo, importado }
  const [tocado, setTocado] = useState(null) // recuadro tocado: 'lotes', 'recorrida', 'titulares', el número de una calle o null
  const [error, setError] = useState('')
  const [agregar, setAgregar] = useState(null)
  const [busqueda, setBusqueda] = useState('')
  const [filtros, setFiltros] = useState({}) // por grupo, la posición de la opción elegida
  const buscado = busqueda.trim().toLowerCase()

  const cargar = useCallback(async () => {
    try {
      const [nueva, anterior] = await Promise.all([api.planilla(mes), api.get(`/api/padron/${mes}/anterior`)])
      setPlanilla(nueva)
      setComparar(anterior)
    } catch (err) {
      setError(mensajeDe(err))
    }
  }, [mes])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo cambia el estado cuando responde el servidor
    cargar()
  }, [cargar])

  const actual = planilla?.mes === mes ? planilla.medidores.filter((m) => m.enPadron) : null

  const cambios = actual && comparar?.previo?.lotes ? cambiosDelPadron(actual, comparar.previo.lotes) : null
  // Con un recuadro tocado se listan sólo los que cambiaron, con la nota de qué cambió. Con una
  // calle, los que están en la recorrida en esa calle, primero los que cambiaron.
  const deCalle = CALLES.some(([numero]) => numero === tocado)
  const elegido = deCalle || cambios?.[tocado]?.length ? tocado : null
  const notas = elegido ? new Map(deCalle ? lotesDeCalle(actual ?? [], comparar?.previo?.lotes ?? null, elegido) : cambios[elegido]) : null
  const lista = notas ? [...notas.keys()] : actual

  function elegir(cual) {
    setTocado(cual)
    setFiltros({})
    setBusqueda('')
  }

  const cumple = (m, grupos) => grupos.every(({ id, opciones }) => filtros[id] === undefined || opciones[filtros[id]][1](m))
  const visibles = lista?.filter((m) => cumple(m, GRUPOS)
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
          <div className="tablero">
          <CuentaPadron mes={mes} actual={actual} comparar={comparar} cambios={cambios} elegido={elegido} onElegir={elegir} />
          <div className="filtros-padron">
            <label className="rotulo"><span>Buscar:</span><input type="search" placeholder="Lote o titular" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} /></label>
            <div className="grupos-padron">
            {GRUPOS.map(({ id, rotulo, opciones }) => {
              const resto = lista.filter((m) => cumple(m, GRUPOS.filter((g) => g.id !== id)))
              return (
                <div key={id} className="filtros" role="group" aria-label={rotulo}>
                  <span>{rotulo}:</span>
                  {opciones.map(([nombre, prueba], i) => (
                    <button key={i} aria-pressed={filtros[id] === i} onClick={() => setFiltros({ ...filtros, [id]: filtros[id] === i ? undefined : i })}>{nombre} <span className="en-pc">({resto.filter(prueba).length})</span></button>
                  ))}
                </div>
              )
            })}
            </div>
          </div>
          </div>
          <div className="tabla">
            <table className="fija t-padron">
              <thead><tr><th>Lote</th><th>Titular</th><th className="der">Lectura anterior</th><th>Calle del medidor</th><th><span className="en-pc">En la recorrida</span><span className="en-celular">Recorrida</span></th></tr></thead>
              <tbody>
                {visibles.map((m) => (
                  <tr key={m.lote} className={m.enRecorrida && (!deCalle || m.calle === elegido) ? undefined : 'afuera'}>
                    <td>{m.lote}</td><td><span className="nombre-padron">{m.titular}</span>{notas?.get(m) && <small className="nota">{notas.get(m)}</small>}<small className="en-celular">{calleDe(m)}</small></td><td className="der">{conMiles(m.anterior) ?? '—'}</td>
                    <td className={m.calle === '0' ? 'tenue' : undefined}>{calleDe(m)}</td>
                    <td>{m.enPadron && <label className={`tilde ${m.recorridaManual ? 'manual' : ''}`}><input type="checkbox" aria-label={`Lote ${m.lote} en la recorrida`} checked={m.enRecorrida} disabled={trabado(m)} onChange={() => (!m.enRecorrida && m.calle === '0' ? setAgregar(m) : cambiarRecorrida(m))} />{trabado(m) && <Candado />}{m.recorridaManual && <span className="tenue">{m.enRecorrida ? 'agregado' : 'quitado'}</span>}</label>}</td>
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
