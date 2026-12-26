import { useCallback, useEffect, useRef, useState } from 'react'
import { KeyRound, UserCheck, UserPlus, UserX } from 'lucide-react'
import { api, mensajeDe } from '../servicios/api'

const GRUPOS = [['admin', 'Administración'], ['lector', 'Toma lecturas']]

function ConfirmarAcceso({ usuario, onAceptar, onCancelar }) {
  const dialogo = useRef(null)
  useEffect(() => { dialogo.current.showModal() }, [])
  const { nombre, activo } = usuario

  return (
    <dialog ref={dialogo} className={activo ? '' : 'tranquilo'} aria-labelledby="titulo-acceso" onClose={onCancelar}>
      <div className="previa">
        <h2 id="titulo-acceso">{activo ? `¿Quitarle el acceso a ${nombre}?` : `¿Devolverle el acceso a ${nombre}?`}</h2>
        <p>{activo ? 'No va a poder entrar hasta que se lo devuelvas. Sus lecturas se conservan.' : 'Va a poder entrar con la contraseña que tenía.'}</p>
        <div className="fila">
          <button onClick={onCancelar}>Cancelar</button>
          <button className={activo ? 'peligro' : 'principal'} onClick={onAceptar}>{activo ? 'Quitar acceso' : 'Devolver acceso'}</button>
        </div>
      </div>
    </dialog>
  )
}

export default function Usuarios({ actual }) {
  const [usuarios, setUsuarios] = useState([])
  const [cambiando, setCambiando] = useState(null)
  const [confirmar, setConfirmar] = useState(null)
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

  async function cambiarAcceso() {
    const { id, activo } = confirmar
    setConfirmar(null)
    await hacer(() => api.patch(`/api/usuarios/${id}`, { activo: !activo }), activo ? 'Se le quitó el acceso.' : 'Ya puede volver a entrar.')
  }

  return (
    <>
      <h1>Usuarios</h1>
      {error && <p className="aviso malo" role="alert">{error}</p>}
      {hecho && <p className="aviso bueno" role="status">{hecho}</p>}
      <div className="mitades">
        {GRUPOS.map(([rol, titulo]) => (
          <section key={rol}>
            <h2>{titulo}</h2>
            <ul className="usuarios">
              {usuarios.filter((u) => u.rol === rol).map((u) => (
                <li key={u.id}>
                  <div><strong>{u.nombre}</strong> <span className="tenue">{u.usuario}{u.superusuario && ' · Superusuario'}{!u.activo && ' · Sin acceso'}</span></div>
                  <div className="fila">
                    <button disabled={u.superusuario && u.id !== actual.id} onClick={() => setCambiando(cambiando === u.id ? null : u.id)}><KeyRound size={18} /> Cambiar contraseña</button>
                    <button className={u.activo ? 'quitar' : 'devolver'} disabled={u.superusuario || u.id === actual.id} onClick={() => setConfirmar(u)}>{u.activo ? <UserX size={18} /> : <UserCheck size={18} />} {u.activo ? 'Quitar acceso' : 'Devolver acceso'}</button>
                  </div>
                  {cambiando === u.id && (
                    <form className="fila" onSubmit={cambiarClave}>
                      <input name="clave" type="password" autoComplete="new-password" minLength={6} placeholder="Contraseña nueva" aria-label="Contraseña nueva" required />
                      <button className="principal">Guardar</button>
                      <button type="button" onClick={() => setCambiando(null)}>Cancelar</button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {confirmar && <ConfirmarAcceso usuario={confirmar} onAceptar={cambiarAcceso} onCancelar={() => setConfirmar(null)} />}
      <h2>Agregar usuario</h2>
      <form onSubmit={crear}>
        <div className="mitades juntas">
          <label>Nombre<input name="nombre" autoComplete="off" required /></label>
          <label>Tipo<select name="rol"><option value="lector">Toma lecturas</option><option value="admin">Administración</option></select></label>
          <label>Usuario<input name="usuario" autoComplete="off" autoCapitalize="none" required /></label>
          <label>Contraseña<input name="clave" type="password" autoComplete="new-password" minLength={6} placeholder="6 caracteres o más" required /></label>
        </div>
        <button className="principal"><UserPlus size={18} /> Agregar</button>
      </form>
    </>
  )
}
