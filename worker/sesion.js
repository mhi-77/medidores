import { ErrorHttp, json, leerJson, texto } from './http.js'
import { leerPeriodos } from './periodos.js'

const DURACION_SESION = 90 * 24 * 60 * 60 * 1000
const BLOQUEO = 10 * 60 * 1000
const MAX_FALLOS = 5
// El plan gratis de Workers da 10 ms de CPU por pedido. La cantidad queda guardada
// con cada contraseña, así que se puede subir después sin invalidar las anteriores.
const ITERACIONES = 25000
const COOKIE = 'medidores_sesion'

const aHex = (bytes) => [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
const deHex = (hex) => Uint8Array.from(hex.match(/../g), (par) => parseInt(par, 16))
const aleatorio = (n) => aHex(crypto.getRandomValues(new Uint8Array(n)))
const sha256 = async (valor) => aHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valor)))

function iguales(a, b) {
  if (a.length !== b.length) return false
  let distinto = 0
  for (let i = 0; i < a.length; i++) distinto |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return distinto === 0
}

async function derivar(clave, sal, iteraciones) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(clave), 'PBKDF2', false, ['deriveBits'])
  return aHex(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: deHex(sal), iterations: iteraciones }, base, 256,
  ))
}

export async function cifrarClave(clave) {
  if (typeof clave !== 'string' || clave.length < 6 || clave.length > 200) {
    throw new ErrorHttp(400, 'La contraseña debe tener al menos 6 caracteres.')
  }
  const sal = aleatorio(16)
  return `${ITERACIONES}:${sal}:${await derivar(clave, sal, ITERACIONES)}`
}

async function claveCorrecta(clave, guardada) {
  const [iteraciones, sal, hash] = guardada.split(':')
  return iguales(await derivar(clave, sal, Number(iteraciones)), hash)
}

function cookie(valor, segundos) {
  return `${COOKIE}=${valor}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${segundos}`
}

function tokenDe(request) {
  return request.headers.get('Cookie')?.match(new RegExp(`(?:^|; )${COOKIE}=([0-9a-f]+)`))?.[1]
}

const publico = ({ id, usuario, nombre, rol }) => ({ id, usuario, nombre, rol })

async function abrirSesion(env, usuario) {
  const token = aleatorio(32)
  const ahora = Date.now()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sesiones WHERE vence < ?').bind(ahora),
    env.DB.prepare('INSERT INTO sesiones (token, usuario_id, vence) VALUES (?, ?, ?)')
      .bind(await sha256(token), usuario.id, ahora + DURACION_SESION),
  ])
  return json({ usuario: publico(usuario), periodos: await leerPeriodos(env) }, { headers: { 'Set-Cookie': cookie(token, DURACION_SESION / 1000) } })
}

const hayUsuarios = async (env) => Boolean(await env.DB.prepare('SELECT 1 FROM usuarios LIMIT 1').first())

export async function usuarioDe(request, env) {
  const token = tokenDe(request)
  const usuario = token && await env.DB.prepare(
    `SELECT u.id, u.usuario, u.nombre, u.rol FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
     WHERE s.token = ? AND s.vence > ? AND u.activo = 1`,
  ).bind(await sha256(token), Date.now()).first()
  if (!usuario) {
    throw new ErrorHttp(401, 'Tenés que ingresar con tu usuario.', { primerUso: !(await hayUsuarios(env)) })
  }
  return usuario
}

export async function entrar(request, env) {
  const datos = await leerJson(request)
  const usuario = texto(datos.usuario, 40)
  const intento = `${usuario.toLowerCase()}|${request.headers.get('CF-Connecting-IP') ?? ''}`
  const ahora = Date.now()

  const previo = await env.DB.prepare('SELECT fallos FROM intentos WHERE clave = ? AND vence > ?').bind(intento, ahora).first()
  if (previo?.fallos >= MAX_FALLOS) {
    throw new ErrorHttp(429, 'Demasiados intentos. Esperá 10 minutos y probá de nuevo.')
  }

  const fila = await env.DB.prepare('SELECT * FROM usuarios WHERE usuario = ? AND activo = 1').bind(usuario).first()
  if (!fila || !(await claveCorrecta(String(datos.clave ?? ''), fila.clave))) {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM intentos WHERE vence <= ?').bind(ahora),
      env.DB.prepare(
        `INSERT INTO intentos (clave, fallos, vence) VALUES (?1, 1, ?2)
         ON CONFLICT (clave) DO UPDATE SET fallos = fallos + 1, vence = ?2`,
      ).bind(intento, ahora + BLOQUEO),
    ])
    throw new ErrorHttp(403, 'Usuario o contraseña incorrectos.')
  }
  await env.DB.prepare('DELETE FROM intentos WHERE clave = ?').bind(intento).run()
  return abrirSesion(env, fila)
}

export async function salir(request, env) {
  const token = tokenDe(request)
  if (token) await env.DB.prepare('DELETE FROM sesiones WHERE token = ?').bind(await sha256(token)).run()
  return json({ ok: true }, { headers: { 'Set-Cookie': cookie('', 0) } })
}

// Crea el primer administrador. Pide un código secreto para que no lo pueda
// hacer cualquiera que encuentre la dirección antes que el club.
export async function primerUso(request, env) {
  const datos = await leerJson(request)
  if (!env.CODIGO_INICIAL) throw new ErrorHttp(503, 'Falta configurar CODIGO_INICIAL en el Worker.')
  if (!iguales(await sha256(String(datos.codigo ?? '')), await sha256(env.CODIGO_INICIAL))) {
    throw new ErrorHttp(403, 'El código inicial no es correcto.')
  }
  const usuario = texto(datos.usuario, 40)
  const nombre = texto(datos.nombre) || usuario
  if (!usuario) throw new ErrorHttp(400, 'Falta el nombre de usuario.')
  const creado = await env.DB.prepare(
    `INSERT INTO usuarios (usuario, nombre, rol, clave)
     SELECT ?, ?, 'admin', ? WHERE NOT EXISTS (SELECT 1 FROM usuarios) RETURNING *`,
  ).bind(usuario, nombre, await cifrarClave(datos.clave)).first()
  if (!creado) throw new ErrorHttp(409, 'Ya hay un administrador creado.')
  return abrirSesion(env, creado)
}
