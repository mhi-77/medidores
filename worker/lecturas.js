import { ErrorHttp, json, leerJson, texto } from './http.js'
import { claveFoto, FOTO_ELIMINADA, leerPeriodos, validarMes, verificarCarga } from './periodos.js'

const MAX_FOTO = 15 * 1024 * 1024
const TIPOS_FOTO = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

// Un cambio guardado sin señal puede llegar después que una lectura más nueva de otra
// persona: vale la más nueva. Entre los propios vale el último que llega, para no
// depender de que el reloj del celular esté bien.
const hayOtraMasNueva = (previa, usuario, tomadaEn) =>
  Boolean(previa) && (previa.corregida_por ?? previa.usuario_id) !== usuario.id && (previa.corregida_en ?? previa.tomada_en) > tomadaEn


export async function planilla(env, mes) {
  validarMes(mes)
  const [medidores, periodos] = await Promise.all([
    env.DB.prepare(
      // previos: el último estado antes de este mes. Si para el mismo mes hay uno de la
      // planilla y otro de la app, vale el de la planilla.
      `WITH previos AS (
         SELECT lote, mes, valor, ROW_NUMBER() OVER (PARTITION BY lote ORDER BY mes DESC, de_planilla DESC) AS n
         FROM (
           SELECT lote, mes, valor, 1 AS de_planilla FROM estados WHERE mes < ?1
           UNION ALL
           SELECT lote, mes, valor, 0 FROM lecturas WHERE mes < ?1
         )
       )
       SELECT m.*, l.valor, l.tomada_en, l.foto, l.sin_foto, l.observacion, l.revisada, u.nombre AS por,
         l.corregida_en, c.nombre AS corregida_por, l.revisada_en, r.nombre AS revisada_por,
         p.valor AS anterior, p.mes AS anterior_mes, a.tomada_en AS anterior_tomada_en, e.valor AS en_planilla
       FROM medidores m
       LEFT JOIN previos p ON p.lote = m.lote AND p.n = 1
       LEFT JOIN lecturas a ON a.lote = p.lote AND a.mes = p.mes
       LEFT JOIN lecturas l ON l.lote = m.lote AND l.mes = ?1
       LEFT JOIN estados e ON e.lote = m.lote AND e.mes = ?1
       LEFT JOIN usuarios u ON u.id = l.usuario_id
       LEFT JOIN usuarios c ON c.id = l.corregida_por
       LEFT JOIN usuarios r ON r.id = l.revisada_por
       WHERE m.activo = 1 OR l.lote IS NOT NULL
       ORDER BY m.activo DESC, m.orden`,
    ).bind(mes).all(),
    leerPeriodos(env),
  ])
  return json({
    mes,
    periodos,
    medidores: medidores.results.map((f) => ({
      lote: f.lote,
      hilera: f.hilera,
      frenteCalle: f.frente_calle,
      calle: f.calle_manual ?? f.medidor_calle,
      socio: f.socio,
      titular: f.titular,
      anterior: f.anterior,
      anteriorMes: f.anterior_mes,
      anteriorTomadaEn: f.anterior_tomada_en, // null si vino sólo en la planilla, que no trae fechas
      enPlanilla: f.en_planilla, // el estado de este mismo mes, si la planilla ya lo trajo
      enPadron: f.activo === 1,
      enRecorrida: (f.recorrida_manual ?? f.en_recorrida) === 1,
      recorridaManual: f.recorrida_manual !== null,
      lectura: f.valor === null ? null : {
        valor: f.valor,
        tomadaEn: f.tomada_en,
        por: f.por,
        corregidaEn: f.corregida_en,
        corregidaPor: f.corregida_por,
        // Cambia con cada foto nueva, así el navegador no muestra una vieja.
        foto: f.foto && f.foto !== FOTO_ELIMINADA ? `/api/fotos/${mes}/${encodeURIComponent(f.lote)}?v=${f.foto.split('/').pop()}` : null,
        fotoEliminada: f.foto === FOTO_ELIMINADA,
        sinFoto: f.sin_foto,
        observacion: f.observacion,
        revisada: f.revisada === 1,
        revisadaEn: f.revisada_en,
        revisadaPor: f.revisada_por,
      },
    })),
  })
}

export async function subirFoto(request, env, [mes, lote, id]) {
  validarMes(mes)
  if (!UUID.test(id)) throw new ErrorHttp(400, 'La foto no es válida.')
  const tipo = request.headers.get('Content-Type')
  if (!TIPOS_FOTO.includes(tipo)) throw new ErrorHttp(415, 'El archivo no es una foto.')
  const largo = Number(request.headers.get('Content-Length'))
  if (!largo || largo > MAX_FOTO) throw new ErrorHttp(413, 'La foto es demasiado grande.')
  await verificarCarga(env, mes)
  if (!await env.DB.prepare('SELECT 1 FROM medidores WHERE lote = ?').bind(lote).first()) {
    throw new ErrorHttp(404, 'Ese lote no está en el padrón.')
  }
  await env.FOTOS.put(claveFoto(mes, lote, id), await request.arrayBuffer(), {
    httpMetadata: { contentType: tipo },
  })
  return json({ ok: true })
}

export async function verFoto(env, [mes, lote]) {
  const fila = await env.DB.prepare('SELECT foto FROM lecturas WHERE lote = ? AND mes = ?').bind(lote, validarMes(mes)).first()
  const foto = fila?.foto && await env.FOTOS.get(fila.foto)
  if (!foto) throw new ErrorHttp(404, 'No hay foto de esta lectura.')
  return new Response(foto.body, {
    headers: {
      'Content-Type': foto.httpMetadata.contentType,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

export async function guardarLectura(request, env, ctx, usuario, [mes, lote]) {
  validarMes(mes)
  const datos = await leerJson(request)
  const { valor, fotoId } = datos
  if (!Number.isInteger(valor) || valor < 0 || valor > 99999999) {
    throw new ErrorHttp(400, 'La lectura tiene que ser un número entero.')
  }
  await verificarCarga(env, mes)
  if (!await env.DB.prepare('SELECT 1 FROM medidores WHERE lote = ?').bind(lote).first()) {
    throw new ErrorHttp(404, 'Ese lote no está en el padrón.')
  }

  const previa = await env.DB.prepare('SELECT * FROM lecturas WHERE lote = ? AND mes = ?').bind(lote, mes).first()
  const tomadaEn = Math.min(Number(datos.tomadaEn) || Date.now(), Date.now())
  if (hayOtraMasNueva(previa, usuario, tomadaEn)) return json({ ok: true, descartada: true })

  let foto = null
  let sinFoto = null
  let tomada = [usuario.id, tomadaEn]
  let corregida = [null, null]
  if (fotoId) {
    if (!UUID.test(fotoId)) throw new ErrorHttp(400, 'La foto no es válida.')
    foto = claveFoto(mes, lote, fotoId)
    if (!await env.FOTOS.head(foto)) throw new ErrorHttp(400, 'La foto no llegó. Volvé a enviar la lectura.')
  } else if (texto(datos.sinFoto)) {
    sinFoto = texto(datos.sinFoto)
  } else if (previa) {
    // Corrección del número solamente: quedan la foto (o el motivo) y la fecha en que se leyó.
    foto = previa.foto
    sinFoto = previa.sin_foto
    tomada = [previa.usuario_id, previa.tomada_en]
    corregida = valor === previa.valor ? [previa.corregida_por, previa.corregida_en] : [usuario.id, tomadaEn]
  } else {
    throw new ErrorHttp(400, 'Falta la foto o el motivo por el que no se pudo sacar.')
  }

  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO lecturas (lote, mes, valor, usuario_id, tomada_en, corregida_por, corregida_en, foto, sin_foto, observacion) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (lote, mes) DO UPDATE SET
         revisada = CASE WHEN valor = excluded.valor THEN revisada ELSE 0 END,
         revisada_por = CASE WHEN valor = excluded.valor THEN revisada_por END,
         revisada_en = CASE WHEN valor = excluded.valor THEN revisada_en END,
         valor = excluded.valor, usuario_id = excluded.usuario_id, tomada_en = excluded.tomada_en,
         corregida_por = excluded.corregida_por, corregida_en = excluded.corregida_en,
         foto = excluded.foto, sin_foto = excluded.sin_foto, observacion = excluded.observacion`,
    ).bind(lote, mes, valor, ...tomada, ...corregida, foto, sinFoto, texto(datos.observacion, 300) || null),
    // Si se corrige en la app un mes que ya se había importado, vale esta corrección.
    env.DB.prepare('DELETE FROM estados WHERE lote = ? AND mes = ?').bind(lote, mes),
  ])
  if (previa?.foto && previa.foto !== foto) ctx.waitUntil(env.FOTOS.delete(previa.foto))
  return json({ ok: true })
}

export async function borrarLectura(request, env, usuario, [mes, lote]) {
  validarMes(mes)
  await verificarCarga(env, mes)
  const pedidoEn = Number(new URL(request.url).searchParams.get('en')) || Date.now()
  const previa = await env.DB.prepare('SELECT * FROM lecturas WHERE lote = ? AND mes = ?').bind(lote, mes).first()
  if (hayOtraMasNueva(previa, usuario, pedidoEn)) return json({ ok: true, descartada: true })
  await env.DB.prepare('DELETE FROM lecturas WHERE lote = ? AND mes = ?').bind(lote, mes).run()
  // Se busca por carpeta para borrar también fotos que hayan llegado sin su lectura.
  const { objects } = await env.FOTOS.list({ prefix: claveFoto(mes, lote, '') })
  if (objects.length) await env.FOTOS.delete(objects.map((o) => o.key))
  return json({ ok: true })
}
