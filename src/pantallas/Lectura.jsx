import { Camera, CircleCheck, Image, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import Confirmar from '../components/Confirmar'
import { ErrorApi, mensajeDe } from '../servicios/api'
import { diaMesCompleto, diasEntre, fechaHora, nombreMes } from '../servicios/fechas'
import { nombreCalle } from '../servicios/calles'
import { claseConsumo, conMiles, conSigno, estaCorregida, estaRevisada, valorFinal } from '../servicios/valores'
import { prepararFoto } from '../servicios/foto'

const BORRADOR = 'borrador'
const ULTIMO_MOTIVO = 'motivo-sin-foto'
const MOTIVOS = [
  'La foto no sale legible',
  'Falla en celular o cámara',
  'Toma con carga diferida',
  'Informada por otro',
  'Problemas de acceso o en medidor',
]

// El número a medio cargar se guarda, por si el celular cierra la app al abrir la cámara.
function leerBorrador(mes, lote) {
  try {
    const b = JSON.parse(localStorage.getItem(BORRADOR))
    return b?.mes === mes && b.lote === lote ? b.valor : null
  } catch {
    return null
  }
}

export default function Lectura({ mes, medidor, bloqueado = false, onGuardar, onBorrar, onVolver }) {
  const { lote, anterior, lectura, pendiente } = medidor
  const cargada = pendiente ?? lectura
  const [valor, setValor] = useState(() => leerBorrador(mes, lote) ?? String(pendiente ? pendiente.valor : valorFinal(medidor) ?? ''))
  const [foto, setFoto] = useState(null)
  const [preparando, setPreparando] = useState(false)
  const [motivo, setMotivo] = useState(() => localStorage.getItem(ULTIMO_MOTIVO)) // el último elegido en este celular
  const [sinFoto, setSinFoto] = useState(null) // el motivo, ya confirmado
  const [ahora] = useState(Date.now)
  const [observacion, setObservacion] = useState(cargada?.observacion ?? '')
  const [guardando, setGuardando] = useState(false)
  const [confirmarBorrar, setConfirmarBorrar] = useState(false)
  const [escribiendo, setEscribiendo] = useState(false)
  const dialogo = useRef(null)
  const dialogoFoto = useRef(null)
  const ampliada = useRef(null)
  const [error, setError] = useState('')

  const fotoLocal = foto ?? pendiente?.foto
  const url = useMemo(() => fotoLocal && URL.createObjectURL(new Blob([fotoLocal.datos], { type: fotoLocal.tipo })), [fotoLocal])
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  const imagen = url ?? (pendiente?.sinFoto ? null : lectura?.foto)

  const numero = valor === '' ? null : Number(valor)
  const menor = numero !== null && anterior !== null && numero < anterior
  // Mientras se escribe, recién se compara cuando hay tantas cifras como en la anterior: antes daría negativo.
  const comparable = numero !== null && anterior !== null && (!escribiendo || valor.length >= String(anterior).length)
  const consumo = comparable ? numero - anterior : null
  const raro = claseConsumo(consumo)
  const revisada = !pendiente && estaRevisada(medidor) && numero === valorFinal(medidor)
  const faltaFoto = !foto && !cargada // en verde va el botón del paso que sigue: la foto o guardar
  const { anteriorTomadaEn } = medidor
  const dias = anteriorTomadaEn ? diasEntre(anteriorTomadaEn, cargada?.tomadaEn ?? ahora) : null

  function cambiarValor(e) {
    const nuevo = e.target.value.replace(/\D/g, '').slice(0, 8)
    setValor(nuevo)
    localStorage.setItem(BORRADOR, JSON.stringify({ mes, lote, valor: nuevo }))
  }

  // En el celular, la tecla de abajo a la derecha cierra el teclado en lugar de intentar guardar.
  function cerrarTeclado(e) {
    if (e.key !== 'Enter' || !matchMedia('(pointer: coarse)').matches) return
    e.preventDefault()
    e.target.blur()
  }

  async function elegirFoto(e) {
    const archivo = e.target.files[0]
    e.target.value = '' // permite volver a elegir la misma foto
    if (!archivo) return
    setPreparando(true)
    setError('')
    try {
      setFoto(await prepararFoto(archivo))
      setSinFoto(null)
    } catch {
      setError('No se pudo leer la foto. Probá de nuevo o con otra.')
    }
    setPreparando(false)
  }

  function intentarGuardar(e) {
    e.preventDefault()
    if (numero === null) {
      setError('Para guardar falta la lectura actual.')
      return
    }
    setError('')
    if (faltaFoto) dialogoFoto.current.showModal()
    else if (menor) dialogo.current.showModal()
    else guardar()
  }

  function confirmarSinFoto(e) {
    e.preventDefault()
    if (!MOTIVOS.includes(motivo)) return
    localStorage.setItem(ULTIMO_MOTIVO, motivo)
    dialogoFoto.current.close()
    setSinFoto(motivo)
    if (menor) dialogo.current.showModal()
    else guardar(motivo)
  }

  function confirmarMenor(e) {
    e.preventDefault()
    if (!observacion.trim()) return
    dialogo.current.close()
    guardar()
  }

  async function borrar() {
    setConfirmarBorrar(false)
    try {
      await onBorrar()
      localStorage.removeItem(BORRADOR)
    } catch (err) {
      setError(mensajeDe(err))
    }
  }

  async function guardar(motivoSinFoto = sinFoto) {
    setGuardando(true)
    setError('')
    try {
      await onGuardar({ valor: numero, foto, sinFoto: foto ? null : motivoSinFoto, observacion: menor ? observacion.trim() : null })
      localStorage.removeItem(BORRADOR)
    } catch (err) {
      console.error(err)
      setError(err instanceof ErrorApi || err.name === 'TimeoutError' || err instanceof TypeError
        ? mensajeDe(err)
        : 'No se pudo guardar en el celular. Fijate si tiene espacio libre y probá de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <div className="lectura">
      <form onSubmit={intentarGuardar} noValidate>
        <button type="button" className="enlace" onClick={onVolver}>← Volver a la lista</button>
        <div className="cabecera">
          <h1><small>Lote</small> {lote}</h1>
          <div>
            <p className="nombre">{medidor.titular}</p>
            <p className="tenue">{nombreCalle(medidor.calle)}</p>
          </div>
        </div>
        {bloqueado && <p className="aviso">{nombreMes(mes)} es sólo para ver.</p>}

        <div className={`cuadro ${Math.max(valor.length, String(anterior ?? '').length) > 5 ? 'largo' : ''}`}>
          <h2>{nombreMes(mes)}</h2>
          <span><span className="junto">Lectura anterior</span>{anteriorTomadaEn && <small> ({diaMesCompleto(anteriorTomadaEn)})</small>}</span>
          <span className={anterior === null ? 'tenue' : 'numero anterior'}>{anterior ?? 'sin datos'}</span>
          <label htmlFor="actual">Lectura actual</label>
          <input id="actual" className="numero" inputMode="numeric" enterKeyHint="done" autoComplete="off" value={valor} onChange={cambiarValor} onKeyDown={cerrarTeclado} onFocus={() => setEscribiendo(true)} onBlur={() => setEscribiendo(false)} disabled={bloqueado} />
          <span className="total">Consumo{dias !== null && <small> ({dias} {dias === 1 ? 'día' : 'días'})</small>}</span>
          <output htmlFor="actual" className={`total ${consumo === null ? 'tenue' : raro}`}>{consumo === null ? '—' : `${conSigno(consumo)} kWh`}</output>
        </div>
        {revisada && <p className="aviso bueno atencion"><CircleCheck size={20} /> Revisada por {lectura.revisadaEn ? `${lectura.revisadaPor} el ${fechaHora(lectura.revisadaEn)}` : 'la administración'}</p>}
        {raro && !revisada && !bloqueado && <p className="aviso atencion"><TriangleAlert size={20} /> Revisar los valores de lecturas cargados</p>}

        {pendiente && <p className="aviso">Guardada en este celular, sin enviar.</p>}
        {!pendiente && estaCorregida(medidor) && <p className="aviso">Se cargó <s>{conMiles(lectura.valor)}</s> y la administración lo corrigió en su planilla: <strong>{conMiles(valorFinal(medidor))}</strong></p>}
        {lectura && <p className="tenue">Cargada por {lectura.por} el {fechaHora(lectura.tomadaEn)}{lectura.corregidaEn && `. Corregida por ${lectura.corregidaPor} el ${fechaHora(lectura.corregidaEn)}`}</p>}
        {cargada?.observacion && <p className="tenue">Observación: {cargada.observacion}</p>}

        {bloqueado && imagen && <img src={imagen} alt={`Medidor del lote ${lote}`} />}
        {!imagen && !pendiente && lectura?.fotoEliminada && <p className="tenue">La foto de este período se eliminó.</p>}
        {!imagen && cargada?.sinFoto && <p className="tenue">Sin foto: {cargada.sinFoto}</p>}
        {!bloqueado && (
          <>
            <div className="foto">
              {imagen && <button type="button" className="miniatura" aria-label="Ver la foto grande" onClick={() => ampliada.current.showModal()}><img src={imagen} alt={`Medidor del lote ${lote}`} /></button>}
              {/* Con "capture" el celular abre directo la cámara y no deja elegir una foto guardada: por eso son dos. */}
              <div className={`elegir ${imagen ? 'apilados' : ''}`}>
                <label className={`boton ${preparando ? 'inactivo' : ''}`}>
                  <span><Image size={20} /> {imagen ? 'Adjuntar otra' : 'Adjuntar'}</span>
                  <input type="file" accept="image/*" onChange={elegirFoto} disabled={preparando} />
                </label>
                <label className={`boton ${faltaFoto ? 'principal' : ''} ${preparando ? 'inactivo' : ''}`}>
                  <span><Camera size={20} /> {preparando ? 'Preparando…' : imagen ? 'Sacar otra' : 'Sacar foto'}</span>
                  <input type="file" accept="image/*" capture="environment" onChange={elegirFoto} disabled={preparando} />
                </label>
              </div>
            </div>
            {error && <p className="aviso malo" role="alert">{error}</p>}
            {/* Sin esto, al tocarlo el número pierde el foco, aparece el aviso de revisar, el botón baja y el toque cae afuera. */}
            <button className={faltaFoto ? '' : 'principal'} disabled={preparando || guardando} onMouseDown={(e) => e.preventDefault()}>{guardando ? 'Guardando…' : 'Guardar lectura'}</button>
            {cargada && <button type="button" className="borrar" onClick={() => setConfirmarBorrar(true)} disabled={guardando}>Borrar lectura</button>}
          </>
        )}
      </form>

      {confirmarBorrar && (
        <Confirmar titulo={`¿Borrar la lectura del lote ${lote}?`} aceptar="Borrar lectura" peligro onAceptar={borrar} onCancelar={() => setConfirmarBorrar(false)}>
          <p>Se borran el número y la foto del período {nombreMes(mes)}.</p>
        </Confirmar>
      )}
      {imagen && (
        <dialog ref={ampliada} className="tranquilo ampliada" aria-label={`Foto del lote ${lote}`} onClick={() => ampliada.current.close()}>
          <img src={imagen} alt={`Medidor del lote ${lote}`} />
          <button type="button">Cerrar</button>
        </dialog>
      )}
      <dialog ref={dialogoFoto} className="tranquilo" aria-labelledby="titulo-sin-foto">
        <form onSubmit={confirmarSinFoto}>
          <h2 id="titulo-sin-foto">¿Por qué no hay foto?</h2>
          <div className="motivos" role="radiogroup" aria-labelledby="titulo-sin-foto">
            {MOTIVOS.map((m) => (
              <label key={m}><input type="radio" name="motivo" checked={motivo === m} onChange={() => setMotivo(m)} /> {m}</label>
            ))}
          </div>
          <div className="fila">
            <button type="button" onClick={() => dialogoFoto.current.close()}>Cancelar</button>
            <button className="principal" disabled={!MOTIVOS.includes(motivo)}>Guardar sin foto</button>
          </div>
        </form>
      </dialog>
      <dialog ref={dialogo} className="menor" aria-labelledby="titulo-menor">
        <form onSubmit={confirmarMenor}>
          <h2 id="titulo-menor">El número es menor que el anterior</h2>
          <p className="comparar"><span>Anterior: <strong>{conMiles(anterior)}</strong></span> <span>Nuevo: <strong>{conMiles(numero)}</strong></span></p>
          <label>
            Informá los motivos a la administración
            <textarea rows={2} maxLength={80} value={observacion} onChange={(e) => setObservacion(e.target.value)} placeholder="Ej.: cambiaron el medidor" required />
          </label>
          <div className="fila">
            <button type="button" onClick={() => dialogo.current.close()}>Volver y corregir</button>
            <button className="peligro">Guardar igual</button>
          </div>
        </form>
      </dialog>
    </div>
  )
}
