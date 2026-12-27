import { useCallback, useEffect, useMemo, useState } from 'react'
import ElegirCalle from '../components/ElegirCalle'
import ResumenImportacion from '../components/ResumenImportacion'
import ConfirmarHabilitar from '../components/ConfirmarHabilitar'
import { api, mensajeDe } from '../servicios/api'
import { nombreCalle } from '../servicios/calles'
import { leerFilas } from '../servicios/excel'
import { conMiles } from '../servicios/valores'
import { nombreMes, restarMeses } from '../servicios/fechas'
import { columnaDe, compararPadron, interpretarPadron, separarCeldas } from '../servicios/padron'

export default function Padron({ mes, habilitado, onPeriodos }) {
  const [filas, setFilas] = useState(null)
  const [planilla, setPlanilla] = useState(null)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [confirmar, setConfirmar] = useState(null)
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
      {habilitado
        ? <p>Período habilitado: <strong>{nombreMes(mes)}</strong></p>
        : <p className="aviso">No hay un período habilitado. Al importar el padrón se habilita <strong>{nombreMes(mes)}</strong>.</p>}
      <p>Antes de cada recorrida, en la pestaña lotes_ESTADO del Excel de cobros, seleccioná la tabla completa de estados cargados, desde la fila de títulos hasta el último lote y todas las columnas hasta DIC. Copiala y pegala acá. La lectura anterior sale de la columna {columnaDe(restarMeses(mes, 1))}.</p>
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
          <ResumenImportacion nuevo={nuevo} cambios={cambios} />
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
            : (
              <>
                <p>Usalo sólo en caso de que NO necesites importar el padrón: la aplicación tomará el último utilizado, y la lectura anterior sale de lo cargado y corregido en {nombreMes(restarMeses(mes, 1))}.</p>
                <p>Cuidado: si en el Excel de cobros se hicieron cambios, este método no los reflejará.</p>
              </>
            )}
        </ConfirmarHabilitar>
      )}

      {agregar && <ElegirCalle medidor={agregar} onElegir={(calle) => cambiarRecorrida(agregar, calle)} onCancelar={() => setAgregar(null)} />}

      {!nuevo && actual?.length > 0 && (
        <>
          {!habilitado && <button className="enlace" onClick={() => pedirConfirmacion('sinImportar')} disabled={ocupado}>Habilitar {nombreMes(mes)} sin importar (casos excepcionales)</button>}
          <h2>Padrón actual</h2>
          <p>{actual.filter((m) => m.enRecorrida).length} lotes en la recorrida y {actual.filter((m) => !m.enRecorrida).length} afuera. Si falta un lote, buscalo y marcá la tilde. Cada importación vuelve a tomar lo que diga la planilla.</p>
          <input type="search" placeholder="Buscar por lote o titular" aria-label="Buscar por lote o titular" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          <div className="tabla">
            <table className="fija t-padron">
              <thead><tr><th>Lote</th><th>Titular</th><th className="der">Anterior</th><th>Calle del medidor</th><th>En la recorrida</th></tr></thead>
              <tbody>
                {actual.filter((m) => !buscado || m.lote.toLowerCase().startsWith(buscado) || m.titular.toLowerCase().includes(buscado)).map((m) => (
                  <tr key={m.lote}>
                    <td>{m.lote}</td><td>{m.titular}</td><td className="der">{conMiles(m.anterior) ?? '—'}</td>
                    <td>{m.calle === '0' ? <span className="tenue">Sin medidor</span> : nombreCalle(m.calle)}</td>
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
