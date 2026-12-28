import { useMemo, useState } from 'react'
import { leerFilas } from '../servicios/excel'
import { nombreMes, restarMeses } from '../servicios/fechas'
import { columnaDe, compararPadron, interpretarPadron, separarCeldas } from '../servicios/padron'
import ResumenImportacion from './ResumenImportacion'

// Pegar la tabla del Excel de cobros y ver qué cambia antes de importar. `actual` es el padrón
// que ya está en la app; null mientras se carga.
export default function ImportarPadron({ mes, habilitado, actual, ocupado, onImportar }) {
  const [filas, setFilas] = useState(null)
  const [error, setError] = useState('')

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
      setFilas(null)
      setError('No se pudo leer el archivo. Tiene que ser un Excel .xlsx.')
    }
  }

  return (
    <div className="cajon">
      <p>En la pestaña lotes_ESTADO del Excel de cobros, seleccioná la tabla completa de estados cargados, desde la fila de títulos hasta el último lote y todas las columnas hasta DIC. Copiala y pegala acá. La lectura anterior sale de la columna {columnaDe(restarMeses(mes, 1))}.</p>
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
            <button className="principal" onClick={() => onImportar(nuevo.medidores)} disabled={ocupado || !nuevo.medidores.length}>{ocupado ? 'Importando…' : habilitado ? 'Confirmar e importar' : `Importar y habilitar ${nombreMes(mes)}`}</button>
            <button onClick={() => setFilas(null)} disabled={ocupado}>Cancelar</button>
          </div>
        </section>
      )}
    </div>
  )
}
