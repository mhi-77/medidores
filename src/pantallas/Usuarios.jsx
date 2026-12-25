import { useCallback, useEffect, useState } from 'react'
import { api, mensajeDe } from '../servicios/api'

export default function Usuarios({ actual }) {
  const [usuarios, setUsuarios] = useState([])
  const [cambiando, setCambiando] = useState(null)
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState('')

  const cargar = useCallback(async () => {
    try {
      setUsuarios((await api.get('/api/usuarios')).usuarios)
    } catch (err) {
      setError(mensajeDe(err))
    }
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sólo cambia el estado cuando responde el servidor
    cargar()
  }, [cargar])

  async function hacer(accion, mensaje) {
    setError('')
    setHecho('')
    try {
      await accion()
      setHecho(mensaje)
      await cargar()
      return true
    } catch (err) {
      setError(mensajeDe(err))
      return false
    }
  }

  async function crear(e) {
    e.preventDefault()
    const form = e.target
    const datos = Object.fromEntries(new FormData(form))
    if (await hacer(() => api.post('/api/usuarios', datos), `Usuario ${datos.usuario} creado.`)) form.reset()
  }

  async function cambiarClave(e) {
    e.preventDefault()
    const { clave } = Object.fromEntries(new FormData(e.target))
    if (await hacer(() => api.patch(`/api/usuarios/${cambiando}`, { clave }), 'Contraseña cambiada.')) setCambiando(null)
  }

  return (
    <>
      <h1>Usuarios</h1>
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {hecho && <p className="aviso bueno" role="status">{hecho}</p>}
      <ul className="usuarios">
        {usuarios.map((u) => (
          <li key={u.id}>
            <div><strong>{u.nombre}</strong> <span className="tenue">{u.usuario} · {u.rol === 'admin' ? 'Administración' : 'Toma lecturas'}{!u.activo && ' · Sin acceso'}</span></div>
            <div className="fila">
              <button onClick={() => setCambiando(cambiando === u.id ? null : u.id)}>Cambiar contraseña</button>
              {u.id !== actual.id && (
                <button onClick={() => hacer(() => api.patch(`/api/usuarios/${u.id}`, { activo: !u.activo }), u.activo ? 'Se le quitó el acceso.' : 'Ya puede volver a entrar.')}>
                  {u.activo ? 'Quitar acceso' : 'Devolver acceso'}
                </button>
              )}
            </div>
            {cambiando === u.id && (
              <form className="fila" onSubmit={cambiarClave}>
                <input name="clave" type="password" autoComplete="new-password" minLength={6} placeholder="Contraseña nueva" aria-label="Contraseña nueva" required />
                <button className="principal">Guardar</button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <h2>Agregar usuario</h2>
      <form onSubmit={crear}>
        <label>Nombre<input name="nombre" autoComplete="off" required /></label>
        <label>Usuario<input name="usuario" autoComplete="off" autoCapitalize="none" required /></label>
        <label>Contraseña (6 caracteres o más)<input name="clave" type="password" autoComplete="new-password" minLength={6} required /></label>
        <label>Tipo<select name="rol"><option value="lector">Toma lecturas</option><option value="admin">Administración</option></select></label>
        <button className="principal">Agregar</button>
      </form>
    </>
  )
}
