import axios from 'axios'
import { useEffect, useState } from 'react'
import API_BASE from '../config'
import { baseManual, calendario, entrevistas, indicadores, iniciales, proponerBautismos, sugerir } from '../utils/metas'
import { MINISTERING_API_PATH, parseMinisteringText } from '../utils/ministering'
import './metas.css'
import RecomendacionesUnidad from './RecomendacionesUnidad'

const api = API_BASE + '/api/metas/'
const mensaje = error => typeof error.response?.data?.detail === 'string'
  ? error.response.data.detail : 'No se pudo completar la operación. Revisá los datos y volvé a intentar.'

async function resultados(year) {
  const paths = ['kpis/resumen', 'jovenes/kpi', 'adultos/kpi',
    'misioneros/kpi', 'asistencia/kpi', MINISTERING_API_PATH.slice(5), 'valientes/kpi']
  const responses = await Promise.allSettled(paths.map(path => axios.get(API_BASE + '/api/' + path, { params: { periodo: year } })))
  const [resumen, jovenes, adultos, misioneros, asistencia, texto, valientes] = responses.map(r => r.value?.data)
  const registros = { jovenes, adultos, misioneros, asistencia, valientes }
  if (texto?.text) registros.ministracion = entrevistas(parseMinisteringText(texto.text))
  for (const item of resumen?.indicadores || []) {
    registros[item.indicador_id] = item.indicador_id === 'bautismos_conversos' ? { real: item.real } : item
  }
  return registros
}

export default function Metas({ token, onExpired }) {
  const { year, diciembre } = calendario()
  const [destino, setDestino] = useState(diciembre ? year + 1 : year)
  const [estado, setEstado] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [plan, setPlan] = useState(null)
  const [unidad, setUnidad] = useState('')
  const [nuevaVisita, setNuevaVisita] = useState('')
  const proponer = diciembre && destino === year + 1
  const referencia = Math.max(2026, destino - 1)
  const proyectar = destino > referencia

  useEffect(() => {
    let activo = true
    setPlan(null)
    setEstado('Cargando metas…')
    Promise.all([
      axios.get(api + destino),
      destino === referencia ? null : axios.get(api + referencia),
      proponer ? resultados(year) : {}
    ]).then(([guardado, actual, datos]) => {
      if (!activo) return
      const origen = actual?.data || guardado.data
      const { version, unidades, metas } = guardado.data
      const nombres = new Set([...Object.keys(origen.reales), ...Object.keys(origen.unidades),
        ...Object.keys(unidades), ...Object.keys(guardado.data.reales)])
      nombres.delete('Sin unidad registrada')
      const generales = Object.fromEntries(Object.entries(origen.metas).map(([id, meta]) =>
        [id, { ...meta, unidades: {}, aumentos: {} }]))
      generales.visitas = origen.metas.visitas || { meta: 100, unit: '%', unidades: {} }
      const disponibles = new Set([...nombres, ...Object.keys(generales.visitas.unidades),
        ...Object.keys(metas.visitas?.unidades || {})])
      setPlan({ version, disponibles: [...disponibles].sort(), metas: { ...iniciales, ...generales, ...metas }, datos, historial: origen.historial,
        reales: origen.reales, unidades: Object.fromEntries([...nombres].sort().map(nombre =>
          [nombre, unidades[nombre] ?? ''])) })
      setEstado('')
    }).catch(error => { if (activo) setEstado(mensaje(error)) })
    return () => { activo = false }
  }, [destino, proponer, referencia, year])

  async function enviar(event) {
    event.preventDefault()
    setOcupado(true)
    setEstado('')
    try {
      const { version, metas, unidades } = plan
      const { data } = await axios.put(api + destino, {
        version, metas: Object.fromEntries(Object.entries(metas).filter(([, m]) => m.meta !== '')),
        unidades: Object.fromEntries(Object.entries(unidades).filter(([, valor]) => valor !== ''))
      }, { headers: { Authorization: 'Bearer ' + token } })
      setPlan({ ...plan, version: data.version })
      setEstado('Metas de ' + destino + ' guardadas.')
    } catch (error) {
      setEstado(mensaje(error))
      if ([401, 403].includes(error.response?.status)) onExpired()
    } finally {
      setOcupado(false)
    }
  }

  function editar(cambios) {
    setPlan({ ...plan, ...cambios })
    setEstado('Cambios sin guardar')
  }

  function cambiar(id, campos) {
    editar({ metas: { ...plan.metas, [id]: { unit: '', ...plan.metas[id], ...campos } } })
  }

  function sugerencia(valor, aplicar) {
    if (!proponer) return null
    return valor == null ? <small>Sin datos</small> :
      <button type="button" className="propuesta" onClick={() => aplicar(valor)}>Usar {valor}</button>
  }

  const suma = Object.values(plan?.unidades || {}).reduce((a, b) => a + Number(b), 0)
  const bautismos = plan?.metas.bautismos_conversos
  const asignadas = plan?.metas.visitas.unidades || {}
  function asignarVisita(nombre, incluir) {
    const unidades = { ...asignadas }
    if (incluir) unidades[nombre] = 100
    else delete unidades[nombre]
    cambiar('visitas', { unidades })
  }
  const aumentos = bautismos?.aumentos || {}
  const propuestas = {}
  if (proyectar && plan) {
    for (const nombre of Object.keys(plan.unidades)) {
      const valor = proponerBautismos(plan.reales[nombre], aumentos[nombre])
      if (valor != null) propuestas[nombre] = valor
    }
  }
  const totalPropuesto = Object.values(propuestas).reduce((a, b) => a + b, 0)
  const general = bautismos?.unit ? Math.ceil(bautismos.meta * bautismos.base / 100) : bautismos?.meta
  return <form className="metas" onSubmit={enviar}>
    <span className="page-eyebrow">PRESIDENCIA</span>
    <h1>Metas anuales</h1>
      <label>Año del plan
        <select disabled={ocupado} value={destino} onChange={e => {
          if (estado === 'Cambios sin guardar' && !window.confirm('¿Descartar cambios sin guardar?')) return
          setDestino(Number(e.target.value))
        }}>
          <option>{year}</option><option>{year + 1}</option>
        </select>
      </label>
      {proponer ? <aside><strong>Propuestas para {destino}</strong>
        <p>Usamos los resultados disponibles de {year}. En bautismos, la propuesta general suma las propuestas por unidad. Para los demás indicadores sugerimos un 6 % más o hasta 4 puntos porcentuales adicionales.</p>
        <p>Elegí las propuestas que quieras usar y guardá el plan.</p></aside>
        : <p>Podés proyectar los bautismos del año siguiente con los resultados actuales. Las demás propuestas se habilitan en diciembre.</p>}
      {plan && <fieldset disabled={ocupado}>
        <section>
          <h2>Indicadores generales</h2>
          {Object.entries(indicadores).map(([id, [nombre]]) => {
            const meta = plan.metas[id] || { unit: '', meta: '' }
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
              <label>Meta {meta.unit}<input aria-label={'Meta de ' + nombre} required={id !== 'valientes' || !!meta.unit} type="number" min="1"
                max={meta.unit ? 100 : 10000000} value={meta.meta}
                onChange={e => cambiar(id, { meta: numero(e) })} /></label>
              {meta.unit && baseManual.includes(id) && <label>Base del 100 %
                <input type="number" required min="1" max="10000000" value={meta.base ?? ''}
                  onChange={e => cambiar(id, { base: numero(e) })} /></label>}
              {sugerencia(id === 'bautismos_conversos' && !meta.unit ? totalPropuesto || null : sugerir(meta, dato),
                valor => cambiar(id, { meta: valor }))}
            </div>
          })}
        </section>
        <section>
          <h2>Bautismos por unidad</h2>
          {proyectar && <p>Aplicá un aumento al resultado de {referencia}. La propuesta se redondea a personas enteras. Podés ajustar cada meta antes de guardar.</p>}
          {Object.entries(plan.unidades).map(([nombre, valor]) => {
            const real = plan.reales[nombre] || 0
            const asignar = cantidad => editar({ unidades: { ...plan.unidades, [nombre]: cantidad } })
            return <div className="meta-fila" key={nombre}>
              <strong>{nombre}</strong><span>{referencia} · {real}</span>
              {proyectar && real > 0 && <label>Aumento %
                <input type="number" min="0" max="100" step="0.01" required aria-label={'Aumento de ' + nombre}
                  value={aumentos[nombre] ?? 15}
                  onChange={e => cambiar('bautismos_conversos', { aumentos: { ...aumentos, [nombre]: numero(e) } })} />
              </label>}
              <label>Meta {destino}<input aria-label={'Bautismos de ' + nombre} type="number" min="1" max="10000000"
                value={valor} onChange={e => asignar(numero(e))} /></label>
              {propuestas[nombre] && <button type="button" className="propuesta"
                onClick={() => asignar(propuestas[nombre])}>Usar {propuestas[nombre]}</button>}
            </div>
          })}
          {totalPropuesto > 0 && <p><button type="button" className="propuesta"
            onClick={() => editar({ unidades: { ...plan.unidades, ...propuestas } })}>
            Aplicar propuestas por unidad · {totalPropuesto} bautismos
          </button></p>}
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
        <section>
          <h2>Visitas mensuales del obispado y la presidencia de rama</h2>
          <p>Meta del 100 % · Una visita por mes a Primaria, una a Mujeres Jóvenes y una a las clases de Jóvenes Adultos. Son 36 visitas por unidad al año.</p>
          <button type="button" onClick={() => cambiar('visitas', {
            unidades: Object.fromEntries(plan.disponibles.map(nombre => [nombre, 100]))
          })}>Asignar a todas las unidades</button>
          <div className="visitas-lista">
            {plan.disponibles.map(nombre => <label key={nombre}>
              <input type="checkbox" checked={Object.hasOwn(asignadas, nombre)}
                onChange={e => asignarVisita(nombre, e.target.checked)} />{nombre}
            </label>)}
          </div>
          <input placeholder="Nombre de la unidad" aria-label="Nueva unidad para visitas"
            maxLength={200} value={nuevaVisita} onChange={e => setNuevaVisita(e.target.value)} />
          <button type="button" disabled={!nuevaVisita.trim() || plan.disponibles.includes(nuevaVisita.trim())}
            onClick={() => {
              const nombre = nuevaVisita.trim()
              editar({ disponibles: [...plan.disponibles, nombre].sort(), metas: { ...plan.metas,
                visitas: { ...plan.metas.visitas, unidades: { ...asignadas, [nombre]: 100 } } } })
              setNuevaVisita('')
            }}>Agregar unidad para visitas</button>
          <p>{Object.keys(asignadas).length} unidades · {Object.keys(asignadas).length * 3} visitas mensuales en la estaca</p>
        </section>
        <RecomendacionesUnidad historial={plan.historial} metas={plan.metas} year={year}
          destino={destino} cambiar={cambiar} proponer={proponer} />
        <button>Guardar metas de {destino}</button>
      </fieldset>}
    <p role="status">{estado}</p>
  </form>
}

function numero(event) {
  return event.target.value === '' ? '' : Number(event.target.value)
}
