import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { claveDe, descartar, encolar, guardarCopia, leerCola, leerCopia } from '../servicios/almacen'
import { api, ErrorApi, mensajeDe } from '../servicios/api'
import { enviarPendientes } from '../servicios/envio'
import { mesActual, nombreMes, restarMeses } from '../servicios/fechas'
import Lectura from './Lectura'

const RUTA_LOTE = /^#\/(\d{4}-\d\d)\/(.+)$/

// El lote abierto va en la dirección (#/2026-12/45): anda el botón "atrás" del celular
// y, si se recarga la página al volver de la cámara, se sigue en el mismo lote.
function useLoteAbierto() {
  const leer = () => {
    const partes = window.location.hash.match(RUTA_LOTE)
    return partes ? { mes: partes[1], lote: decodeURIComponent(partes[2]) } : null
  }
  const [abierto, setAbierto] = useState(leer)
  useEffect(() => {
    const cambiar = () => setAbierto(leer())
    window.addEventListener('hashchange', cambiar)
    return () => window.removeEventListener('hashchange', cambiar)
  }, [])
  return abierto
}

export default function Recorrida({ usuario, onSinSesion }) {
  const abierto = useLoteAbierto()
  const actual = mesActual()
  const anterior = restarMeses(actual, 1)
  // Se guarda qué mes se mira, no cuál es: si la app queda abierta y cambia el mes, pasa al nuevo.
  const [verAnterior, setVerAnterior] = useState(abierto?.mes === anterior)
  const mes = verAnterior ? anterior : actual
  const [planilla, setPlanilla] = useState(null)
  const [cola, setCola] = useState([])
  const [error, setError] = useState('')
  const [avisos, setAvisos] = useState([])
  const [enviando, setEnviando] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [hilera, setHilera] = useState('')
  const [soloPendientes, setSoloPendientes] = useState(false)
  const altura = useRef(0)

  const cargar = useCallback(async () => {
    const guardada = await leerCopia(`planilla ${mes}`)
    if (guardada) setPlanilla(guardada)
    try {
      const nueva = await api.planilla(mes)
      await guardarCopia(`planilla ${mes}`, nueva)
      setPlanilla(nueva)
      setError('')
    } catch (err) {
      if (err instanceof ErrorApi && err.estado === 401) onSinSesion()
      else if (!guardada) setError(mensajeDe(err))
    }
  }, [mes, onSinSesion])

  const sincronizar = useCallback(async () => {
    const pendientes = await leerCola(usuario.id)
    setCola(pendientes)
    if (!pendientes.length) return
    setEnviando(true)
    const resultado = await enviarPendientes(usuario.id)
    const quedan = await leerCola(usuario.id)
    // Primero la planilla nueva y después la cola, para que la lectura no "desaparezca" un instante.
    if (quedan.length < pendientes.length) await cargar()
    setCola(quedan)
    setEnviando(false)
    if (resultado.avisos.length) setAvisos((previos) => [...previos, ...resultado.avisos])
    if (resultado.sinSesion) onSinSesion()
  }, [usuario.id, cargar, onSinSesion])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo cambia el estado cuando responde el almacén o el servidor
    cargar()
  }, [cargar])

  useEffect(() => {
    const alVolver = () => { if (!document.hidden) sincronizar() }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ídem
    sincronizar()
    window.addEventListener('online', sincronizar)
    document.addEventListener('visibilitychange', alVolver)
    // El aviso "online" no es confiable con señal débil: además se reintenta cada un minuto.
    const reloj = setInterval(sincronizar, 60000)
    return () => {
      window.removeEventListener('online', sincronizar)
      document.removeEventListener('visibilitychange', alVolver)
      clearInterval(reloj)
    }
  }, [sincronizar])

  // Lo del servidor, con lo que falta enviar encima.
  const medidores = useMemo(() => {
    const sinEnviar = new Map(cola.filter((i) => i.mes === mes).map((i) => [i.lote, i]))
    return (planilla?.mes === mes ? planilla.medidores : [])
      .map((m) => {
        const pendiente = sinEnviar.get(m.lote)
        return pendiente?.borrar ? { ...m, lectura: null, borrando: true } : { ...m, pendiente }
      })
      .filter((m) => (m.enPadron && m.enRecorrida) || m.lectura || m.pendiente || m.borrando)
  }, [planilla, cola, mes])

  const elegido = abierto?.mes === mes && medidores.find((m) => m.lote === abierto.lote)
  const loteAbierto = elegido?.lote

  useEffect(() => {
    window.scrollTo(0, loteAbierto ? 0 : altura.current)
  }, [loteAbierto])

  function abrir(lote) {
    altura.current = window.scrollY
    window.location.assign(`#/${mes}/${encodeURIComponent(lote)}`)
  }

  function volver() {
    window.location.assign('#')
  }

  async function agregarACola(cambio) {
    await encolar({
      clave: claveDe(usuario.id, mes, elegido.lote),
      version: crypto.randomUUID(),
      usuarioId: usuario.id,
      mes,
      lote: elegido.lote,
      tomadaEn: Date.now(),
      ...cambio,
    })
    setCola(await leerCola(usuario.id))
    volver()
    sincronizar()
  }

  async function guardar({ valor, foto, sinFoto, observacion }) {
    const previo = elegido.pendiente
    // Si sólo se corrige el número, se conserva la foto o el motivo que esperaba envío.
    const mismaFoto = !foto && !sinFoto && previo
    await agregarACola({
      valor,
      foto: mismaFoto ? previo.foto : foto,
      sinFoto: mismaFoto ? previo.sinFoto : sinFoto,
      observacion,
    })
  }

  async function descartarCambio(item) {
    if (!window.confirm(`Se pierde el cambio del lote ${item.lote} que está guardado en este celular. ¿Descartarlo?`)) return
    await descartar(item.clave)
    setCola(await leerCola(usuario.id))
  }

  if (elegido) {
    return (
      <Lectura
        key={`${mes} ${elegido.lote}`}
        mes={mes}
        medidor={elegido}
        bloqueado={verAnterior || (planilla.cerrado && usuario.rol !== 'admin')}
        onGuardar={guardar}
        onBorrar={() => agregarACola({ borrar: true })}
        onVolver={volver}
      />
    )
  }

  const hechos = medidores.filter((m) => m.lectura || m.pendiente).length
  const hileras = [...new Set(medidores.map((m) => m.hilera).filter(Boolean))].sort()
  const buscado = busqueda.trim().toLowerCase()
  const visibles = medidores.filter((m) =>
    (!hilera || m.hilera === hilera)
    && (!soloPendientes || !(m.lectura || m.pendiente))
    && (!buscado || m.lote.toLowerCase().startsWith(buscado) || m.titular.toLowerCase().includes(buscado)))

  return (
    <>
      <div className="fila">
        <select aria-label="Mes" value={mes} onChange={(e) => setVerAnterior(e.target.value === anterior)}>
          {[actual, anterior].map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
        </select>
        <strong className="progreso">{hechos} de {medidores.length}</strong>
      </div>

      {verAnterior && <p className="aviso">El mes anterior es sólo para mirar.{usuario.rol === 'admin' && ' Para corregirlo, andá a Revisión.'}</p>}
      {!verAnterior && planilla?.mes === mes && planilla.cerrado && <p className="aviso">La administración ya cerró este mes.</p>}
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {avisos.length > 0 && (
        <div className="aviso" role="status">
          {avisos.map((aviso, i) => <p key={i}>{aviso}</p>)}
          <button className="enlace" onClick={() => setAvisos([])}>Entendido</button>
        </div>
      )}
      {cola.length > 0 && (
        <div className="aviso" role="status">
          <p>{cola.length === 1 ? 'Hay 1 cambio guardado en este celular, sin enviar.' : `Hay ${cola.length} cambios guardados en este celular, sin enviar.`}</p>
          {cola.filter((i) => i.error).map((i) => (
            <p key={i.clave}>Lote {i.lote} ({nombreMes(i.mes)}): {i.error} <button className="enlace" onClick={() => descartarCambio(i)}>Descartar</button></p>
          ))}
          <button onClick={sincronizar} disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar ahora'}</button>
        </div>
      )}

      <input type="search" placeholder="Buscar por lote o titular" aria-label="Buscar por lote o titular" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
      <div className="filtros">
        {hileras.length > 1 && ['', ...hileras].map((h) => (
          <button key={h} aria-pressed={hilera === h} onClick={() => setHilera(h)}>{h ? `Hilera ${h}` : 'Todas'}</button>
        ))}
        <button aria-pressed={soloPendientes} onClick={() => setSoloPendientes(!soloPendientes)}>Sólo pendientes</button>
      </div>

      <ul className="lista">
        {visibles.map((m) => (
          <li key={m.lote}>
            <button onClick={() => abrir(m.lote)}>
              <span className="lote">{m.lote}</span>
              <span className="titular">{m.titular}<small>Hilera {m.hilera || '—'}</small></span>
              <span className={`valor ${m.pendiente ? 'espera' : ''}`}>
                {m.pendiente?.valor ?? m.lectura?.valor ?? '—'}
                {m.pendiente && <small>sin enviar</small>}
                {m.borrando && <small>borrada, sin enviar</small>}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {planilla?.mes === mes && !medidores.length && <p className="centrado tenue">Todavía no hay medidores. La administración tiene que importar el padrón.</p>}
      {medidores.length > 0 && !visibles.length && <p className="centrado tenue">No hay medidores con ese filtro.</p>}
    </>
  )
}
