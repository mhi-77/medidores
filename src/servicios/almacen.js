import { openDB } from 'idb'

// IndexedDB: la base de datos del navegador. A diferencia del estado de React, lo que
// se guarda acá sobrevive a recargas y a que el celular cierre la app.
//   cola:  lecturas (con su foto) y borrados que todavía no llegaron al servidor
//   copia: última planilla y usuario, para poder abrir la app sin señal
const base = openDB('medidores', 1, {
  upgrade(db) {
    db.createObjectStore('cola', { keyPath: 'clave' })
    db.createObjectStore('copia')
  },
})

export const leerCopia = async (nombre) => (await base).get('copia', nombre)
export const guardarCopia = async (nombre, valor) => (await base).put('copia', valor, nombre)
export const borrarCopia = async (nombre) => (await base).delete('copia', nombre)

export const claveDe = (usuarioId, mes, lote) => `${usuarioId}|${mes}|${lote}`
export const leerCola = async (usuarioId) => (await (await base).getAll('cola')).filter((i) => i.usuarioId === usuarioId)
export const descartar = async (clave) => (await base).delete('cola', clave)
export const encolar = async (item) => (await base).put('cola', item)

// Cambia o borra un ítem sólo si no se corrigió mientras se estaba enviando.
export async function actualizarSiIgual(item, cambios) {
  const tx = (await base).transaction('cola', 'readwrite')
  const actual = await tx.store.get(item.clave)
  if (actual?.version === item.version) {
    if (cambios) await tx.store.put({ ...actual, ...cambios })
    else await tx.store.delete(item.clave)
  }
  await tx.done
}
