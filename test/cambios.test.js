import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cambiosDelPadron, lotesDeCalle } from '../src/servicios/cambios.js'

test('qué cambió respecto del período anterior', () => {
  const m = (lote, titular = 'Uno', enRecorrida = true) => ({ lote, titular, calle: enRecorrida ? '1' : '0', enRecorrida })
  const cambios = cambiosDelPadron(
    [m('1'), m('2', 'Otro'), m('3', 'Uno', false), m('4'), m('6'), m('7', 'Uno', false)],
    [m('1'), m('2'), m('3'), m('4', 'Uno', false), m('5'), m('8', '', false)],
  )
  const notas = Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, v.map(([{ lote }, nota]) => `${lote} ${nota}`)]))
  assert.deepEqual(notas, {
    lotes: ['6 lote nuevo', '7 lote nuevo', '5 ya no está', '8 ya no está'],
    recorrida: ['3 salió', '4 entró', '6 entró', '5 salió: ya no está'],
    titulares: ['2 antes: Uno'],
  })
  assert.equal(cambios.lotes[2][0].enPadron, false)
})

test('los lotes de una calle: primero los que explican la diferencia', () => {
  const m = (lote, calle, enRecorrida = calle !== '0') => ({ lote, titular: 'Uno', calle, enRecorrida })
  const actuales = [m('1', '1'), m('2', '1'), m('3', '2'), m('4', '0'), m('5', '1'), m('7', '2'), m('8', '1', false)]
  const previo = [m('1', '1'), m('2', '2'), m('3', '1'), m('4', '1'), m('6', '1'), m('7', '2'), m('8', '1', false)]
  const ver = (p) => lotesDeCalle(actuales, p, '1').map(([{ lote }, nota]) => [lote, nota])
  assert.deepEqual(ver(previo), [
    ['2', 'antes en Calle 2 (centro)'], ['3', 'pasó a Calle 2 (centro)'], ['4', 'salió'], ['5', 'entró'], ['6', 'salió: ya no está'], ['1', null],
  ])
  assert.deepEqual(ver(null), [['1', null], ['2', null], ['5', null]], 'sin padrón anterior, sólo los de la calle')
})
