import { ChevronDown, ChevronUp, Lock, LockOpen } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import Confirmar from '../components/Confirmar'
import ConfirmarHabilitar from '../components/ConfirmarHabilitar'
import DescargarFotos from '../components/DescargarFotos'
import ImportarPadron from '../components/ImportarPadron'
import { api, mensajeDe } from '../servicios/api'
import { diaMes, nombreMes, proximoPeriodo, restarMeses } from '../servicios/fechas'
import { paraRevisar } from '../servicios/valores'
import ElegirPeriodo from './ElegirPeriodo'

function Fotos({ resumen: { fotos, sinDescargar, eliminadas, descarga } }) {
  if (!fotos && !eliminadas) return null
  const bajadas = descarga && `descargadas el ${diaMes(descarga.en)} por ${descarga.por}`
  if (!fotos) return <small>Fotos eliminadas{bajadas && ` · ${bajadas}`}</small>
  return (
    <small>
      {fotos === 1 ? '1 foto' : `${fotos} fotos`} · {sinDescargar
        ? <span className="sin-descargar">{sinDescargar < fotos && `${sinDescargar} `}sin descargar</span>
        : bajadas}
    </small>
  )
}

export default function Periodo({ periodos, onPeriodos }) {
  const { habilitado, cerrados } = periodos
  const mes = proximoPeriodo(periodos) // el habilitado o, si no hay, el que sigue
  const [resumen, setResumen] = useState(null)
  const [planilla, setPlanilla] = useState(null)
  const [cajon, setCajon] = useState(false)
  const [confirmar, setConfirmar] = useState(null) // { accion, seElimina, medidores }
  const [cambiando, setCambiando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState(null) // { texto, malo }

  // Si algo cambia mientras se carga, la respuesta de un pedido viejo puede llegar última: se ignora.
  const ultimoPedido = useRef(0)

  const cargar = useCallback(async () => {
    const pedido = ++ultimoPedido.current
    try {
      const [{ resumen }, nueva] = await Promise.all([api.get('/api/periodos'), api.planilla(mes)])
      if (pedido !== ultimoPedido.current) return
      setResumen(resumen)
      setPlanilla(nueva)
      onPeriodos(nueva.periodos)
      setError('')
    } catch (err) {
      if (pedido === ultimoPedido.current) setError(mensajeDe(err))
    }
  }, [mes, onPeriodos])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo cambia el estado cuando responde el servidor
    cargar()
    // Mientras tanto pueden haber llegado lecturas.
    const alVolver = () => { if (!document.hidden) cargar() }
    document.addEventListener('visibilitychange', alVolver)
    return () => document.removeEventListener('visibilitychange', alVolver)
  }, [cargar])

  const dePlanilla = planilla?.mes === mes ? planilla.medidores : null
  const revisar = habilitado && dePlanilla ? dePlanilla.filter(paraRevisar).length : null

  // `accion` devuelve los períodos como quedaron.
  async function hacer(accion, listo) {
    setOcupado(true)
    setError('')
    setAviso(null)
    try {
      const nuevos = await accion()
      setConfirmar(null)
      setCajon(false)
      if (listo) setAviso({ texto: listo })
      onPeriodos(nuevos)
      await cargar()
    } catch (err) {
      // La ventana se cierra también si falla, para que se vea el error.
      setConfirmar(null)
      setError(mensajeDe(err))
    }
    setOcupado(false)
  }

  // Antes de habilitar se muestra qué se elimina.
  async function pedirHabilitar(accion, medidores) {
    setOcupado(true)
    setError('')
    try {
      setConfirmar({ accion, medidores, seElimina: await api.get('/api/periodo/se-elimina') })
    } catch (err) {
      setError(mensajeDe(err))
    }
    setOcupado(false)
  }

  const importar = (medidores) => hacer(
    async () => (await api.put('/api/padron', { mes, medidores })).periodos,
    `Listo: el padrón quedó con ${medidores.length} lotes.${habilitado ? '' : ` ${nombreMes(mes)} quedó habilitado para cargar.`}`,
  )
  const habilitarSinImportar = () => hacer(
    async () => (await api.put('/api/periodo', { mes })).periodos,
    `${nombreMes(mes)} quedó habilitado para cargar, sin importar el padrón.`,
  )
  const cerrar = () => hacer(async () => (await api.put(`/api/cierres/${mes}`)).periodos)
  const reabrir = () => hacer(async () => (await api.borrar(`/api/cierres/${cerrados[0]}`)).periodos)

  function alDescargar(resultado) {
    setAviso(resultado)
    cargar()
  }

  if (cambiando) return <ElegirPeriodo onPeriodos={onPeriodos} onCancelar={() => setCambiando(false)} />

  const de = (m) => resumen?.find((r) => r.mes === m)
  const actual = habilitado && de(habilitado)
  const faltan = actual ? actual.total - actual.lecturas : 0
  const completo = Boolean(actual?.total) && !faltan && revisar === 0
  const Flecha = cajon ? ChevronUp : ChevronDown
  const botonFotos = (r) => r?.fotos > 0 && <DescargarFotos mes={r.mes} corto className={r.sinDescargar ? 'sin-descargar' : undefined} onResultado={alDescargar} />

  return (
    <>
      <h1>Período</h1>
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {aviso && <p className={`aviso ${aviso.malo ? 'malo' : 'bueno'}`} role="status">{aviso.texto}</p>}

      <section className="mes caja" aria-label={nombreMes(mes)}>
        <div>
          <h2>{nombreMes(mes)} {habilitado ? <span className="etiqueta habilitado">Habilitado</span> : <span className="etiqueta sigue">Sigue</span>}</h2>
          {!habilitado && <p>Se habilita al importar el padrón.</p>}
          {actual && (
            <>
              <p>
                {actual.lecturas} de {actual.total} lecturas
                {revisar > 0 && ` · ${revisar} para revisar`}
              </p>
              <Fotos resumen={actual} />
            </>
          )}
        </div>
        <div className="botones">
          {habilitado
            ? (
                <>
                  {botonFotos(actual)}
                  <button aria-expanded={cajon} onClick={() => setCajon(!cajon)}>{dePlanilla?.some((m) => m.enPadron) === false ? 'Importar el padrón' : 'Volver a importar'} <Flecha size={18} /></button>
                  <button className={completo ? 'principal' : undefined} onClick={() => setConfirmar({ accion: 'cerrar' })} disabled={ocupado || !actual}><Lock size={18} /> Cerrar {nombreMes(mes)}</button>
                </>
              )
            : (
                <>
                  <button onClick={() => pedirHabilitar('sinImportar')} disabled={ocupado}>Habilitar sin importar</button>
                  <button className="principal" aria-expanded={cajon} onClick={() => setCajon(!cajon)}>Importar el padrón <Flecha size={18} /></button>
                </>
              )}
        </div>
        {cajon && (
          <ImportarPadron
            key={mes}
            mes={mes}
            habilitado={Boolean(habilitado)}
            actual={dePlanilla?.filter((m) => m.enPadron) ?? null}
            ocupado={ocupado}
            onImportar={(medidores) => (habilitado ? importar(medidores) : pedirHabilitar('importar', medidores))}
          />
        )}
        {habilitado && !cerrados.length && actual?.lecturas === 0 && <button className="enlace" onClick={() => setCambiando(true)}>Cambiar el período habilitado</button>}
      </section>

      {cerrados.map((m) => {
        const r = de(m)
        return (
          <section key={m} className="mes" aria-label={nombreMes(m)}>
            <div>
              <h2>{nombreMes(m)} <span className="etiqueta">Cerrado</span></h2>
              {r && (
                <>
                  <p>{r.lecturas} de {r.total} lecturas</p>
                  <Fotos resumen={r} />
                  {/* Recién cerrado, el resumen todavía es el de antes. */}
                  {r.cierre && <small>Cerrado el {diaMes(r.cierre.en)} por {r.cierre.por}</small>}
                </>
              )}
            </div>
            <div className="botones">
              {botonFotos(r)}
              {m === cerrados[0] && <button aria-label={`Reabrir ${nombreMes(m)}`} onClick={() => setConfirmar({ accion: 'reabrir' })} disabled={ocupado}><LockOpen size={18} /> Reabrir</button>}
            </div>
          </section>
        )
      })}

      {confirmar?.accion === 'cerrar' && (
        <Confirmar titulo={`¿Cerrar ${nombreMes(mes)}?`} aceptar="Cerrar el período" peligro onAceptar={cerrar} onCancelar={() => setConfirmar(null)}>
          {faltan > 0 && <p><strong>{faltan === 1 ? 'Falta 1 lectura.' : `Faltan ${faltan} lecturas.`}</strong></p>}
          <p>Nadie va a poder cargar ni corregir lecturas de este período, salvo que lo reabras. Antes de cerrar, confirmá que no queden lecturas sin enviar en los celulares de quienes hacen la recorrida.</p>
        </Confirmar>
      )}
      {confirmar?.accion === 'reabrir' && (
        <Confirmar titulo={`¿Reabrir ${nombreMes(cerrados[0])}?`} aceptar="Reabrir el período" onAceptar={reabrir} onCancelar={() => setConfirmar(null)}>
          <p>Vuelve a ser el período habilitado para cargar y/o hacer correcciones en las lecturas.</p>
          {habilitado && (
            <>
              <p>Mientras tanto, {nombreMes(habilitado)} queda en pausa, conservando lo cargado hasta el momento.</p>
              <p>Para retomarlo, cerrá {nombreMes(cerrados[0])} y volvé a habilitar {nombreMes(habilitado)} desde "Habilitar sin importar".</p>
            </>
          )}
        </Confirmar>
      )}
      {confirmar?.seElimina && (
        <ConfirmarHabilitar mes={mes} seElimina={confirmar.seElimina} ocupado={ocupado} onAceptar={() => (confirmar.accion === 'importar' ? importar(confirmar.medidores) : habilitarSinImportar())} onCancelar={() => setConfirmar(null)}>
          {confirmar.accion === 'importar'
            ? <p>Se importa el padrón con {confirmar.medidores.length} lotes y se empieza a cargar {nombreMes(mes)}.</p>
            : (
              <>
                <p>Usalo solamente en caso de que NO necesites importar el padrón: la aplicación tomará el último utilizado, y la lectura anterior sale de lo cargado y corregido en {nombreMes(restarMeses(mes, 1))}.</p>
                <p>Cuidado: si en el Excel de cobros se hicieron cambios, este método no los reflejará.</p>
              </>
            )}
        </ConfirmarHabilitar>
      )}
    </>
  )
}
