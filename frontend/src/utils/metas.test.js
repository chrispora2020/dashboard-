import test from 'node:test'
import assert from 'node:assert/strict'
import { iniciales, medir, sugerir, entrevistas, proponerBautismos } from './metas.js'

test('proyecta cada unidad desde su resultado con un aumento editable', () => {
  assert.equal(proponerBautismos(35), 40)
  assert.equal(proponerBautismos(17), 20)
  assert.equal(proponerBautismos(16), 18)
  assert.equal(proponerBautismos(35, 20), 42)
  assert.equal(proponerBautismos(35, 0), 35)
  assert.equal(proponerBautismos(0), null)
})

test('crecimiento de bautismos general y para unidades pequeñas', () => {
  assert.equal(sugerir(iniciales.bautismos_conversos, { real: 123 }), 130)
  assert.equal(sugerir(iniciales.bautismos_conversos, { real: 3 }), 4)
})

test('las propuestas de cobertura respetan el potencial y el máximo', () => {
  const meta = iniciales.jovenes
  assert.equal(sugerir(meta, { real: 98, potencial: 100 }), 99)
  assert.equal(sugerir(meta, { real: 100, potencial: 100 }), 100)
  assert.equal(sugerir(meta, { real: 0, potencial: 0 }), null)
  assert.equal(sugerir(iniciales.adultos, { real: 99, potencial: 100 }), 100)
})

test('base explícita para porcentajes de asistencia', () => {
  const meta = { unit: '%', base: 600, meta: 80 }
  assert.equal(medir(meta, { real: 450 }).potencial, 600)
  assert.equal(sugerir(meta, { real: 450 }), 79)
})

test('ministración conserva el promedio o suma las entrevistas según el modo', () => {
  const registro = entrevistas({
    brothers: { total: { interviewed: 2, total: 4, percent: 50 } },
    sisters: { total: { interviewed: 10, total: 10, percent: 100 } }
  })
  assert.equal(medir(iniciales.ministracion, registro).actual, 75)
  assert.equal(medir({ unit: '', meta: 13 }, registro).actual, 12)
})
