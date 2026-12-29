export function leerRegistro(texto) {
  const lineas = texto.split(/\r?\n/).map(linea => linea.trim()).filter(Boolean)
  const encabezado = lineas.find(linea => /\bUNIDAD\b/i.test(linea))
  const unidad = encabezado?.replace(/^.*?\bUNIDAD\b[\s:.-]*/i, '').trim() || ''
  const total = texto.match(/\btotal\s*[:. -]*\s*(\d+)\b/i)
  const integrantes = []
  for (const linea of lineas) {
    if (/total|registro de valientes|unidad|nacimiento|cumpleaños|nombre|estaca/i.test(linea)) continue
    const edad = linea.match(/\b(\d{1,2})\s*a[ñnm]os?\b/i)
    if (!edad) continue
    const contenido = linea.slice(0, edad.index).trim()
    const fecha = contenido.match(/\b\d{1,2}(?:[./-]\d{1,2}(?:[./-]\d{2,4})?|\s+(?:de\s+)?[a-záéíóú]+(?:\s+(?:de\s+)?\d{4})?)/i)
    const nombre = contenido.slice(0, fecha?.index ?? contenido.length)
      .replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').trim()
    integrantes.push({ nombre, nacimiento: fecha?.[0] || '', edad: Number(edad[1]) })
  }
  return { unidad, integrantes, total: total ? Number(total[1]) : null }
}
