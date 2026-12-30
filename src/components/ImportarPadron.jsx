import { useMemo, useState } from 'react'
import { leerFilas } from '../servicios/excel'
import { nombreMes, restarMeses } from '../servicios/fechas'
import { columnaDe, compararPadron, interpretarPadron, separarCeldas } from '../servicios/padron'
import Confirmar from './Confirmar'
import ResumenImportacion from './ResumenImportacion'

const lista = new Intl.ListFormat('es')
const nombrar = (lotes) => lista.format(lotes.length > 12 ? [...lotes.slice(0, 10), `${lotes.length - 10} más`] : lotes)

// Pegar la tabla del Excel de cobros y ver qué cambia antes de importar. `actual` es el padrón
// que ya está en la app; null mientras se carga.
export default function ImportarPadron({ mes, habilitado, actual, ocupado, onImportar }) {
  const [filas, setFilas] = useState(null)
  const [error, setError] = useState('')
  const [avisar, setAvisar] = useState(false)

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

  // En el Excel de cobros las filas son siempre las mismas: si falta un lote, casi seguro se copió
  // una parte o con un filtro puesto, y "Copiar lecturas" después pegaría corrido.
  const vienen = new Set(nuevo?.medidores.map((m) => m.lote))
  const faltan = cambios ? actual.filter((m) => !vienen.has(m.lote)).map((m) => m.lote) : []
  const importar = () => { setAvisar(false); onImportar(nuevo.medidores) }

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
            <button className="principal" onClick={() => (faltan.length ? setAvisar(true) : importar())} disabled={ocupado || !nuevo.medidores.length}>{ocupado ? 'Importando…' : habilitado ? 'Confirmar e importar' : `Importar y habilitar ${nombreMes(mes)}`}</button>
            <button onClick={() => setFilas(null)} disabled={ocupado}>Cancelar</button>
          </div>
        </section>
      )}
      {avisar && (
        <Confirmar titulo={faltan.length === 1 ? 'Falta 1 lote en la tabla' : `Faltan ${faltan.length} lotes en la tabla`} aceptar="Importar igual" peligro onAceptar={importar} onCancelar={() => setAvisar(false)}>
          <p>Se {faltan.length === 1 ? 'va a eliminar del padrón el lote' : 'van a eliminar del padrón los lotes'} <strong>{nombrar(faltan)}</strong>. Sus lecturas no se borran.</p>
          <p>Si no es lo que querés, cancelá y volvé a copiar la tabla completa, sin filtros.</p>
        </Confirmar>
      )}
    </div>
  )
}
