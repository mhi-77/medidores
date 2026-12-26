import { useCallback, useEffect, useMemo, useState } from 'react'
import ConfirmarHabilitar from '../components/ConfirmarHabilitar'
import { api, mensajeDe } from '../servicios/api'
import { leerFilas } from '../servicios/excel'
import { conMiles } from '../servicios/valores'
import { nombreMes, restarMeses } from '../servicios/fechas'
import { columnaDe, compararPadron, interpretarPadron, separarCeldas } from '../servicios/padron'

function Cambios({ titulo, lista, children }) {
  if (!lista.length) return null
  return (
    <details open={lista.length <= 10}>
      <summary>{titulo}: {lista.length}</summary>
      <ul>{lista.map((m) => <li key={m.lote}>Lote {m.lote}: {children(m)}</li>)}</ul>
    </details>
  )
}

const conSocio = (m) => `${m.titular || 'sin titular'} (socio ${m.socio || '—'})`

export default function Padron({ mes, habilitado, onPeriodos }) {
  const [filas, setFilas] = useState(null)
  const [planilla, setPlanilla] = useState(null)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [confirmar, setConfirmar] = useState(null)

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

  // La tabla se lee en este navegador; al servidor va sólo el padrón y el estado del mes previo.
  const nuevo = useMemo(() => {
    if (!filas) return null
    try {
      return interpretarPadron(filas, mes)
    } catch (err) {
      return { medidores: [], errores: [err.message] }
    }
  }, [filas, mes])
  const cambios = nuevo && !nuevo.errores.length && actual?.length ? compararPadron(nuevo.medidores, actual, mes) : null
  const sinEstado = nuevo?.medidores.filter((m) => m.enRecorrida && m.anterior === null) ?? []

  function recibir(nuevas) {
    setHecho('')
    setError('')
    setFilas(nuevas)
  }

  async function elegir(e) {
    const archivo = e.target.files[0]
    e.target.value = ''
    if (!archivo) return
    try {
      recibir(await leerFilas(archivo))
    } catch {
      recibir(null)
      setError('No se pudo leer el archivo. Tiene que ser un Excel .xlsx.')
    }
  }

  async function importar() {
    setOcupado(true)
    setError('')
    try {
      const { cantidad, periodos } = await api.put('/api/padron', { mes, medidores: nuevo.medidores })
      setConfirmar(null)
      setHecho(`Listo: el padrón quedó con ${cantidad} lotes.${habilitado ? '' : ` ${nombreMes(mes)} quedó habilitado para cargar.`}`)
      onPeriodos(periodos)
      setFilas(null)
      await cargar()
    } catch (err) {
      setConfirmar(null)
      setError(mensajeDe(err))
    }
    setOcupado(false)
  }

  // Antes de habilitar se muestra qué se elimina. `accion`, 'importar' o 'sinImportar', es lo que
  // se hace al aceptar. La ventana se cierra también si falla, para que se vea el error.
  async function pedirConfirmacion(accion) {
    setOcupado(true)
    setError('')
    try {
      setConfirmar({ accion, seElimina: await api.get('/api/periodo/se-elimina') })
    } catch (err) {
      setError(mensajeDe(err))
    }
    setOcupado(false)
  }

  async function habilitarSinImportar() {
    setOcupado(true)
    setError('')
    try {
      const { periodos } = await api.put('/api/periodo', { mes })
      setConfirmar(null)
      setHecho(`${nombreMes(mes)} quedó habilitado para cargar, sin importar el padrón.`)
      onPeriodos(periodos)
      await cargar()
    } catch (err) {
      setConfirmar(null)
      setError(mensajeDe(err))
    }
    setOcupado(false)
  }

  async function cambiarRecorrida(m) {
    setError('')
    try {
      await api.patch(`/api/padron/${encodeURIComponent(m.lote)}`, { enRecorrida: !m.enRecorrida })
      await cargar()
    } catch (err) {
      setError(mensajeDe(err))
    }
  }

  return (
    <>
      <h1>Padrón</h1>
      {habilitado
        ? <p>Período habilitado: <strong>{nombreMes(mes)}</strong></p>
        : <p className="aviso">No hay un período habilitado. Al importar el padrón se habilita <strong>{nombreMes(mes)}</strong>.</p>}
      <p>Antes de cada recorrida, en el Excel de cobros seleccioná la tabla de estados con la fila de títulos, copiala y pegala acá. La lectura anterior sale de la columna {columnaDe(restarMeses(mes, 1))}.</p>
      <textarea
        className="pegar"
        rows={2}
        aria-label="Pegar la tabla de estados"
        placeholder="Hacé clic acá y pegá la tabla (Ctrl+V)"
        value=""
        onChange={(e) => recibir(separarCeldas(e.target.value))}
      />
      <label className="enlace boton-archivo">O elegí un archivo .xlsx que tenga sólo esa tabla<input type="file" accept=".xlsx" onChange={elegir} /></label>

      {error && <p className="aviso malo" role="alert">{error}</p>}
      {hecho && <p className="aviso bueno" role="status">{hecho}</p>}
      {nuevo?.errores.length > 0 && (
        <div className="aviso malo" role="alert">
          <p>No se puede importar. Corregilo en el Excel y volvé a pegar la tabla:</p>
          <ul>{nuevo.errores.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      {nuevo && !nuevo.errores.length && actual && (
        <section className="previa">
          <h2>Antes de confirmar</h2>
          <p><strong>{nuevo.medidores.length} lotes</strong>: {nuevo.medidores.filter((m) => m.enRecorrida).length} con lecturas en la planilla, que entran en la recorrida, y {nuevo.medidores.filter((m) => !m.enRecorrida).length} sin ninguna, que quedan afuera. Lectura anterior tomada de {nuevo.previa}.</p>
          {sinEstado.length > 0 && <p className="aviso">{sinEstado.length} lotes de la recorrida no tienen valor en {nuevo.previa}: {sinEstado.map((m) => m.lote).join(', ')}. Les queda el último que tenga la app, si hay.</p>}
          {cambios && (
            <>
              {Object.values(cambios).every((lista) => !lista.length) && <p>No hay cambios respecto del padrón actual.</p>}
              <Cambios titulo="Lotes nuevos" lista={cambios.altas}>{conSocio}</Cambios>
              <Cambios titulo="Lotes que se dan de baja (se conservan sus lecturas)" lista={cambios.bajas}>{conSocio}</Cambios>
              <Cambios titulo="Cambios de titular o socio" lista={cambios.titulares}>{(m) => `${conSocio(m.previo)} → ${conSocio(m)}`}</Cambios>
              <Cambios titulo={`Estados de ${nuevo.previa} corregidos`} lista={cambios.estados}>{(m) => `${conMiles(m.previo.anterior) ?? '—'} → ${conMiles(m.anterior) ?? '—'}`}</Cambios>
              <Cambios titulo="Entran en la recorrida" lista={cambios.entran}>{conSocio}</Cambios>
              <Cambios titulo="Salen de la recorrida" lista={cambios.salen}>{conSocio}</Cambios>
            </>
          )}
          <div className="fila">
            <button className="principal" onClick={() => (habilitado ? importar() : pedirConfirmacion('importar'))} disabled={ocupado || !nuevo.medidores.length}>{ocupado ? 'Importando…' : habilitado ? 'Confirmar e importar' : `Importar y habilitar ${nombreMes(mes)}`}</button>
            <button onClick={() => setFilas(null)} disabled={ocupado}>Cancelar</button>
          </div>
        </section>
      )}

      {confirmar && (
        <ConfirmarHabilitar mes={mes} seElimina={confirmar.seElimina} ocupado={ocupado} onAceptar={confirmar.accion === 'importar' ? importar : habilitarSinImportar} onCancelar={() => setConfirmar(null)}>
          {confirmar.accion === 'importar'
            ? <p>Se importa el padrón con {nuevo?.medidores.length} lotes y se empieza a cargar {nombreMes(mes)}.</p>
            : <p>Usalo sólo si no podés importar el padrón: sigue el que ya está en la app, y la lectura anterior sale de lo cargado y corregido en {nombreMes(restarMeses(mes, 1))}. Los cambios hechos en el Excel no van a estar.</p>}
        </ConfirmarHabilitar>
      )}

      {!nuevo && actual?.length > 0 && (
        <>
          {!habilitado && <button className="enlace" onClick={() => pedirConfirmacion('sinImportar')} disabled={ocupado}>Habilitar {nombreMes(mes)} sin importar (casos excepcionales)</button>}
          <h2>Padrón actual</h2>
          <p>{actual.filter((m) => m.enRecorrida).length} lotes en la recorrida y {actual.filter((m) => !m.enRecorrida).length} afuera. Lo que cambies con la tilde se mantiene en las próximas importaciones.</p>
          <div className="tabla">
            <table className="fija t-padron">
              <thead><tr><th>Lote</th><th>Titular</th><th className="der">Anterior</th><th>En la recorrida</th></tr></thead>
              <tbody>
                {actual.map((m) => (
                  <tr key={m.lote}>
                    <td>{m.lote}</td><td>{m.titular}</td><td className="der">{conMiles(m.anterior) ?? '—'}</td>
                    <td><label className="tilde"><input type="checkbox" aria-label={`Lote ${m.lote} en la recorrida`} checked={m.enRecorrida} onChange={() => cambiarRecorrida(m)} />{m.recorridaManual && <span className="tenue">a mano</span>}</label></td>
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
