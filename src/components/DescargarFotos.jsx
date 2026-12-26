import { FolderDown } from 'lucide-react'
import { useState } from 'react'
import { api, mensajeDe } from '../servicios/api'
import { nombreMes } from '../servicios/fechas'
import { descargarFotos } from '../servicios/zip'

export default function DescargarFotos({ mes, cantidad }) {
  const [avance, setAvance] = useState('')
  const [resultado, setResultado] = useState(null)

  async function descargar() {
    setResultado(null)
    setAvance('Preparando…')
    try {
      const { medidores } = await api.planilla(mes)
      const faltan = await descargarFotos(mes, medidores, (listas, total) => setAvance(`Bajando ${listas} de ${total}…`))
      setResultado(faltan.length
        ? { malo: true, texto: `El zip se descargó, pero no se encontró la foto de estos lotes: ${faltan.join(', ')}.` }
        : { texto: `Listo: se descargó fotos-${mes}.zip.` })
    } catch (err) {
      setResultado({ malo: true, texto: `No se descargó el zip. ${mensajeDe(err)}` })
    }
    setAvance('')
  }

  return (
    <>
      <button type="button" onClick={descargar} disabled={Boolean(avance)}><FolderDown size={18} /> {avance || `Descargar las fotos de ${nombreMes(mes)} (${cantidad})`}</button>
      {resultado && <p className={`aviso ${resultado.malo ? 'malo' : 'bueno'}`} role="status">{resultado.texto}</p>}
    </>
  )
}
