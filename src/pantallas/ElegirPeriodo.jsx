import { useState } from 'react'
import { api, mensajeDe } from '../servicios/api'
import { mesActual, nombreMes, restarMeses } from '../servicios/fechas'

export default function ElegirPeriodo({ onPeriodos, onCancelar }) {
  const [mes, setMes] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  async function habilitar(e) {
    e.preventDefault()
    setOcupado(true)
    setError('')
    try {
      onPeriodos((await api.put('/api/periodo', { mes })).periodos)
      onCancelar?.()
    } catch (err) {
      setError(mensajeDe(err))
      setOcupado(false)
    }
  }

  return (
    <form onSubmit={habilitar}>
      <h1>Período a cargar</h1>
      <p>Elegí el período cuyos consumos se van a cobrar, aunque la recorrida se haga en otro mes. Se elige una sola vez: los siguientes se habilitan al importar el padrón.</p>
      <label>
        Período
        <select value={mes} onChange={(e) => setMes(e.target.value)} required>
          <option value="">Elegir…</option>
          {Array.from({ length: 8 }, (_, i) => restarMeses(mesActual(), i - 1)).map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
        </select>
      </label>
      {error && <p className="aviso malo" role="alert">{error}</p>}
      <button className="principal" disabled={ocupado || !mes}>Habilitar</button>
      {onCancelar && <button type="button" onClick={onCancelar}>Cancelar</button>}
    </form>
  )
}
