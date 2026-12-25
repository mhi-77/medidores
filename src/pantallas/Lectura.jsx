import { useEffect, useMemo, useState } from 'react'
import { fechaHora, nombreMes } from '../servicios/fechas'
import { prepararFoto } from '../servicios/foto'

const BORRADOR = 'borrador'

// El número a medio cargar se guarda, por si el celular cierra la app al abrir la cámara.
function leerBorrador(mes, lote) {
  try {
    const b = JSON.parse(localStorage.getItem(BORRADOR))
    return b?.mes === mes && b.lote === lote ? b.valor : null
  } catch {
    return null
  }
}

export default function Lectura({ mes, medidor, bloqueado, onGuardar, onVolver }) {
  const { lote, anterior, lectura, pendiente } = medidor
  const cargada = pendiente ?? lectura
  const [valor, setValor] = useState(() => leerBorrador(mes, lote) ?? String(cargada?.valor ?? ''))
  const [foto, setFoto] = useState(null)
  const [preparando, setPreparando] = useState(false)
  const [sinFoto, setSinFoto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const fotoLocal = foto ?? pendiente?.foto
  const url = useMemo(() => fotoLocal && URL.createObjectURL(new Blob([fotoLocal.datos], { type: fotoLocal.tipo })), [fotoLocal])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const imagen = url ?? (pendiente?.sinFoto ? null : lectura?.foto)

  const numero = valor === '' ? null : Number(valor)
  const menor = numero !== null && anterior !== null && numero < anterior
  const respaldo = sinFoto ? motivo.trim() : foto || cargada
  const listo = numero !== null && respaldo && !preparando && !guardando

  function cambiarValor(e) {
    const nuevo = e.target.value.replace(/\D/g, '').slice(0, 8)
    setValor(nuevo)
    localStorage.setItem(BORRADOR, JSON.stringify({ mes, lote, valor: nuevo }))
  }

  async function elegirFoto(e) {
    const archivo = e.target.files[0]
    e.target.value = '' // permite volver a elegir la misma foto
    if (!archivo) return
    setPreparando(true)
    setError('')
    try {
      setFoto(await prepararFoto(archivo))
      setSinFoto(false)
    } catch {
      setError('No se pudo leer la foto. Probá sacarla de nuevo.')
    }
    setPreparando(false)
  }

  async function guardar(e) {
    e.preventDefault()
    setGuardando(true)
    setError('')
    try {
      await onGuardar({ valor: numero, foto: sinFoto ? null : foto, sinFoto: sinFoto ? motivo.trim() : null })
      localStorage.removeItem(BORRADOR)
    } catch (err) {
      console.error(err)
      setError('No se pudo guardar en el celular. Fijate si tiene espacio libre y probá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <form className="lectura" onSubmit={guardar}>
      <button type="button" className="enlace" onClick={onVolver}>← Volver a la lista</button>
      <h1>Lote {lote}</h1>
      <p>{medidor.titular}</p>
      <p className="tenue">{nombreMes(mes)} · Hilera {medidor.hilera || '—'}</p>
      <p className="tenue">Lectura anterior: <strong>{anterior ?? 'sin datos'}</strong></p>
      {lectura && <p className="tenue">Cargada por {lectura.por} el {fechaHora(lectura.tomadaEn)}</p>}
      {pendiente && <p className="aviso">Guardada en este celular, sin enviar.</p>}

      <label>
        Número del medidor
        <input className="numero" inputMode="numeric" autoComplete="off" value={valor} onChange={cambiarValor} disabled={bloqueado} />
      </label>
      {menor && <p className="aviso">Es menor que la lectura anterior ({anterior}). Revisá el número. Si está bien, guardalo igual y la administración lo va a revisar.</p>}

      {imagen && !sinFoto && <img src={imagen} alt={`Medidor del lote ${lote}`} />}
      {!imagen && cargada?.sinFoto && !sinFoto && <p className="tenue">Sin foto: {cargada.sinFoto}</p>}
      {!bloqueado && (
        <>
          <label className={`boton ${preparando ? 'inactivo' : ''}`}>
            {preparando ? 'Preparando la foto…' : imagen ? '📷 Cambiar la foto' : '📷 Sacar la foto'}
            <input type="file" accept="image/*" capture="environment" onChange={elegirFoto} disabled={preparando} />
          </label>
          <label className="tilde">
            <input type="checkbox" checked={sinFoto} onChange={(e) => setSinFoto(e.target.checked)} />
            No pude sacar la foto
          </label>
          {sinFoto && <label>Motivo<input value={motivo} maxLength={120} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: tapa trabada" /></label>}
          {error && <p className="aviso malo" role="alert">{error}</p>}
          <button className="principal" disabled={!listo}>{guardando ? 'Guardando…' : menor ? 'Guardar igual' : 'Guardar lectura'}</button>
        </>
      )}
    </form>
  )
}
