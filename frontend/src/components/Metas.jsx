import axios from 'axios'
import { useEffect, useState } from 'react'
import API_BASE from '../config'
import { baseManual, calendario, entrevistas, indicadores, iniciales, sugerir } from '../utils/metas'
import { MINISTERING_API_PATH, parseMinisteringText } from '../utils/ministering'
import './metas.css'
import RecomendacionesUnidad from './RecomendacionesUnidad'

const api = API_BASE + '/api/metas/'
const mensaje = error => typeof error.response?.data?.detail === 'string'
  ? error.response.data.detail : 'No se pudo completar la operación. Revisá los datos y volvé a intentar.'

async function resultados(year) {
  const paths = ['kpis/resumen?periodo=' + year, 'jovenes/kpi', 'adultos/kpi',
    'misioneros/kpi', 'asistencia/kpi?periodo=' + year, MINISTERING_API_PATH.slice(5)]
  const responses = await Promise.allSettled(paths.map(path => axios.get(API_BASE + '/api/' + path)))
  const [resumen, jovenes, adultos, misioneros, asistencia, texto] = responses.map(r => r.value?.data)
  const registros = { jovenes, adultos, misioneros, asistencia }
  if (texto?.text) registros.ministracion = entrevistas(parseMinisteringText(texto.text))
  for (const item of resumen?.indicadores || []) {
    registros[item.indicador_id] = item.indicador_id === 'bautismos_conversos' ? { real: item.real } : item
  }
  return registros
}

export default function Metas() {
  const { year, diciembre } = calendario()
  const [clave, setClave] = useState('')
  const [autorizado, setAutorizado] = useState(false)
  const [destino, setDestino] = useState(year)
  const [estado, setEstado] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [plan, setPlan] = useState(null)
  const [unidad, setUnidad] = useState('')
  const proponer = diciembre && destino === year + 1

  useEffect(() => {
    if (!autorizado) return
    let activo = true
    setPlan(null)
    setEstado('Cargando metas…')
    Promise.all([
      axios.get(api + destino),
      destino === year ? null : axios.get(api + year),
      proponer ? resultados(year) : {}
    ]).then(([guardado, actual, datos]) => {
      if (!activo) return
      const origen = actual?.data || guardado.data
      const { version, unidades, metas } = guardado.data
      const nombres = new Set([...Object.keys(origen.reales), ...Object.keys(origen.unidades),
        ...Object.keys(unidades), ...Object.keys(guardado.data.reales)])
      nombres.delete('Sin unidad registrada')
      const generales = Object.fromEntries(Object.entries(origen.metas).map(([id, meta]) =>
        [id, { ...meta, unidades: {} }]))
      setPlan({ version, metas: { ...iniciales, ...generales, ...metas }, datos, historial: origen.historial,
        reales: origen.reales, unidades: Object.fromEntries([...nombres].sort().map(nombre =>
          [nombre, unidades[nombre] ?? ''])) })
      setEstado('')
    }).catch(error => { if (activo) setEstado(mensaje(error)) })
    return () => { activo = false }
  }, [autorizado, destino, proponer, year])

  async function enviar(event) {
    event.preventDefault()
    setOcupado(true)
    setEstado('')
    try {
      if (!autorizado) {
        await axios.post(api + 'acceso', { clave })
        setAutorizado(true)
      } else {
        const { version, metas, unidades } = plan
        const { data } = await axios.put(api + destino, { clave, version, metas,
          unidades: Object.fromEntries(Object.entries(unidades).filter(([, valor]) => valor !== '')) })
        setPlan({ ...plan, version: data.version })
        setEstado('Metas de ' + destino + ' guardadas.')
      }
    } catch (error) {
      setEstado(mensaje(error))
      if (error.response?.status === 403) setAutorizado(false)
    } finally {
      setOcupado(false)
    }
  }

  function editar(cambios) {
    setPlan({ ...plan, ...cambios })
    setEstado('Cambios sin guardar')
  }

  function cambiar(id, campos) {
    editar({ metas: { ...plan.metas, [id]: { ...plan.metas[id], ...campos } } })
  }

  function sugerencia(valor, aplicar) {
    if (!proponer) return null
    return valor == null ? <small>Sin datos</small> :
      <button type="button" className="propuesta" onClick={() => aplicar(valor)}>Usar {valor}</button>
  }

  const suma = Object.values(plan?.unidades || {}).reduce((a, b) => a + Number(b), 0)
  const bautismos = plan?.metas.bautismos_conversos
  const general = bautismos?.unit ? Math.ceil(bautismos.meta * bautismos.base / 100) : bautismos?.meta
  return <form className="metas" onSubmit={enviar}>
    <span className="page-eyebrow">PRESIDENCIA</span>
    <h1>Metas anuales</h1>
    {!autorizado ? <section>
      <label>Clave de Presidencia para gestionar metas
        <input type="password" autoComplete="current-password" required value={clave}
          onChange={e => setClave(e.target.value)} />
      </label>
      <button disabled={ocupado}>Acceder</button>
    </section> : <>
      <label>Año del plan
        <select disabled={ocupado} value={destino} onChange={e => {
          if (estado === 'Cambios sin guardar' && !window.confirm('¿Descartar cambios sin guardar?')) return
          setDestino(Number(e.target.value))
        }}>
          <option>{year}</option><option>{year + 1}</option>
        </select>
      </label>
      {proponer ? <aside><strong>Propuestas para {destino}</strong>
        <p>Tomamos los resultados disponibles de {year} y las últimas listas cargadas. Sugerimos un 6 % más, con un mínimo de una persona adicional, o hasta 4 puntos porcentuales más según la distancia al 100 %.</p>
        <p>Elegí las propuestas que quieras usar y guardá el plan.</p></aside>
        : <p>En diciembre, elegí el año siguiente para ver propuestas basadas en los resultados del año en curso.</p>}
      {plan && <fieldset disabled={ocupado}>
        <section>
          <h2>Indicadores generales</h2>
          {Object.entries(indicadores).map(([id, [nombre]]) => {
            const meta = plan.metas[id]
            const dato = plan.datos[id]
            return <div className="meta-fila" key={id}>
              <div><strong>{nombre}</strong>
                {proponer && dato && <small>Actual · {dato.real}{dato.potencial ? ' de ' + dato.potencial : ''}</small>}
              </div>
              <select aria-label={'Medición de ' + nombre} value={meta.unit}
                onChange={e => {
                  if (Object.keys(meta.unidades || {}).length &&
                    !window.confirm('Al cambiar la medición se borrarán las metas de este grupo por unidad. ¿Continuar?')) return
                  cambiar(id, { unit: e.target.value, meta: '', base: null, unidades: {} })
                }}>
                <option value="">Cantidad</option><option value="%">Porcentaje</option>
              </select>
              <label>Meta {meta.unit}<input aria-label={'Meta de ' + nombre} required type="number" min="1"
                max={meta.unit ? 100 : 10000000} value={meta.meta}
                onChange={e => cambiar(id, { meta: numero(e) })} /></label>
              {meta.unit && baseManual.includes(id) && <label>Base del 100 %
                <input type="number" required min="1" max="10000000" value={meta.base ?? ''}
                  onChange={e => cambiar(id, { base: numero(e) })} /></label>}
              {sugerencia(sugerir(meta, dato), valor => cambiar(id, { meta: valor }))}
            </div>
          })}
        </section>
        <section>
          <h2>Bautismos por unidad</h2>
          <p>Las metas individuales se expresan en personas. Dejá vacío para quitar una meta.</p>
          {Object.entries(plan.unidades).map(([nombre, valor]) => {
            const real = plan.reales[nombre] || 0
            const asignar = cantidad => editar({ unidades: { ...plan.unidades, [nombre]: cantidad } })
            return <div className="meta-fila" key={nombre}>
              <strong>{nombre}</strong><span>{year} · {real}</span>
              <label>Meta<input aria-label={'Bautismos de ' + nombre} type="number" min="1" max="10000000"
                value={valor} onChange={e => asignar(numero(e))} /></label>
              {sugerencia(real ? sugerir(iniciales.bautismos_conversos, { real }) : 1, asignar)}
            </div>
          })}
          <input placeholder="Nombre de la unidad" aria-label="Nueva unidad" value={unidad} maxLength={200}
            onChange={e => setUnidad(e.target.value)} />
          <button type="button" disabled={!unidad.trim() || Object.hasOwn(plan.unidades, unidad.trim())}
            onClick={() => {
              editar({ unidades: { ...plan.unidades, [unidad.trim()]: '' } })
              setUnidad('')
            }}>Agregar unidad</button>
          <p><strong>Asignados {suma} de {general || '—'}</strong>
            {general > 0 && (suma === general ? ' · Coincide con la meta general' :
              suma < general ? ' · Faltan ' + (general - suma) : ' · Excedente de ' + (suma - general))}</p>
          {suma > 0 && <button type="button" disabled={!!bautismos.unit}
            onClick={() => cambiar('bautismos_conversos', { meta: suma })}>Usar suma como meta general</button>}
        </section>
        <RecomendacionesUnidad historial={plan.historial} metas={plan.metas} year={year}
          destino={destino} cambiar={cambiar} proponer={proponer} />
        <button>Guardar metas de {destino}</button>
      </fieldset>}
    </>}
    <p role="status">{estado}</p>
  </form>
}

function numero(event) {
  return event.target.value === '' ? '' : Number(event.target.value)
}
