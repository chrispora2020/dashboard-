import { getMinisteringSummary } from './ministering.js'

export const indicadores = {
  valientes: ['Valientes de Primaria · Bautizados', '', ''],
  bautismos_conversos: ['Bautismos de conversos', 168, ''],
  conversos_recomendacion: ['Conversos con recomendación', 100, '%'],
  conversos_ordenados: ['Conversos ordenados', 100, '%'],
  jovenes: ['Jóvenes con recomendación', 100, '%'],
  adultos: ['Adultos con recomendación', 390, ''],
  misioneros: ['Misioneros en el campo', 19, ''],
  asistencia: ['Asistencia sacramental', 550, ''],
  ministracion: ['Entrevistas de ministración', 100, '%']
}

export const baseManual = ['bautismos_conversos', 'misioneros', 'asistencia']

export const iniciales = Object.fromEntries(Object.entries(indicadores).map(
  ([id, [, meta, unit]]) => [id, { meta, unit }]
).filter(([, valor]) => valor.meta !== ''))

export function medir(meta, registro) {
  if (meta.unit && registro?.promedio != null) {
    return { actual: registro.promedio, unit: meta.unit, meta: meta.meta }
  }
  const actual = registro?.real ?? 0
  const potencial = meta.base || registro?.potencial
  return { actual, potencial, unit: meta.unit, meta: meta.meta }
}

export function entrevistas(parsed) {
  const grupos = [parsed.brothers.total, parsed.sisters.total]
  return {
    promedio: getMinisteringSummary(parsed).overallPercent,
    real: grupos.reduce((n, grupo) => n + (grupo?.interviewed || 0), 0),
    potencial: grupos.reduce((n, grupo) => n + (grupo?.total || 0), 0)
  }
}

export function proponerBautismos(real, aumento = 15) {
  if (!real || aumento === '' || aumento < 0 || aumento > 100) return null
  return real + Math.round(real * aumento / 100)
}

export function sugerir(meta, registro) {
  if (registro?.real == null) return null
  const { actual, potencial, unit } = medir(meta, registro)
  if (unit) {
    if (!(meta.base || registro.potencial)) return null
    const porcentaje = registro.promedio ?? actual * 100 / potencial
    return Math.min(100, Math.ceil(porcentaje + Math.min(4, (100 - porcentaje) / 4)))
  }
  if (!actual && !potencial) return null
  const propuesta = actual + Math.max(1, Math.round(actual * 0.06))
  return potencial ? Math.min(propuesta, potencial) : propuesta
}

export function calendario() {
  const fecha = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Montevideo', month: 'numeric', year: 'numeric'
  }).format(new Date())
  const [mes, year] = fecha.split('/').map(Number)
  return { year, diciembre: mes === 12 }
}
