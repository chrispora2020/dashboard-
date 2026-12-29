export function getKpiMetrics({ actual = 0, potencial, meta = 0, unit = '' }) {
  const porcentual = unit === '%'
  const tienePotencial = potencial != null
  const valor = porcentual && tienePotencial ? (potencial > 0 ? actual / potencial * 100 : 0) : actual
  const avance = meta > 0 ? valor / meta * 100 : null
  return { porcentual, tienePotencial, valor, avance,
    progreso: Math.max(0, Math.min(100, avance ?? 0)),
    pendiente: tienePotencial ? Math.max(0, potencial - actual) : null,
    estado: avance >= 90 ? 'success' : avance >= 50 ? 'progress' : 'attention' }
}
export const formatKpi = value => new Intl.NumberFormat('es-UY', { maximumFractionDigits: 1 }).format(value ?? 0)
export function recomendacionesPorUnidad(personas, metas = {}) {
  const filas = new Map()
  function fila(unidad) {
    if (!filas.has(unidad)) filas.set(unidad, { unidad, real: 0, potencial: 0 })
    return filas.get(unidad)
  }
  for (const unidad of Object.keys(metas)) fila(unidad)
  for (const [estado, lista] of Object.entries(personas || {})) {
    for (const persona of lista || []) {
      const registro = fila(persona.unidad?.trim() || 'Sin unidad registrada')
      registro.potencial++
      if (estado === 'activa' || estado === 'vence_pronto') registro.real++
    }
  }
  return [...filas.values()].sort((a, b) => b.real - a.real || a.unidad.localeCompare(b.unidad, 'es'))
}
