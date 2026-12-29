import { useCallback, useEffect, useRef, useState } from 'react'
import { claveDe, descartar } from '../servicios/almacen'
import { api, mensajeDe } from '../servicios/api'
import { columnaParaPegar, exportarLecturas } from '../servicios/excel'
import { diaMesCompleto, fechaHora, nombreMes, proximoPeriodo } from '../servicios/fechas'
import { columnaDe } from '../servicios/padron'
import { ordenar, siguienteOrden } from '../servicios/orden'
import { Camera, ChevronDown, ChevronsUpDown, ChevronUp, Copy, FileSpreadsheet, Pencil, Plus, RefreshCw } from 'lucide-react'
import { claseConsumo, conMiles, conSigno, consumoDe, estaRevisada, paraRevisar, valorFinal } from '../servicios/valores'
import Confirmar from '../components/Confirmar'
import Valor from '../components/Valor'
import Lectura from './Lectura'

// Ventana aparte, contra el borde derecho para que se siga viendo la columna Lectura.
// Todas las fotos usan la misma: al tocar otra, cambia la imagen.
function abrirFoto(evento) {
  const { availWidth, availHeight, availLeft = 0, availTop = 0 } = window.screen
  const alto = Math.min(760, availHeight - 100)
  const ancho = Math.round(alto * 0.64) // la proporción de una foto vertical del celular (1024 × 1600)
  const ventana = window.open(evento.currentTarget.href, 'foto-medidor',
    `popup,width=${ancho},height=${alto},left=${availLeft + availWidth - ancho - 20},top=${availTop + 40}`)
  if (!ventana) return // el navegador la bloqueó: sigue el enlace común
  evento.preventDefault()
  ventana.focus()
}

const FILTROS = {
  revisar: ['Para revisar', paraRevisar],
  faltan: ['Sin lectura', (m) => !m.lectura],
  sinFoto: ['Sin foto', (m) => m.lectura?.sinFoto],
  observacion: ['Con observación', (m) => m.lectura?.observacion],
}

const COLUMNAS = [['lote', 'Lote'], ['titular', 'Titular'], ['anterior', 'Anterior', 'der'], ['lectura', 'Lectura', 'der'], ['consumo', 'Consumo', 'der'], ['tomada', 'Tomada'], ['foto', 'Foto'], ['observacion', 'Observación']]

function Titulo({ columna, clase, orden, onOrden, children }) {
  const elegida = orden?.columna === columna
  const Flecha = !elegida ? ChevronsUpDown : orden.alReves ? ChevronDown : ChevronUp
  return (
    <th className={clase} aria-sort={!elegida ? undefined : orden.alReves ? 'descending' : 'ascending'}>
      <button className={`ordenar ${elegida ? 'elegida' : ''}`} title={`Ordenar por ${children.toLowerCase()}`} onClick={() => onOrden(siguienteOrden(orden, columna))}>{children}<Flecha size={13} /></button>
    </th>
  )
}

export default function Revision({ usuario, periodos, onPeriodos }) {
  const { habilitado, cerrados } = periodos
  const [elegidoParaVer, setElegidoParaVer] = useState(null)
  const mes = elegidoParaVer ?? habilitado ?? cerrados[0]
  const cerrado = mes !== habilitado
  const [planilla, setPlanilla] = useState(null)
  const [filtro, setFiltro] = useState(null) // uno de FILTROS o null: todos
  const [busqueda, setBusqueda] = useState('')
  const [orden, setOrden] = useState(null) // { columna, alReves } o null: como la planilla
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState('')
  const [abierto, setAbierto] = useState(null)
  const [desmarcar, setDesmarcar] = useState(null)

  // Si se cambia rápido de período, la respuesta de un pedido viejo puede llegar última: se ignora.
  const ultimoPedido = useRef(0)

  const cargar = useCallback(async () => {
    const pedido = ++ultimoPedido.current
    try {
      setCopiado('')
      const nueva = await api.planilla(mes)
      if (pedido !== ultimoPedido.current) return
      setPlanilla(nueva)
      onPeriodos(nueva.periodos)
      setError('')
    } catch (err) {
      setError(mensajeDe(err))
    }
  }, [mes, onPeriodos])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo cambia el estado cuando responde el servidor
    cargar()
  }, [cargar])

  async function hacer(accion) {
    setOcupado(true)
    setError('')
    try {
      await accion()
      await cargar()
    } catch (err) {
      setError(mensajeDe(err))
    }
    setOcupado(false)
  }

  async function exportar() {
    setError('')
    try {
      await exportarLecturas(mes, planilla.medidores)
    } catch (err) {
      console.error(err)
      setError('No se pudo generar el Excel. Recargá la página y probá de nuevo.')
    }
  }

  const lista = planilla?.mes === mes ? planilla.medidores.filter((m) => m.enRecorrida || m.lectura) : null
  const buscado = busqueda.trim().toLowerCase()
  const visibles = lista?.filter((m) => (!filtro || FILTROS[filtro][1](m))
    && (!buscado || m.lote.toLowerCase().startsWith(buscado) || m.titular.toLowerCase().includes(buscado)))
  const revisar = lista?.filter(paraRevisar).length
  const faltan = lista?.filter(FILTROS.faltan[1]).length

  // Acá se corrige directo en el servidor, sin pasar por la cola de la recorrida. Si había
  // un cambio propio de este lote esperando señal, se saca para que no pise la corrección.
  async function corregir(cambio) {
    await cambio()
    await descartar(claveDe(usuario.id, mes, abierto))
    setAbierto(null)
    await cargar()
  }

  const guardar = ({ foto, ...datos }) => corregir(async () => {
    if (foto) await api.subirFoto(mes, abierto, foto.id, foto)
    await api.guardarLectura(mes, abierto, { ...datos, fotoId: foto?.id, tomadaEn: Date.now() })
  })

  const borrar = () => corregir(() => api.borrarLectura(mes, abierto, Date.now()))

  async function copiar() {
    setError('')
    const delPadron = planilla.medidores.filter((m) => m.enPadron)
    try {
      await navigator.clipboard.writeText(columnaParaPegar(delPadron))
      setCopiado(`Copié ${delPadron.length} celdas, una por lote (${delPadron.filter((m) => valorFinal(m) !== null).length} con valor). En el Excel de cobros, sin filtros ni filas ocultas, parate en la columna ${columnaDe(mes)} del lote ${delPadron[0].lote} y pegá.`)
    } catch {
      setError('El navegador no dejó copiar. Probá de nuevo o usá "Exportar a Excel".')
    }
  }

  const elegido = abierto && lista?.find((m) => m.lote === abierto)
  if (elegido) {
    return <Lectura key={`${mes} ${abierto}`} mes={mes} medidor={elegido} onGuardar={guardar} onBorrar={borrar} onVolver={() => setAbierto(null)} />
  }

  return (
    <>
      <div className="cabeza-revision">
        <label className="rotulo"><span>Período:</span><select value={mes} onChange={(e) => setElegidoParaVer(e.target.value)}>
          {[habilitado, ...cerrados].filter(Boolean).map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
        </select></label>
        {lista && <strong className="progreso">{lista.length - faltan} de {lista.length}</strong>}
        <button className="actualizar" onClick={cargar} title="Actualizar" aria-label="Actualizar"><RefreshCw size={18} /></button>
        <div className="exportar">
          <button className="principal" onClick={copiar} disabled={!lista?.length}><Copy size={18} /> Copiar lecturas</button>
          <button onClick={exportar} disabled={!lista?.length}><FileSpreadsheet size={18} /> Exportar a Excel</button>
        </div>
        <label className="rotulo buscar"><span>Buscar:</span><input type="search" placeholder="Lote o titular" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} /></label>
        <div className="filtros" role="group" aria-label="Mostrar">
          {Object.entries(FILTROS).map(([id, [nombre, cumple]]) => (
            <button key={id} aria-pressed={filtro === id} onClick={() => setFiltro(filtro === id ? null : id)}>{nombre} ({lista?.filter(cumple).length ?? 0})</button>
          ))}
        </div>
      </div>
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {!lista && !error && <p className="centrado tenue">Cargando…</p>}
      {lista && (
        <>
          {cerrado && <p>{`Período cerrado: no se puede corregir${mes === cerrados[0] ? ' salvo que lo reabras desde "Período"' : ''}. ${habilitado ? `Ahora se carga ${nombreMes(habilitado)}.` : `Para habilitar ${nombreMes(proximoPeriodo(periodos))}, importá el padrón en "Período".`}`}</p>}
          {lista.some((m) => m.lectura?.fotoEliminada) && <p className="tenue">Las fotos de este período se eliminaron: sólo se conservan las del período habilitado y las del anterior.</p>}
          {copiado && (
            <div className="aviso bueno" role="status">
              <p>{copiado}</p>
              {(faltan > 0 || revisar > 0) && <p>Ojo: {[faltan > 0 && `faltan ${faltan} lecturas`, revisar > 0 && `hay ${revisar} para revisar`].filter(Boolean).join(' y ')}.</p>}
            </div>
          )}
          <div className="tabla">
            <table className="fija t-revision">
              <thead><tr>{COLUMNAS.map(([id, nombre, clase]) => <Titulo key={id} columna={id} clase={clase} orden={orden} onOrden={setOrden}>{nombre}</Titulo>)}<th /></tr></thead>
              <tbody>
                {ordenar(visibles, orden).map((m) => (
                  <tr key={m.lote} className={paraRevisar(m) ? 'revisar' : ''}>
                    <td>{m.lote}</td>
                    <td>{m.titular}{!m.enPadron && <small className="ya-no-esta">Ya no está en el padrón</small>}</td>
                    <td className="der">{conMiles(m.anterior) ?? '—'}</td>
                    <td className="der"><strong><Valor medidor={m} /></strong></td>
                    <td className={`der consumo ${claseConsumo(consumoDe(m))}`}>{consumoDe(m) === null ? '—' : conSigno(consumoDe(m))}</td>
                    <td>{m.lectura && <>{fechaHora(m.lectura.tomadaEn)}<small>{m.lectura.por}</small></>}</td>
                    <td>{m.lectura?.foto ? <a href={m.lectura.foto} target="_blank" rel="noreferrer" className="verfoto" onClick={abrirFoto}><Camera size={18} /> Ver</a> : m.lectura?.fotoEliminada ? <span className="tenue">Eliminada</span> : m.lectura?.sinFoto}</td>
                    <td>{m.lectura?.observacion}</td>
                    <td className="acciones">
                      {!cerrado && paraRevisar(m) && <button disabled={ocupado} onClick={() => hacer(() => api.marcarRevisada(mes, m.lote))}>Está bien</button>}
                      {estaRevisada(m) && (
                        <button className="revisada" title={m.lectura.revisadaEn ? `Revisada por ${m.lectura.revisadaPor} el ${fechaHora(m.lectura.revisadaEn)}` : undefined} disabled={cerrado || ocupado} onClick={() => setDesmarcar(m)}>
                          Revisada{m.lectura.revisadaEn && <> <span className="tenue">{diaMesCompleto(m.lectura.revisadaEn)}</span><small>{m.lectura.revisadaPor}</small></>}
                        </button>
                      )}
                      {!cerrado && <button aria-label={`${m.lectura ? 'Corregir' : 'Cargar'} lote ${m.lote}`} className="icono" title={m.lectura ? 'Corregir' : 'Cargar'} onClick={() => setAbierto(m.lote)}>{m.lectura ? <Pencil size={18} /> : <Plus size={18} />}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!visibles.length && <p className="centrado tenue">No hay lotes con ese filtro.</p>}
        </>
      )}
      {desmarcar && (
        <Confirmar
          titulo={`¿Volver el lote ${desmarcar.lote} a "Para revisar"?`}
          aceptar="Volver a revisar"
          onCancelar={() => setDesmarcar(null)}
          onAceptar={() => { setDesmarcar(null); hacer(() => api.desmarcarRevisada(mes, desmarcar.lote)) }}
        >
          <p>Se quita la marca "Revisada". La lectura no cambia.</p>
        </Confirmar>
      )}
    </>
  )
}
