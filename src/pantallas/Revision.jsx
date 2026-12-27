import { useCallback, useEffect, useRef, useState } from 'react'
import { claveDe, descartar } from '../servicios/almacen'
import { api, mensajeDe } from '../servicios/api'
import { columnaParaPegar, exportarLecturas } from '../servicios/excel'
import { fechaHora, nombreMes, proximoPeriodo } from '../servicios/fechas'
import { columnaDe } from '../servicios/padron'
import { Camera, Copy, FileSpreadsheet, Lock, LockOpen, Pencil, Plus, RefreshCw } from 'lucide-react'
import { conMiles, esMenor, fotoDe, valorFinal } from '../servicios/valores'
import Confirmar from '../components/Confirmar'
import DescargarFotos from '../components/DescargarFotos'
import Valor from '../components/Valor'
import ElegirPeriodo from './ElegirPeriodo'
import Lectura from './Lectura'

const paraRevisar = (m) => esMenor(m) && !m.lectura.revisada

const FILTROS = {
  todas: ['Todos', () => true],
  revisar: ['Para revisar', paraRevisar],
  faltan: ['Sin lectura', (m) => !m.lectura],
  sinFoto: ['Sin foto', (m) => m.lectura?.sinFoto],
}

export default function Revision({ usuario, periodos, onPeriodos }) {
  const { habilitado, cerrados } = periodos
  const [elegidoParaVer, setElegidoParaVer] = useState(null)
  const mes = elegidoParaVer ?? habilitado ?? cerrados[0]
  const cerrado = mes !== habilitado
  const [cambiandoPeriodo, setCambiandoPeriodo] = useState(false)
  const [planilla, setPlanilla] = useState(null)
  const [filtro, setFiltro] = useState('todas')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState('')
  const [abierto, setAbierto] = useState(null)
  const [confirmar, setConfirmar] = useState(null) // 'cerrar', 'reabrir' o null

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
  const conFoto = lista?.filter(fotoDe).length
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

  function cerrar() {
    setConfirmar(null)
    hacer(async () => onPeriodos((await api.put(`/api/cierres/${mes}`)).periodos))
  }

  function reabrir() {
    setConfirmar(null)
    hacer(async () => onPeriodos((await api.borrar(`/api/cierres/${mes}`)).periodos))
  }

  const elegido = abierto && lista?.find((m) => m.lote === abierto)
  if (elegido) {
    return <Lectura key={`${mes} ${abierto}`} mes={mes} medidor={elegido} onGuardar={guardar} onBorrar={borrar} onVolver={() => setAbierto(null)} />
  }

  if (cambiandoPeriodo) return <ElegirPeriodo onPeriodos={onPeriodos} onCancelar={() => setCambiandoPeriodo(false)} />

  return (
    <>
      <div className="fila">
        <label className="rotulo">Período:<select value={mes} onChange={(e) => setElegidoParaVer(e.target.value)}>
          {[habilitado, ...cerrados].filter(Boolean).map((m) => <option key={m} value={m}>{nombreMes(m)}{m === habilitado ? ' (habilitado)' : ' (cerrado)'}</option>)}
        </select></label>
        <button onClick={cargar} aria-label="Actualizar"><RefreshCw size={18} /><span className="en-pc"> Actualizar</span></button>
      </div>
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {!lista && !error && <p className="centrado tenue">Cargando…</p>}
      {confirmar === 'cerrar' && (
        <Confirmar titulo={`¿Cerrar ${nombreMes(mes)}?`} aceptar="Cerrar el período" peligro onAceptar={cerrar} onCancelar={() => setConfirmar(null)}>
          {faltan > 0 && <p><strong>{faltan === 1 ? 'Falta 1 lectura.' : `Faltan ${faltan} lecturas.`}</strong></p>}
          <p>Nadie va a poder cargar ni corregir lecturas de este período, salvo que lo reabras. Antes de cerrar, confirmá que no queden lecturas sin enviar en los celulares de quienes hacen la recorrida.</p>
        </Confirmar>
      )}
      {confirmar === 'reabrir' && (
        <Confirmar titulo={`¿Reabrir ${nombreMes(mes)}?`} aceptar="Reabrir el período" onAceptar={reabrir} onCancelar={() => setConfirmar(null)}>
          <p>Vuelve a ser el período habilitado para cargar y/o hacer correcciones en las lecturas.</p>
          {habilitado && (
            <>
              <p>Mientras tanto, {nombreMes(habilitado)} queda en pausa, conservando lo cargado hasta el momento.</p>
              <p>Para retomarlo, cerrá {nombreMes(mes)} y volvé a habilitar {nombreMes(habilitado)} desde "Padrón".</p>
            </>
          )}
        </Confirmar>
      )}
      {lista && (
        <>
          <p>{lista.length - faltan} de {lista.length} medidores con lectura. {cerrado && `Período cerrado: no se puede corregir${mes === cerrados[0] ? ' salvo que lo reabras' : ''}. ${habilitado ? `Ahora se carga ${nombreMes(habilitado)}.` : `Para habilitar ${nombreMes(proximoPeriodo(periodos))}, importá el padrón en "Padrón".`}`}</p>
          <div className="fila">
            <button className="principal" onClick={copiar} disabled={!lista.length}><Copy size={18} /> Copiar lecturas</button>
            <button onClick={exportar} disabled={!lista.length}><FileSpreadsheet size={18} /> Exportar a Excel</button>
            {!cerrado && <button disabled={ocupado} onClick={() => setConfirmar('cerrar')}><Lock size={18} /> Cerrar el período</button>}
            {mes === cerrados[0] && <button disabled={ocupado} onClick={() => setConfirmar('reabrir')}><LockOpen size={18} /> Reabrir el período</button>}
          </div>
          {conFoto > 0 && <DescargarFotos key={mes} mes={mes} cantidad={conFoto} />}
          {lista.some((m) => m.lectura?.fotoEliminada) && <p className="tenue">Las fotos de este período se eliminaron: sólo se conservan las del período habilitado y las del anterior.</p>}
          {!cerrados.length && planilla.medidores.every((m) => !m.lectura) && <button className="enlace" onClick={() => setCambiandoPeriodo(true)}>Cambiar el período habilitado</button>}
          {copiado && (
            <div className="aviso bueno" role="status">
              <p>{copiado}</p>
              {(faltan > 0 || revisar > 0) && <p>Ojo: {[faltan > 0 && `faltan ${faltan} lecturas`, revisar > 0 && `hay ${revisar} para revisar`].filter(Boolean).join(' y ')}.</p>}
            </div>
          )}
          <div className="filtros">
            {Object.entries(FILTROS).map(([id, [nombre, cumple]]) => (
              <button key={id} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{nombre} ({lista.filter(cumple).length})</button>
            ))}
          </div>
          <div className="tabla">
            <table className="fija t-revision">
              <thead><tr><th>Lote</th><th>Titular</th><th className="der">Anterior</th><th className="der">Lectura</th><th>Tomada</th><th>Foto</th><th>Observación</th><th /></tr></thead>
              <tbody>
                {lista.filter(FILTROS[filtro][1]).map((m) => (
                  <tr key={m.lote} className={paraRevisar(m) ? 'revisar' : ''}>
                    <td>{m.lote}</td>
                    <td>{m.titular}</td>
                    <td className="der">{conMiles(m.anterior) ?? '—'}</td>
                    <td className="der"><strong><Valor medidor={m} /></strong></td>
                    <td>{m.lectura && <>{fechaHora(m.lectura.tomadaEn)}<small>{m.lectura.por}</small></>}</td>
                    <td>{m.lectura?.foto ? <a href={m.lectura.foto} target="_blank" rel="noreferrer" className="verfoto"><Camera size={18} /> Ver</a> : m.lectura?.fotoEliminada ? <span className="tenue">Eliminada</span> : m.lectura?.sinFoto}</td>
                    <td>{m.lectura?.observacion}</td>
                    <td className="acciones">
                      {!cerrado && paraRevisar(m) && <button disabled={ocupado} onClick={() => hacer(() => api.marcarRevisada(mes, m.lote))}>Está bien</button>}
                      {esMenor(m) && m.lectura.revisada && 'Revisada '}
                      {!cerrado && <button aria-label={`${m.lectura ? 'Corregir' : 'Cargar'} lote ${m.lote}`} className="icono" title={m.lectura ? 'Corregir' : 'Cargar'} onClick={() => setAbierto(m.lote)}>{m.lectura ? <Pencil size={18} /> : <Plus size={18} />}</button>}
                    </td>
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
