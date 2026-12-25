import { useCallback, useEffect, useState } from 'react'
import Login from './components/Login'
import Padron from './pantallas/Padron'
import Recorrida from './pantallas/Recorrida'
import Revision from './pantallas/Revision'
import Usuarios from './pantallas/Usuarios'
import { api, ErrorApi, mensajeDe } from './servicios/api'
import { borrarCopia, guardarCopia, leerCola, leerCopia } from './servicios/almacen'

const SECCIONES = [
  ['recorrida', 'Recorrida'],
  ['revision', 'Revisión'],
  ['padron', 'Padrón'],
  ['usuarios', 'Usuarios'],
]

export default function App() {
  // undefined: todavía no se sabe; null: hay que ingresar
  const [usuario, setUsuario] = useState(undefined)
  const [primerUso, setPrimerUso] = useState(false)
  const [seccion, setSeccion] = useState('recorrida')

  const ingresar = useCallback((nuevo) => {
    guardarCopia('usuario', nuevo)
    setPrimerUso(false)
    setUsuario(nuevo)
  }, [])

  const pedirIngreso = useCallback(() => {
    borrarCopia('usuario')
    setUsuario(null)
  }, [])

  useEffect(() => {
    async function iniciar() {
      // Primero lo guardado, para abrir al instante aunque no haya señal.
      const guardado = await leerCopia('usuario')
      if (guardado) setUsuario(guardado)
      try {
        ingresar((await api.get('/api/yo')).usuario)
      } catch (error) {
        if (error instanceof ErrorApi && error.estado === 401) {
          setPrimerUso(Boolean(error.datos?.primerUso))
          pedirIngreso()
        } else if (!guardado) setUsuario(null)
      }
    }
    iniciar()
  }, [ingresar, pedirIngreso])

  async function salir() {
    const pendientes = (await leerCola(usuario.id)).length
    if (pendientes && !window.confirm(`Hay ${pendientes} cambios sin enviar. Quedan guardados en este celular y se envían cuando ${usuario.nombre} vuelva a ingresar. ¿Salir igual?`)) return
    try {
      await api.post('/api/salir')
      pedirIngreso()
    } catch (error) {
      window.alert(mensajeDe(error))
    }
  }

  if (usuario === undefined) return <p className="centrado tenue">Cargando…</p>
  if (!usuario) return <Login primerUso={primerUso} onIngreso={ingresar} />

  const esAdmin = usuario.rol === 'admin'
  return (
    <>
      <header className="barra">
        <strong>⚡ Medidores</strong>
        <span className="tenue">{usuario.nombre}</span>
        <button className="enlace" onClick={salir}>Salir</button>
      </header>
      {esAdmin && (
        <nav className="solapas">
          {SECCIONES.map(([id, nombre]) => (
            <button key={id} aria-current={seccion === id ? 'page' : undefined} onClick={() => setSeccion(id)}>{nombre}</button>
          ))}
        </nav>
      )}
      <main>
        {seccion === 'recorrida' && <Recorrida key={usuario.id} usuario={usuario} onSinSesion={pedirIngreso} />}
        {esAdmin && seccion === 'revision' && <Revision usuario={usuario} />}
        {esAdmin && seccion === 'padron' && <Padron />}
        {esAdmin && seccion === 'usuarios' && <Usuarios actual={usuario} />}
      </main>
    </>
  )
}
