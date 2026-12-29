import { TriangleAlert } from 'lucide-react'
import { CALLES, nombreCalle } from '../servicios/calles'
import { conMiles } from '../servicios/valores'

function Grupo({ titulo, tipo, lista, nota, vacio }) {
  if (!lista.length && !vacio) return null
  return (
    <details className={`grupo ${tipo ?? ''}`} open={tipo !== undefined}>
      <summary>{titulo}: {lista.length}</summary>
      {lista.length > 0
        ? <ul>{lista.map((m) => <li key={m.lote}><strong>{m.lote}</strong><span>{m.titular || 'sin titular'}<small>{nota(m)}</small></span></li>)}</ul>
        : <p className="tenue">Ninguno</p>}
    </details>
  )
}

const conSocio = (m) => `${m.titular || 'sin titular'} (socio ${m.socio || '—'})`

// Lo que va a pasar al importar. `cambios` es null si todavía no había un padrón.
export default function ResumenImportacion({ nuevo, cambios }) {
  const { medidores, previa } = nuevo
  const enRecorrida = medidores.filter((m) => m.enRecorrida)
  // Con 0 y con lectura el mes previo: puede faltarle la calle en el Excel.
  const dudoso = (m) => !m.enRecorrida && m.anterior !== null
  const salen = cambios?.salen ?? []
  const yaListados = new Set(salen.map((m) => m.lote))
  const dudosos = medidores.filter((m) => dudoso(m) && !yaListados.has(m.lote))
  const aviso = <><TriangleAlert size={14} /> tiene lectura en {previa}</>

  const porQueSale = (m) => (
    <>
      {m.baja ? 'Ya no está en la nueva tabla' : m.previo.recorridaManual ? `Agregado a ${nombreCalle(m.previo.calle)} en la recorrida anterior` : 'Sin medidor en la nueva tabla'}
      {m.baja && m.previo.lectura && <span className="espera"> · <TriangleAlert size={14} /> ya tiene lectura: sigue a la vista</span>}
      {dudoso(m) && <span className="espera"> · {aviso}</span>}
    </>
  )

  return (
    <>
      <h2>La recorrida va a tener {enRecorrida.length} lotes</h2>
      <p>{CALLES.map(([numero, nombre]) => `Calle ${numero} (${nombre}): ${enRecorrida.filter((m) => m.medidorCalle === numero).length}`).join(' · ')}</p>
      {cambios && (
        <div className="mitades">
          <Grupo titulo="Entran" tipo="entran" lista={cambios.entran} vacio nota={(m) => `${nombreCalle(m.medidorCalle)}${m.previo ? '' : ' · lote nuevo'}`} />
          <Grupo titulo="Salen" tipo="salen" lista={salen} vacio nota={porQueSale} />
        </div>
      )}
      {(salen.some((m) => !m.baja) || dudosos.length > 0) && <p className="aviso">¿Alguno de los que quedan afuera tiene medidor? Cancelá, registrá la calle en el Excel de cobros y volvé a pegar o subir la tabla.</p>}
      <Grupo titulo={`Quedan afuera, pero tienen lectura en ${previa}`} lista={dudosos} nota={() => 'Sin medidor en la nueva tabla'} />
      <Grupo titulo={`En la recorrida, sin lectura en ${previa}`} lista={enRecorrida.filter((m) => m.anterior === null)} nota={(m) => nombreCalle(m.medidorCalle)} />
      {cambios && (
        <>
          <Grupo titulo="Cambian de calle" lista={cambios.calles} nota={(m) => `${nombreCalle(m.previo.calle)} → ${nombreCalle(m.medidorCalle)}`} />
          <Grupo titulo="Cambian de titular o socio" lista={cambios.titulares} nota={(m) => `${conSocio(m.previo)} → ${conSocio(m)}`} />
          <Grupo titulo={`Lecturas de ${previa} corregidas`} lista={cambios.estados} nota={(m) => `${conMiles(m.previo.anterior) ?? '—'} → ${conMiles(m.anterior)}`} />
          <Grupo titulo="Lotes nuevos sin medidor" lista={cambios.altas} nota={() => ''} />
          <Grupo titulo="Lotes sin medidor que ya no están en la nueva tabla" lista={cambios.bajas} nota={() => ''} />
        </>
      )}
    </>
  )
}
