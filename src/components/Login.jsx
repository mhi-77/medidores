import { useState } from 'react'
import { api, mensajeDe } from '../servicios/api'

export default function Login({ primerUso, onIngreso }) {
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function enviar(e) {
    e.preventDefault()
    setEnviando(true)
    setError('')
    try {
      const datos = Object.fromEntries(new FormData(e.target))
      onIngreso((await api.post(primerUso ? '/api/primer-uso' : '/api/entrar', datos)).usuario)
    } catch (err) {
      setError(mensajeDe(err))
      setEnviando(false)
    }
  }

  return (
    <main className="ingreso">
      <div className="logo">⚡</div>
      <h1>Lectura de Medidores</h1>
      {primerUso && <p className="tenue">Primer uso: creá el usuario de administración.</p>}
      <form onSubmit={enviar}>
        {primerUso && <label>Código inicial<input name="codigo" type="password" autoComplete="off" required /></label>}
        {primerUso && <label>Tu nombre<input name="nombre" autoComplete="name" required /></label>}
        <label>Usuario<input name="usuario" autoComplete="username" autoCapitalize="none" required /></label>
        <label>
          Contraseña
          <input name="clave" type="password" autoComplete={primerUso ? 'new-password' : 'current-password'} minLength={primerUso ? 6 : undefined} required />
        </label>
        {error && <p className="aviso malo" role="alert">{error}</p>}
        <button className="principal" disabled={enviando}>{enviando ? 'Ingresando…' : primerUso ? 'Crear y entrar' : 'Entrar'}</button>
      </form>
    </main>
  )
}
