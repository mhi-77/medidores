import assert from 'node:assert/strict'
import { test } from 'node:test'
import { columnaParaPegar } from '../src/servicios/excel.js'
import { compararPadron, interpretarPadron, separarCeldas } from '../src/servicios/padron.js'

const TITULOS = ['N° LOTE N°medidor', 'HILERA (N a S)', 'Fte a Calle', 'Medidor a Calle', 'N° SOCIO 1', 'TITULAR 1']
const fila = (lote, titular, ...estados) => [lote, 'A', 1, 0, 9, titular, ...estados]

test('reconoce las columnas del club aunque haya un título arriba', () => {
  const { medidores, errores, previa } = interpretarPadron([
    ['Padrón de medidores'],
    [...TITULOS, 'ANTES', 'OCT', 'NOV'],
    [1, 'A', 1, 0, 918, 'Socio  Uno ', 90, 95, 100],
    ['129 a', 'C', 2, 1, 'x', 'Socio Dos', null, null, null],
    [null, null, null, null, null, null],
  ], '2026-12')
  assert.deepEqual(errores, [])
  assert.equal(previa, 'NOV')
  assert.deepEqual(medidores, [
    { lote: '1', hilera: 'A', frenteCalle: '1', medidorCalle: '0', socio: '918', titular: 'Socio Uno', anterior: 100, enRecorrida: false },
    { lote: '129 A', hilera: 'C', frenteCalle: '2', medidorCalle: '1', socio: 'x', titular: 'Socio Dos', anterior: null, enRecorrida: true },
  ], 'manda la calle, no si tiene lecturas')
})

test('"Medidor a calle" tiene que estar y ser 0, 1, 2 o 3', () => {
  assert.throws(() => interpretarPadron([['LOTE', 'TITULAR', 'NOV'], [1, 'Uno', 5]], '2026-12'), /Falta la columna "Medidor a calle"/)
  const { errores } = interpretarPadron([[...TITULOS, 'NOV'], ...['', 4, 'x', 3].map((calle, i) => [i + 1, 'A', 1, calle, 9, 'Uno', 5])], '2026-12')
  assert.deepEqual(errores.map((e) => e.slice(0, 7)), ['Lote 1:', 'Lote 2:', 'Lote 3:'])
})

test('la anterior sale del mes previo; en enero, de DIC o de ANTES', () => {
  const anterior = (titulos, estados, mes) => {
    const r = interpretarPadron([[...TITULOS, ...titulos], fila(1, 'Uno', ...estados)], mes)
    return [r.previa, r.medidores[0].anterior]
  }
  assert.deepEqual(anterior(['ANTES', 'ENE', 'FEB'], [1, 2, 3], '2027-02'), ['ENE', 2])
  assert.deepEqual(anterior(['ANTES', 'ENE', 'DIC'], [1, 2, 3], '2027-01'), ['DIC', 3])
  assert.deepEqual(anterior(['ANTES', 'ENE', 'DIC'], [1, '', ''], '2027-01'), ['ANTES', 1])
  assert.deepEqual(anterior(['ANTES', 'ENE', 'DIC'], [1, 2, ''], '2027-01'), ['ANTES', 1], 'planilla nueva con enero ya cargado')
  assert.deepEqual(anterior(['ANTES', 'ENE', 'MAR', 'DIC'], [1, 0, '0', 0], '2027-01'), ['ANTES', 1], 'los ceros cuentan como vacío')
  assert.throws(() => anterior(['ANTES', 'NOV', 'DIC'], [1, 2, ''], '2027-01'), /DIC" está vacía/, 'DIC sin completar no usa ANTES')
  assert.throws(() => anterior(['ANTES', 'ENE'], [1, ''], '2027-01'), /Falta la columna "DIC"/)
  assert.throws(() => anterior(['ENE', 'DIC'], ['', ''], '2027-01'), /Falta la columna "ANTES"/)
  assert.throws(() => anterior(['ANTES', 'DIC'], ['', 0], '2027-01'), /"DIC" y "ANTES" están vacías/)
  assert.throws(() => anterior(['ANTES', 'ENE', 'FEB'], [1, '', 3], '2027-02'), /"ENE" está vacía/)
  assert.deepEqual(anterior(['Septiembre', 'oct-26'], [1, 2], '2026-10'), ['SEP', 1])
  assert.throws(() => anterior(['ENE'], [1], '2026-12'), /Falta la columna "NOV"/)
  assert.throws(() => anterior(['NOV', 'NOV'], [1, 2], '2026-12'), /dos columnas/)
})

test('separa lo pegado desde Excel', () => {
  assert.deepEqual(separarCeldas('"N° LOTE\nN°medidor"\tTITULAR\r\n1\t"Pepe" Gómez\r\n2\t\r\n'), [
    ['N° LOTE\nN°medidor', 'TITULAR'], ['1', '"Pepe" Gómez'], ['2', ''], [''],
  ])
})

test('acepta separador de miles y avisa lo que no es un entero', () => {
  const { medidores, errores } = interpretarPadron([
    [...TITULOS, 'NOV'], fila(1, 'a', '1.234'), fila(2, 'b', '12,345'), fila(3, 'c', '12,5'), fila(4, 'd', 1.234), fila(4, 'e', '#N/A'), fila('', 'f', 5),
  ], '2026-12')
  assert.deepEqual(medidores.slice(0, 2).map((m) => m.anterior), [1234, 12345])
  assert.equal(errores.length, 5)
})

test('no acepta filas vacías en el medio, porque correrían la columna a pegar', () => {
  const filas = [[...TITULOS, 'NOV'], fila(1, 'a', 1), [], fila(2, 'b', 2), []]
  assert.deepEqual(interpretarPadron(filas, '2026-12').errores, ['Fila 3: está vacía o sin lote en medio de la tabla.'])
})

test('sin encabezados conocidos, lo dice', () => {
  assert.throws(() => interpretarPadron([['a', 'b']], '2026-12'), /No encontré/)
})

test('compara con el padrón actual', () => {
  const base = { socio: '1', titular: 'Uno', anterior: 10, anteriorMes: '2026-11', calle: '1', medidorCalle: '1', enRecorrida: true }
  const afuera = { enRecorrida: false, calle: '0', medidorCalle: '0' }
  const actuales = [
    { ...base, lote: '1' }, { ...base, lote: '2' }, { ...base, lote: '3', anteriorMes: '2026-10' },
    { ...base, lote: '4', calle: '3', recorridaManual: true }, { ...base, lote: '5' }, { ...base, lote: '6' },
    { ...base, ...afuera, lote: '8' }, { ...base, ...afuera, lote: '9' }, { ...base, lote: '11' },
  ]
  const nuevos = [
    { ...base, lote: '1', titular: 'Otro' }, { ...base, lote: '2', anterior: 12 }, { ...base, lote: '3', anterior: 15 },
    { ...base, ...afuera, lote: '4' }, { ...base, ...afuera, lote: '5' }, { ...base, lote: '7' }, { ...base, lote: '8' },
    { ...base, ...afuera, lote: '10' }, { ...base, lote: '11', medidorCalle: '2' },
  ]
  const cambios = compararPadron(nuevos, actuales, '2026-12')
  const lotes = Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, v.map((m) => m.lote)]))
  assert.deepEqual(lotes, { entran: ['7', '8'], salen: ['4', '5', '6'], calles: ['11'], altas: ['10'], bajas: ['9'], titulares: ['1'], estados: ['2'] })
})

test('la columna para pegar tiene una celda por lote del padrón', () => {
  const m = (valor, enPadron = true) => ({ enPadron, lectura: valor === null ? null : { valor } })
  assert.equal(columnaParaPegar([m(null), m(5), m(null), m(0), m(8, false)]), '\r\n5\r\n\r\n0\r\n')
  assert.equal(columnaParaPegar([{ ...m(5), enPlanilla: 4 }, { ...m(null), enPlanilla: 7 }]), '4\r\n7\r\n', 'van los corregidos en la planilla')
  assert.equal(columnaParaPegar([m(5), m(null)]), '5\r\n\r\n', 'la última cuenta aunque esté vacía')
})
