import { useCallback, useEffect, useState } from 'react'
import { api, mensajeDe } from '../servicios/api'
import { leerPadron } from '../servicios/excel'
import { mesActual } from '../servicios/fechas'

export default function Padron() {
  const [nuevo, setNuevo] = useState(null)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [actual, setActual] = useState([])

  const cargar = useCallback(async () => {
    try {
      setActual((await api.planilla(mesActual())).medidores)
    } catch (err) {
      setError(mensajeDe(err))
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo cambia el estado cuando responde el servidor
    cargar()
  }, [cargar])

  async function cambiarRecorrida(m) {
    setError('')
    try {
      await api.patch(`/api/padron/${encodeURIComponent(m.lote)}`, { enRecorrida: !m.enRecorrida })
      await cargar()
    } catch (err) {
      setError(mensajeDe(err))
    }
  }

  async function elegir(e) {
    const archivo = e.target.files[0]
    e.target.value = ''
    if (!archivo) return
    setNuevo(null)
    setHecho('')
    setError('')
    let padron
    try {
      padron = await leerPadron(archivo)
    } catch (err) {
      setError(err.message.startsWith('No encontré') ? err.message : 'No se pudo leer el archivo. Tiene que ser un Excel .xlsx.')
      return
    }
    try {
      const { medidores } = await api.planilla(mesActual())
      const lotes = new Set(padron.medidores.map((m) => m.lote))
      setNuevo({ ...padron, seVan: medidores.filter((m) => !lotes.has(m.lote)).map((m) => m.lote) })
    } catch (err) {
      setError(mensajeDe(err))
    }
  }

  async function importar() {
    setOcupado(true)
    setError('')
    try {
      const { cantidad } = await api.put('/api/padron', { medidores: nuevo.medidores })
      setHecho(`Listo: el padrón quedó con ${cantidad} medidores.`)
      setNuevo(null)
      await cargar()
    } catch (err) {
      setError(mensajeDe(err))
    }
    setOcupado(false)
  }

  return (
    <>
      <h1>Padrón</h1>
      <p>Elegí el Excel con las columnas de siempre: N° LOTE, HILERA, Fte a Calle, Medidor a Calle, N° SOCIO y TITULAR. Si agregás una columna "Lectura anterior", se usa hasta que haya una lectura del mes previo.</p>
      <label className="boton">Elegir Excel<input type="file" accept=".xlsx" onChange={elegir} /></label>
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {hecho && <p className="aviso bueno" role="status">{hecho}</p>}
      {nuevo?.errores.length > 0 && (
        <div className="aviso malo" role="alert">
          <p>Corregí esto en el Excel y volvé a elegirlo:</p>
          <ul>{nuevo.errores.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      {nuevo && !nuevo.errores.length && (
        <>
          <p><strong>{nuevo.medidores.length} medidores</strong>. {nuevo.conAnterior ? 'Trae la lectura anterior.' : 'No trae la lectura anterior.'} Los lotes con 0 en "Medidor a Calle" se cargan como "sin medidor" y no aparecen en la recorrida.</p>
          {nuevo.seVan.length > 0 && <p className="aviso">Estos lotes no están en el Excel y salen de la recorrida (sus lecturas viejas se conservan): {nuevo.seVan.join(', ')}.</p>}
          <button className="principal" onClick={importar} disabled={ocupado || !nuevo.medidores.length}>{ocupado ? 'Importando…' : 'Reemplazar el padrón'}</button>
          <div className="tabla">
            <table>
              <thead><tr><th>Lote</th><th>Hilera</th><th>Fte a Calle</th><th>Medidor a Calle</th><th>Socio</th><th>Titular</th><th className="der">Anterior</th></tr></thead>
              <tbody>
                {nuevo.medidores.map((m) => (
                  <tr key={m.lote}><td>{m.lote}</td><td>{m.hilera}</td><td>{m.frenteCalle}</td><td>{m.medidorCalle}</td><td>{m.socio}</td><td>{m.titular}</td><td className="der">{m.anterior ?? '—'}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {!nuevo && actual.length > 0 && (
        <>
          <h2>Padrón actual</h2>
          <p>{actual.filter((m) => m.enRecorrida).length} lotes en la recorrida y {actual.filter((m) => !m.enRecorrida).length} sin medidor. Si alguno está mal, cambialo con la tilde.</p>
          <div className="tabla">
            <table>
              <thead><tr><th>Lote</th><th>Titular</th><th>Medidor a Calle</th><th>En la recorrida</th></tr></thead>
              <tbody>
                {actual.map((m) => (
                  <tr key={m.lote}>
                    <td>{m.lote}</td><td>{m.titular}</td><td>{m.medidorCalle}</td>
                    <td><label className="tilde"><input type="checkbox" aria-label={`Lote ${m.lote} en la recorrida`} checked={m.enRecorrida} onChange={() => cambiarRecorrida(m)} /></label></td>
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
