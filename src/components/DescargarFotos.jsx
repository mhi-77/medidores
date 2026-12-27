import { FolderDown } from 'lucide-react'
import { useState } from 'react'
import { api, mensajeDe } from '../servicios/api'
import { nombreMes } from '../servicios/fechas'
import { fotoDe } from '../servicios/valores'
import { descargarFotos } from '../servicios/zip'

// Con `onResultado`, el resultado lo muestra quien lo usa; si no, va debajo del botón.
export default function DescargarFotos({ mes, cantidad, corto = false, className, onResultado }) {
  const [avance, setAvance] = useState('')
  const [resultado, setResultado] = useState(null)

  async function descargar() {
    setResultado(null)
    setAvance('Preparando…')
    let final
    try {
      const { medidores } = await api.planilla(mes)
      const faltan = await descargarFotos(mes, medidores, (listas, total) => setAvance(`Bajando ${listas} de ${total}…`))
      final = faltan.length
        ? { malo: true, texto: `El zip se descargó, pero no se encontró la foto de estos lotes: ${faltan.join(', ')}.` }
        : { texto: `Listo: se descargó fotos-${mes}.zip.` }
      try {
        await api.registrarDescarga(mes, medidores.filter((m) => fotoDe(m) && !faltan.includes(m.lote)))
      } catch {
        final = { malo: true, texto: `${final.texto} No se pudo registrar la descarga: va a seguir figurando pendiente.` }
      }
    } catch (err) {
      final = { malo: true, texto: `No se descargó el zip. ${mensajeDe(err)}` }
    }
    setAvance('')
    if (onResultado) onResultado(final)
    else setResultado(final)
  }

  return (
    <>
      <button type="button" className={className} aria-label={corto && !avance ? `Fotos de ${nombreMes(mes)}` : undefined} onClick={descargar} disabled={Boolean(avance)}>
        <FolderDown size={18} /> {avance || (corto ? 'Fotos' : `Descargar las fotos de ${nombreMes(mes)} (${cantidad})`)}
      </button>
      {resultado && <p className={`aviso ${resultado.malo ? 'malo' : 'bueno'}`} role="status">{resultado.texto}</p>}
    </>
  )
}
