import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, CameraOff, Check, CircleCheck, Clock, TriangleAlert } from 'lucide-react'
import { claveDe, descartar, encolar, guardarCopia, leerCola, leerCopia } from '../servicios/almacen'
import { api, ErrorApi, mensajeDe } from '../servicios/api'
import { CALLES, nombreCalle } from '../servicios/calles'
import { enviarPendientes } from '../servicios/envio'
import { nombreMes } from '../servicios/fechas'
import { conMiles, paraRevisar, valorFinal } from '../servicios/valores'
import ConfirmarDescarte from '../components/ConfirmarDescarte'
import Valor from '../components/Valor'
import Lectura from './Lectura'

const MOSTRAR = [['cargados', 'Cargados', CircleCheck], ['pendientes', 'Pendientes', Clock]]

// Una corrección que sólo cambia el número no trae foto ni motivo: valen los de la lectura ya enviada.
const conFoto = ({ pendiente, lectura }) => Boolean(pendiente?.foto || (!pendiente?.sinFoto && lectura?.foto))
const sinFoto = (m) => !conFoto(m) && Boolean(m.pendiente?.sinFoto || m.lectura?.sinFoto)

function ConFoto({ medidor }) {
  if (conFoto(medidor)) return <Camera size={18} aria-label="Con foto" />
  if (sinFoto(medidor)) return <CameraOff size={18} aria-label="Sin foto" />
  return null
}

// No vino en la última tabla importada, pero sigue en la lista porque tiene lectura.
const dondeEsta = (m) => (m.enPadron ? nombreCalle(m.calle) : 'Ya no está en el padrón')

const cargado = (m) => Boolean(m.lectura || m.pendiente)
const conAlerta = (m) => !m.pendiente && paraRevisar(m)

// Se elige uno solo por vez, con palabras o con ícono.
const FILTROS = { cargados: cargado, pendientes: (m) => !cargado(m), sinFoto, revisar: conAlerta }
const ICONOS = [['sinFoto', 'Ver los que no tienen foto', CameraOff], ['revisar', 'Ver los que hay que revisar', TriangleAlert]]

// En el celular va en lugar del número, así entran mejor los nombres. En PC van los dos.
function Estado({ medidor }) {
  if (medidor.pendiente) return <small>sin enviar</small>
  if (medidor.borrando) return <small>borrada, sin enviar</small>
  if (conAlerta(medidor)) return <TriangleAlert size={20} aria-label="Para revisar" />
  if (medidor.lectura) return <Check size={20} aria-label="Cargada" />
  return valorFinal(medidor) !== null && <small className="tenue">de la planilla</small>
}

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

export default function Recorrida({ usuario, periodos, onPeriodos, onSinSesion }) {
  const abierto = useLoteAbierto()
  const { habilitado, cerrados } = periodos
  const ultimoCerrado = cerrados[0] // sólo para mirar
  const [elegidoParaVer, setElegidoParaVer] = useState(null)
  // Con un lote abierto manda su período: si justo cambia el habilitado, no se cierra la pantalla.
  const mes = abierto?.mes ?? (elegidoParaVer === ultimoCerrado ? ultimoCerrado : habilitado ?? ultimoCerrado)
  const soloMirar = mes !== habilitado
  const [planilla, setPlanilla] = useState(null)
  const [cola, setCola] = useState([])
  const [error, setError] = useState('')
  const [avisos, setAvisos] = useState([])
  const [enviando, setEnviando] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [calle, setCalle] = useState('')
  const [solo, setSolo] = useState(null) // uno de FILTROS o null: todos
  const [aDescartar, setADescartar] = useState(null) // lecturas a confirmar
  const altura = useRef(0)
  const fijo = useRef(null)

  // Si se cambia rápido de período, la respuesta de un pedido viejo puede llegar última: se ignora.
  const ultimoPedido = useRef(0)

  const cargar = useCallback(async () => {
    const pedido = ++ultimoPedido.current
    const guardada = await leerCopia(`planilla ${mes}`)
    if (pedido !== ultimoPedido.current) return
    if (guardada) setPlanilla(guardada)
    try {
      const nueva = await api.planilla(mes)
      await guardarCopia(`planilla ${mes}`, nueva)
      if (pedido !== ultimoPedido.current) return
      setPlanilla(nueva)
      onPeriodos(nueva.periodos)
      setError('')
    } catch (err) {
      if (err instanceof ErrorApi && err.estado === 401) onSinSesion()
      else if (!guardada) setError(mensajeDe(err))
    }
  }, [mes, onPeriodos, onSinSesion])

  // `refrescar` trae la planilla aunque no haya nada para enviar: puede haber cambiado el período.
  const sincronizar = useCallback(async (refrescar = false) => {
    const pendientes = await leerCola(usuario.id)
    setCola(pendientes)
    if (!pendientes.length) {
      if (refrescar) await cargar()
      return
    }
    setEnviando(true)
    const resultado = await enviarPendientes(usuario.id)
    const quedan = await leerCola(usuario.id)
    // Primero la planilla nueva y después la cola, para que la lectura no "desaparezca" un instante.
    // Si algo fue rechazado, puede ser que el período ya no sea el habilitado.
    if (refrescar || quedan.length < pendientes.length || quedan.some((i) => i.error)) await cargar()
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
    const alVolver = () => { if (!document.hidden) sincronizar(true) }
    const conSenal = () => sincronizar(true)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ídem
    sincronizar()
    window.addEventListener('online', conSenal)
    document.addEventListener('visibilitychange', alVolver)
    // El aviso "online" no es confiable con señal débil: además se reintenta cada un minuto,
    // y se trae la planilla por si la administración agregó un lote.
    const reloj = setInterval(() => sincronizar(!document.hidden), 60000)
    return () => {
      window.removeEventListener('online', conSenal)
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

  const elegido = abierto && medidores.find((m) => m.lote === abierto.lote)
  const loteAbierto = elegido?.lote

  useEffect(() => {
    window.scrollTo(0, loteAbierto ? 0 : altura.current)
  }, [loteAbierto])

  // Al filtrar o buscar con la lista bajada, se vuelve al primero de los que quedan. En celular
  // los filtros están siempre a la vista (.fijo).
  useEffect(() => {
    if (fijo.current) window.scrollTo(0, Math.min(window.scrollY, fijo.current.parentElement.offsetTop))
  }, [calle, solo, busqueda])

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
    // Si sólo se corrige el número, se conserva la foto o el motivo que esperaba envío, con su fecha.
    const mismaFoto = !foto && !sinFoto && previo
    await agregarACola({
      valor,
      foto: mismaFoto ? previo.foto : foto,
      sinFoto: mismaFoto ? previo.sinFoto : sinFoto,
      ...(mismaFoto && (previo.foto || previo.sinFoto) && { tomadaEn: previo.tomadaEn }),
      observacion,
    })
  }

  async function descartarElegidas() {
    for (const item of aDescartar) await descartar(item.clave)
    setADescartar(null)
    setCola(await leerCola(usuario.id))
  }

  if (elegido) {
    return (
      <Lectura
        key={`${mes} ${elegido.lote}`}
        mes={mes}
        medidor={elegido}
        bloqueado={soloMirar}
        onGuardar={guardar}
        onBorrar={() => agregarACola({ borrar: true })}
        onVolver={volver}
      />
    )
  }

  // Lo rechazado también se reintenta solo: si se reabre el período, sale sin tocar nada.
  const porEnviar = cola.filter((i) => !i.error)
  const deCerrado = cola.filter((i) => i.error && cerrados.includes(i.mes))
  const mesesCerrados = [...new Set(deCerrado.map((i) => nombreMes(i.mes)))]
  const rechazadas = cola.filter((i) => i.error && !cerrados.includes(i.mes))
  const atender = (m) => m.pendiente || m.borrando || paraRevisar(m)
  const hechos = medidores.filter(cargado).length
  const calles = CALLES.filter(([numero]) => medidores.some((m) => m.calle === numero))
  const buscado = busqueda.trim().toLowerCase()
  const deLaCalle = medidores.filter((m) => !calle || m.calle === calle)
  const visibles = deLaCalle.filter((m) =>
    (!solo || FILTROS[solo](m))
    && (!buscado || m.lote.toLowerCase().startsWith(buscado) || m.titular.toLowerCase().includes(buscado)))

  return (
    <>
      <div className="fijo" ref={fijo}>
      <div className="arriba">
        {habilitado && ultimoCerrado
          ? (
              <label className="rotulo"><span>Período:</span><select value={mes} onChange={(e) => setElegidoParaVer(e.target.value === habilitado ? null : e.target.value)}>
                <option value={habilitado}>{nombreMes(habilitado)}</option>
                <option value={ultimoCerrado}>{nombreMes(ultimoCerrado)} (sólo ver)</option>
              </select></label>
            )
          : <span className="periodo"><span>Período:</span> <strong>{nombreMes(mes)}</strong></span>}
        <strong className="progreso" data-final={`${medidores.length} de ${medidores.length}`}>{hechos} de {medidores.length}</strong>
        <label className="rotulo"><span>Buscar:</span><input type="search" placeholder="Lote o titular" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} /></label>
        <div className="iconos">
          {ICONOS.map(([id, nombre, Icono]) => (
            <button key={id} title={nombre} aria-label={nombre} aria-pressed={solo === id} disabled={solo !== id && !deLaCalle.some(FILTROS[id])} onClick={() => setSolo(solo === id ? null : id)}><Icono size={18} /></button>
          ))}
        </div>
      </div>
      <div className="grupos">
        {calles.length > 1 && (
          <div className="filtros" role="group" aria-label="Calle">
            <span>Calle:</span>
            <button aria-pressed={!calle} onClick={() => setCalle('')}>Todas</button>
            {calles.map(([numero, nombre]) => (
              <button key={numero} aria-pressed={calle === numero} onClick={() => setCalle(numero)}>{numero} · {nombre}</button>
            ))}
          </div>
        )}
        <div className="filtros" role="group" aria-label="Mostrar">
          <span>Mostrar:</span>
          {MOSTRAR.map(([id, nombre, Icono]) => (
            <button key={id} aria-pressed={solo === id} onClick={() => setSolo(solo === id ? null : id)}><Icono size={16} className={id} /> {nombre} ({deLaCalle.filter(FILTROS[id]).length})</button>
          ))}
        </div>
      </div>
      </div>

      {soloMirar && <p className="aviso">{habilitado ? 'El período anterior es sólo para ver.' : 'Este período está cerrado y es sólo para ver. Para cargar, la administración tiene que habilitar el siguiente.'}{usuario.rol === 'admin' && ' Para corregirlo, reabrilo en Período.'}</p>}
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {avisos.length > 0 && (
        <div className="aviso" role="status">
          {avisos.map((aviso, i) => <p key={i}>{aviso}</p>)}
          <button className="enlace" onClick={() => setAvisos([])}>Entendido</button>
        </div>
      )}
      {porEnviar.length > 0 && (
        <div className="aviso renglon" role="status">
          <strong>{porEnviar.length === 1 ? '1 lectura sin enviar' : `${porEnviar.length} lecturas sin enviar`}</strong>
          <button onClick={() => sincronizar()} disabled={enviando}>{enviando ? 'Enviando…' : 'Enviar ahora'}</button>
        </div>
      )}
      {deCerrado.length > 0 && (
        <div className="aviso" role="status">
          <p>{mesesCerrados.length === 1 ? `El período ${mesesCerrados[0]} fue cerrado` : `Los períodos ${mesesCerrados.join(' y ')} fueron cerrados`}. Comunicate con administración para enviar lo pendiente o descartalo.
            <button className="debajo" onClick={() => setADescartar(deCerrado)}>Descartar</button>
          </p>
        </div>
      )}
      {rechazadas.length > 0 && (
        <div className="aviso" role="status">
          {rechazadas.map((i) => (
            <div className="renglon" key={i.clave}>
              <span>Lote {i.lote} ({nombreMes(i.mes)}): {i.error}</span>
              <button onClick={() => setADescartar([i])}>Descartar</button>
            </div>
          ))}
        </div>
      )}
      {aDescartar && <ConfirmarDescarte lecturas={aDescartar} onDescartar={descartarElegidas} onCancelar={() => setADescartar(null)} />}

      {visibles.length > 0 && <div className="titulos" aria-hidden="true"><span>Lote</span><span>Titular</span><span>Calle</span><span>Foto</span><span>Estado</span><span>Lectura</span></div>}
      <ul className="lista">
        {visibles.map((m) => (
          <li key={m.lote} className={`${cargado(m) ? 'cargado' : ''} ${atender(m) ? 'atender' : ''}`}>
            <button onClick={() => abrir(m.lote)}>
              <span className="lote">{m.lote}</span>
              <span className="titular">{m.titular}<small className={`en-celular ${m.enPadron ? '' : 'ya-no-esta'}`}>{dondeEsta(m)}</small></span>
              <span className={`calle ${m.enPadron ? '' : 'ya-no-esta'}`}>{dondeEsta(m)}</span>
              <span className="con-foto"><ConFoto medidor={m} /></span>
              <span className="estado"><Estado medidor={m} /></span>
              <span className={`valor en-pc ${m.pendiente ? 'espera' : ''}`}>
                {m.pendiente ? conMiles(m.pendiente.valor) : m.borrando ? '—' : <Valor medidor={m} />}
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
