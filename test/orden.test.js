import assert from 'node:assert/strict'
import { test } from 'node:test'
import { filasDeExcel } from '../src/servicios/excel.js'
import { ordenar, siguienteOrden } from '../src/servicios/orden.js'

const m = (lote, anterior, valor, resto = {}) => ({
  lote, anterior, enPlanilla: null, enPadron: true, enRecorrida: true, titular: `Socio ${lote}`, calle: '1', socio: '10',
  lectura: valor === null ? null : { valor, por: 'Ana', tomadaEn: Date.UTC(2026, 11, 28, 15), foto: '/x' }, ...resto,
})
const lista = [m('129 B', 100, 150), m('10', 100, 90), m('2', null, 30), m('129 A', 100, null)]
const lotes = (columna, alReves = false) => ordenar(lista, { columna, alReves }).map((x) => x.lote)

test('ordena por columna y deja los vacíos al final en los dos sentidos', () => {
  assert.deepEqual(lotes('lote'), ['2', '10', '129 A', '129 B'])
  assert.deepEqual(lotes('lote', true), ['129 B', '129 A', '10', '2'])
  assert.deepEqual(lotes('consumo'), ['10', '129 B', '2', '129 A'])
  assert.deepEqual(lotes('consumo', true), ['129 B', '10', '2', '129 A'])
  assert.deepEqual(lotes('lectura', true), ['129 B', '10', '2', '129 A'])
  assert.equal(ordenar(lista, null), lista)
})

test('cada toque pasa a la vuelta, y el tercero vuelve al orden de la planilla', () => {
  const uno = siguienteOrden(null, 'consumo')
  const dos = siguienteOrden(uno, 'consumo')
  assert.deepEqual([uno.alReves, dos.alReves, siguienteOrden(dos, 'consumo')], [false, true, null])
  assert.deepEqual(siguienteOrden(dos, 'lote'), { columna: 'lote', alReves: false })
})

test('el Excel lleva anterior, consumo y quién tomó la lectura, y no la hilera', () => {
  const [titulos, completa, , sinAnterior, sinLectura] = filasDeExcel(lista)
  assert.deepEqual(titulos.map((t) => t.value), ['N° LOTE', 'Medidor a Calle', 'N° SOCIO', 'TITULAR', 'ANTERIOR', 'LECTURA', 'CONSUMO', 'FECHA', 'TOMADA POR', 'OBSERVACIONES'])
  assert.deepEqual([...completa.slice(4, 7), completa[8]], [100, 150, 50, 'Ana'])
  assert.deepEqual(sinAnterior.slice(4, 7), [null, 30, null])
  assert.deepEqual([...sinLectura.slice(4, 7), sinLectura[8]], [100, null, null, null])
})
