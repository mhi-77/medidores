import { CalendarDays, ClipboardList, ListChecks, LogOut, TableProperties, Users } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import Confirmar from './components/Confirmar'
import Creditos from './components/Creditos'
import Login from './components/Login'
import ElegirPeriodo from './pantallas/ElegirPeriodo'
import Padron from './pantallas/Padron'
import Periodo from './pantallas/Periodo'
import Recorrida from './pantallas/Recorrida'
import Revision from './pantallas/Revision'
import Usuarios from './pantallas/Usuarios'
import { proximoPeriodo } from './servicios/fechas'
import { api, ErrorApi, mensajeDe } from './servicios/api'
import { borrarCopia, guardarCopia, leerCola, leerCopia } from './servicios/almacen'

const SECCIONES = [
  ['periodo', 'Período', CalendarDays],
  ['revision', 'Revisión', ListChecks],
  ['padron', 'Padrón', TableProperties],
  ['usuarios', 'Usuarios', Users],
  ['recorrida', 'Recorrida', ClipboardList], // va aparte: no es una tarea de la administración
]

// Hay un lote abierto (el celular puede recargar la página al volver de la cámara) o lecturas
// sin enviar, que sólo salen desde Recorrida.
const estaRecorriendo = async (usuario) => window.location.hash.startsWith('#/') || (await leerCola(usuario.id)).length > 0

export default function App() {
  // undefined: todavía no se sabe; null: hay que ingresar
  const [usuario, setUsuario] = useState(undefined)
  // { habilitado, cerrados }: qué período se carga y cuáles ya se cerraron
  const [periodos, setPeriodos] = useState(null)
  const [primerUso, setPrimerUso] = useState(false)
  const [seccion, setSeccion] = useState(null) // sólo administración; null: todavía no se sabe cuál abrir
  const [creditos, setCreditos] = useState(false)
  const [alSalir, setAlSalir] = useState(null) // ventana abierta: { sinEnviar } o { error }

  // Queda guardado: sin señal se usa el último período que se conoció.
  const actualizarPeriodos = useCallback((nuevos) => {
    guardarCopia('periodos', nuevos)
    setPeriodos(nuevos)
  }, [])

  // Al ingresar, la administración empieza por lo que toca: importar el padrón si no hay un
  // período habilitado o, si lo hay, revisar cómo viene. Si ya eligió una solapa, queda ésa.
  const abrirPrimera = useCallback(async (datos) => {
    const primera = await estaRecorriendo(datos.usuario) ? 'recorrida' : datos.periodos?.habilitado ? 'revision' : 'periodo'
    setSeccion((elegida) => elegida ?? primera)
  }, [])

  const ingresar = useCallback((datos) => {
    guardarCopia('usuario', datos.usuario)
    actualizarPeriodos(datos.periodos)
    setPrimerUso(false)
    setUsuario(datos.usuario)
    abrirPrimera(datos)
  }, [actualizarPeriodos, abrirPrimera])

  const pedirIngreso = useCallback(() => {
    borrarCopia('usuario')
    setUsuario(null)
    setSeccion(null)
  }, [])

  useEffect(() => {
    async function iniciar() {
      // Primero lo guardado, para abrir al instante aunque no haya señal.
      const [guardado, periodosGuardados] = await Promise.all([leerCopia('usuario'), leerCopia('periodos')])
      if (periodosGuardados) setPeriodos(periodosGuardados)
      if (guardado) {
        setUsuario(guardado)
        if (await estaRecorriendo(guardado)) setSeccion((elegida) => elegida ?? 'recorrida')
      }
      try {
        ingresar(await api.get('/api/yo'))
      } catch (error) {
        if (error instanceof ErrorApi && error.estado === 401) {
          setPrimerUso(Boolean(error.datos?.primerUso))
          pedirIngreso()
        } else if (guardado) abrirPrimera({ usuario: guardado, periodos: periodosGuardados })
        else setUsuario(null)
      }
    }
    iniciar()
  }, [ingresar, pedirIngreso, abrirPrimera])

  async function pedirSalir() {
    const sinEnviar = (await leerCola(usuario.id)).length
    if (sinEnviar) setAlSalir({ sinEnviar })
    else salir()
  }

  async function salir() {
    setAlSalir(null)
    try {
      await api.post('/api/salir')
      pedirIngreso()
    } catch (error) {
      setAlSalir({ error: mensajeDe(error) })
    }
  }

  if (usuario === undefined) return <p className="centrado tenue">Cargando…</p>
  if (!usuario) return <Login primerUso={primerUso} onIngreso={ingresar} />

  const esAdmin = usuario.rol === 'admin'
  const conPeriodo = { usuario, periodos, onPeriodos: actualizarPeriodos }

  function pantalla() {
    if (esAdmin && !seccion) return <p className="centrado tenue">Cargando…</p>
    if (esAdmin && seccion === 'usuarios') return <Usuarios actual={usuario} />
    if (!periodos) return <p className="centrado tenue">Falta recibir el período a cargar. Abrí la app con señal.</p>
    const proximo = proximoPeriodo(periodos)
    if (!proximo) {
      return esAdmin
        ? <ElegirPeriodo onPeriodos={actualizarPeriodos} />
        : <p className="centrado tenue">La administración todavía no habilitó un período. Cuando lo haga, recargá la página.</p>
    }
    if (esAdmin && seccion === 'revision') return <Revision {...conPeriodo} />
    if (esAdmin && seccion === 'padron') return <Padron key={proximo} mes={proximo} />
    if (esAdmin && seccion === 'periodo') return <Periodo periodos={periodos} onPeriodos={actualizarPeriodos} />
    return <Recorrida key={usuario.id} {...conPeriodo} onSinSesion={pedirIngreso} />
  }

  return (
    <>
      <header className="barra">
        <button className="marca" onClick={() => setCreditos(true)}>⚡ Medidores</button>
        <span className="tenue">{usuario.nombre}</span>
        <button className="enlace" onClick={pedirSalir}><LogOut size={16} aria-hidden /> Salir</button>
      </header>
      {esAdmin && (
        <nav className="solapas">
          {SECCIONES.map(([id, nombre, Icono]) => (
            <button key={id} className={id === 'recorrida' ? 'aparte' : undefined} aria-current={seccion === id ? 'page' : undefined} onClick={() => setSeccion(id)}><Icono size={18} aria-hidden />{nombre}</button>
          ))}
        </nav>
      )}
      <main>{pantalla()}</main>
      {creditos && <Creditos onCerrar={() => setCreditos(false)} />}
      {alSalir?.sinEnviar && (
        <Confirmar titulo={alSalir.sinEnviar === 1 ? '¿Salir con 1 lectura sin enviar?' : `¿Salir con ${alSalir.sinEnviar} lecturas sin enviar?`} aceptar="Salir igual" onAceptar={salir} onCancelar={() => setAlSalir(null)}>
          <p>{alSalir.sinEnviar === 1 ? 'Queda guardada en este celular y se envía' : 'Quedan guardadas en este celular y se envían'} cuando {usuario.nombre} vuelva a ingresar.</p>
        </Confirmar>
      )}
      {alSalir?.error && <Confirmar titulo="No se pudo salir" onCancelar={() => setAlSalir(null)}><p>{alSalir.error}</p></Confirmar>}
    </>
  )
}
