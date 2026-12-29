import axios from 'axios'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import API_BASE from '../config'
import { notificarImportacionConversos } from '../utils/conversos'
import { getMinisteringSummary, MINISTERING_API_PATH, parseMinisteringText } from '../utils/ministering'
import './cargas.css'
import Visitas from './Visitas'
import RevisionValientes from './RevisionValientes'
import { iniciales } from '../utils/metas'

const formatos = '.pdf,.csv,.xlsx,.xls'
const listas = {
  conversos: ['Nuevos conversos', formatos, 'Solo se importan las confirmaciones del período seleccionado.'],
  valientes: ['Valientes · Padrón de Primaria', '.pdf', 'Primero cargá el PDF con las imágenes de nombres y edades por unidad.'],
  bautismosPrimaria: ['Valientes · Bautismos', '.pdf,.csv,.xlsx', 'Cruzá el padrón con la lista de bautizados por nombre, unidad y fecha de bautismo o confirmación.'],
  jovenes: ['Recomendaciones de jóvenes', formatos, 'Nombre, sexo, edad, estado, vencimiento y unidad.'],
  adultos: ['Recomendaciones de adultos', formatos, 'Nombre, estado, vencimiento y unidad.'],
  misioneros: ['Misioneros en el campo', formatos + ',.txt', 'Nombre, misión, inicio, término esperado y unidad.'],
  asistencia: ['Asistencia sacramental', '.txt,.csv', 'Una unidad y su cantidad por línea. Ejemplo: Barrio Belloni 85.'],
  ministracion: ['Entrevistas de ministración', '.txt', 'Cargá un TXT o pegá el texto de hermanos y hermanas.']
}

function detectar(nombre) {
  const texto = nombre.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (/valientes?|primaria/.test(texto)) return /bautiz|bautism|confirmac/.test(texto) ? 'bautismosPrimaria' : 'valientes'
  if (texto.includes('converso')) return 'conversos'
  if (texto.includes('joven')) return 'jovenes'
  if (texto.includes('adult')) return 'adultos'
  if (texto.includes('mision')) return 'misioneros'
  if (/asistencia|sacramental/.test(texto)) return 'asistencia'
  if (texto.includes('ministr')) return 'ministracion'
}

function SelectorArchivo({ archivos, elegir, aceptar, multiple = false }) {
  return <label className="cargas-archivo">
    <input type="file" accept={aceptar} multiple={multiple} onChange={e => {
      elegir(Array.from(e.target.files))
      e.target.value = ''
    }} />
    <span>{archivos.length > 1 ? archivos.length + ' archivos' :
      archivos[0]?.name || (multiple ? 'Elegir archivos' : 'Elegir archivo')}</span>
  </label>
}

export default function ImportacionConversos({ token }) {
  const [mes, actual] = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Montevideo', month: 'numeric', year: 'numeric'
  }).format(new Date()).split('/').map(Number)
  const [params] = useSearchParams()
  const solicitado = Number(params.get('year'))
  const [year, setYear] = useState(solicitado >= 2026 && solicitado <= actual + 1 ? solicitado : actual)
  const [q, setQ] = useState(params.has('q') && /^[1-4]?$/.test(params.get('q'))
    ? (params.get('q') ? 'Q' + params.get('q') : '') : 'Q' + Math.ceil(mes / 3))
  const periodo = q ? year + '-' + q : String(year)
  const [ocupado, setOcupado] = useState(false)
  const [mesVisita, setMesVisita] = useState(null)
  const [manual, setManual] = useState(params.has('visitas'))
  return <div className="cargas">
    <header>
      <h1>Cargar listas</h1>
      <label>Año <select disabled={ocupado} value={year} onChange={e => setYear(Number(e.target.value))}>
        {Array.from({ length: actual - 2024 }, (_, i) => <option key={i}>{2026 + i}</option>)}
      </select></label>
      <label>Período <select disabled={ocupado} value={q} onChange={e => setQ(e.target.value)}>
        <option value="">Año completo</option>
        {['Ene – Mar', 'Abr – Jun', 'Jul – Sep', 'Oct – Dic'].map((texto, i) =>
          <option key={i} value={'Q' + (i + 1)}>Q{i + 1} · {texto}</option>)}
      </select></label>
      <Link to={'/?periodo=' + periodo + (manual && mesVisita ? '&mes=' + mesVisita : '')}>Ver indicadores →</Link>
    </header>
    <div className="cargas-modo">
      <button disabled={ocupado} aria-pressed={!manual} onClick={() => setManual(false)}>Archivos</button>
      <button disabled={ocupado} aria-pressed={manual} onClick={() => setManual(true)}>Visitas mensuales · Registro manual</button>
    </div>
    <div hidden={manual}>
      <Cargas key={periodo} periodo={periodo} token={token} ocupado={ocupado} setOcupado={setOcupado} />
    </div>
    {manual && <fieldset disabled={ocupado}><RegistroManual key={periodo} periodo={periodo} year={year}
      token={token} setOcupado={setOcupado} mesInicial={mesVisita} alCambiarMes={setMesVisita} /></fieldset>}
  </div>
}

function RegistroManual({ periodo, year, token, setOcupado, mesInicial, alCambiarMes }) {
  const [plan, setPlan] = useState(null)
  const [nombre, setNombre] = useState('')
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const url = API_BASE + '/api/metas/' + year
  useEffect(() => {
    const controller = new AbortController()
    axios.get(url, { signal: controller.signal })
      .then(({ data }) => setPlan({ ...data, year }))
      .catch(() => {
        if (!controller.signal.aborted) setError('No se pudieron cargar las unidades. Volvé a abrir el registro.')
      })
    return () => controller.abort()
  }, [url, year])

  if (!plan) return <p role="status">{error || 'Cargando unidades…'}</p>
  const asignadas = plan.metas.visitas?.unidades || {}
  const disponibles = [...new Set([...Object.keys(plan.reales), ...Object.keys(plan.unidades)])]
    .filter(unidad => unidad !== 'Sin unidad registrada' && !Object.hasOwn(asignadas, unidad))
  async function agregar(nombres) {
    const unidades = { ...asignadas, ...Object.fromEntries(nombres.map(n => [n, 100])) }
    const metas = { ...iniciales, ...plan.metas, visitas: { unit: '%', meta: 100, unidades } }
    setGuardando(true)
    setOcupado(true)
    setError('')
    try {
      const { data } = await axios.put(url, { metas, version: plan.version, unidades: plan.unidades },
        { headers: { Authorization: 'Bearer ' + token } })
      setPlan({ ...plan, metas, version: data.version })
      setNombre('')
    } catch (err) {
      setError(err.response?.status === 409 ? 'El plan cambió. Volvé a abrir el registro.' : 'No se pudo agregar la unidad.')
    } finally {
      setGuardando(false)
      setOcupado(false)
    }
  }
  return <fieldset disabled={guardando}>
    <Visitas plan={plan} periodo={periodo} token={token} setOcupado={setOcupado}
      mesInicial={mesInicial} alCambiarMes={alCambiarMes}
      actualizar={visitas => setPlan(prev => ({ ...prev, visitas }))} />
    <div className="cargas-modo">
      <input aria-label="Nombre de la unidad" placeholder="Nombre de la unidad" maxLength={200}
        value={nombre} list="unidades-visitas" onChange={e => setNombre(e.target.value)} />
      <datalist id="unidades-visitas">{disponibles.map(n => <option key={n} value={n} />)}</datalist>
      <button disabled={!nombre.trim() || Object.hasOwn(asignadas, nombre.trim())}
        onClick={() => agregar([nombre.trim()])}>Agregar unidad a {year}</button>
      {!!disponibles.length && <button onClick={() => agregar(disponibles)}>
        Incorporar las {disponibles.length} unidades disponibles
      </button>}
    </div>
    {error && <p role="alert">{error}</p>}
  </fieldset>
}

function Cargas({ periodo, token, ocupado, setOcupado }) {
  const [revision, setRevision] = useState(null)
  const [archivos, setArchivos] = useState({})
  const [lote, setLote] = useState([])
  const [mensajes, setMensajes] = useState({})
  const [resultados, setResultados] = useState([])
  const [asistencia, setAsistencia] = useState(null)
  const [texto, setTexto] = useState('')
  const [leyendo, setLeyendo] = useState(true)
  const resumen = getMinisteringSummary(parseMinisteringText(texto))

  useEffect(() => {
    const controller = new AbortController()
    axios.get(API_BASE + MINISTERING_API_PATH, { params: { periodo }, signal: controller.signal })
      .then(({ data }) => setTexto(data.text || ''))
      .catch(() => {
        if (!controller.signal.aborted) setMensajes(prev => ({ ...prev,
          ministracion: { error: true, texto: 'No se pudo consultar el texto guardado.' } }))
      }).finally(() => setLeyendo(false))
    return () => controller.abort()
  }, [periodo])

  function mensaje(tipo, valor) {
    setMensajes(prev => ({ ...prev, [tipo]: valor }))
  }

  async function importar(tipo, archivo) {
    const config = { params: { periodo } }
    if (tipo === 'valientes') {
      if (!/\.pdf$/i.test(archivo.name)) throw new Error('Seleccioná un PDF de Valientes.')
      const { leerValientes } = await import('../utils/leerValientes')
      const paginas = await leerValientes(archivo, texto => mensaje(tipo, { texto }))
      const resultado = await new Promise(resolve => setRevision({ paginas, resolve }))
      setRevision(null)
      if (!resultado) throw new Error('Revisión cancelada. No se guardaron cambios.')
      return resultado.total + ' valientes · ' + resultado.unidades + ' unidades'
    }
    if (tipo === 'ministracion') {
      const text = archivo ? await archivo.text() : texto
      if (!text.trim()) throw new Error('El texto está vacío.')
      await axios.post(API_BASE + MINISTERING_API_PATH, { text }, config)
      setTexto(text)
      return 'Entrevistas guardadas'
    }
    const fd = new FormData()
    fd.append('file', archivo)
    if (tipo === 'bautismosPrimaria') {
      const { data } = await axios.post(API_BASE + '/api/valientes/bautismos', fd, {
        ...config, headers: { Authorization: 'Bearer ' + token }
      })
      return data.total + ' bautismos verificados' + (data.revisar.length
        ? ' · Revisar filas de datos: ' + data.revisar.join(', ') : '')
    }
    const ruta = tipo === 'conversos' ? 'conversos/import' : tipo + '/upload'
    const { data } = await axios.post(API_BASE + '/api/' + ruta, fd, config)
    if (tipo === 'conversos') notificarImportacionConversos(data)
    if (tipo === 'asistencia') setAsistencia(data.desglose)
    const cantidad = data.total ?? data.importados
    const aviso = data.advertencias?.length ? ' · ' + data.advertencias.length + ' avisos' : ''
    const servicio = data.mision_servicio ? ' · ' + data.mision_servicio + ' de servicio' : ''
    return cantidad + (tipo === 'asistencia' ? ' asistentes' : ' registros') + servicio + aviso
  }

  async function procesar(individual) {
    const pendientes = individual ? [archivos[individual]] : [...lote].sort((a, b) =>
      Number(detectar(a.name) === 'bautismosPrimaria') - Number(detectar(b.name) === 'bautismosPrimaria'))
    const tipos = new Set()
    setOcupado(true)
    if (!individual) setResultados([])
    try {
      for (const archivo of pendientes) {
        const tipo = individual || detectar(archivo.name)
        let resultado
        try {
          if (!tipo) throw new Error('Tipo desconocido. Usá la carga individual.')
          if (tipos.has(tipo)) throw new Error('Ya hay una lista de este tipo en el lote.')
          tipos.add(tipo)
          mensaje(tipo, { texto: 'Procesando…' })
          const detalle = await importar(tipo, archivo)
          resultado = { texto: detalle + ' · ' + periodo }
          setArchivos(prev => ({ ...prev, [tipo]: null }))
        } catch (error) {
          const detalle = error.response?.data?.detail
          resultado = { error: true, texto: typeof detalle === 'string' ? detalle : error.message }
        }
        if (tipo) mensaje(tipo, resultado)
        if (!individual) setResultados(prev => {
          const actualizados = [...prev]
          actualizados[lote.indexOf(archivo)] = resultado
          return actualizados
        })
      }
    } finally {
      setOcupado(false)
    }
  }

  return <fieldset disabled={ocupado}>
    {revision && <RevisionValientes paginas={revision.paginas} token={token} periodo={periodo}
      cerrar={() => revision.resolve(null)} confirmar={revision.resolve} />}
    <section className="cargas-lote">
      <div><h2>Carga masiva · {periodo}</h2>
        <p>Un archivo por tipo. Incluí el tipo de lista en el nombre. Cada carga reemplaza los datos del período elegido.</p></div>
      <SelectorArchivo multiple aceptar={formatos + ',.txt'} archivos={lote}
        elegir={files => { setLote(files); setResultados([]) }} />
      <button disabled={!lote.length || leyendo} onClick={() => procesar()}>Procesar todo</button>
      {!!lote.length && <div className="cargas-resultados" role="status">
        {lote.map((file, i) => <span key={i} className={resultados[i]?.error ? 'fallo' : ''}>
          {file.name} · {resultados[i]?.texto || listas[detectar(file.name)]?.[0] || 'Tipo desconocido'}
        </span>)}
      </div>}
    </section>
    <div className="cargas-grid">
      {Object.entries(listas).map(([tipo, [titulo, aceptar, descripcion]]) => {
        const archivo = archivos[tipo]
        const ministerio = tipo === 'ministracion'
        const estado = mensajes[tipo]
        return <section key={tipo}>
          <h2>{titulo}</h2>
          <p>{descripcion}</p>
          <div className="cargas-fila">
            <SelectorArchivo aceptar={aceptar} archivos={archivo ? [archivo] : []}
              elegir={files => {
                setArchivos(prev => ({ ...prev, [tipo]: files[0] }))
                if (tipo === 'asistencia') setAsistencia(null)
                mensaje(tipo, null)
              }} />
            <button disabled={(!archivo && !(ministerio && texto.trim())) || (ministerio && leyendo)}
              onClick={() => procesar(tipo)}>{ministerio ? 'Guardar' : tipo === 'valientes' ? 'Revisar' : 'Importar'}</button>
          </div>
          <small>{aceptar.replaceAll('.', '').replaceAll(',', ' · ').toUpperCase()}</small>
          {tipo === 'asistencia' && asistencia && !estado?.error && <details>
            <summary>Asistencia por unidad</summary>
            {Object.entries(asistencia).map(([nombre, cantidad]) =>
              <p key={nombre}>{nombre} · {cantidad}</p>)}
          </details>}
          {ministerio && <details><summary>Pegar texto · {resumen.overallPercent} %</summary>
            <textarea rows="4" aria-label="Entrevistas de ministración" value={texto} disabled={leyendo}
              onChange={e => {
                setTexto(e.target.value)
                setArchivos(prev => ({ ...prev, ministracion: null }))
                mensaje(tipo, null)
              }} />
            <p>Hombres {resumen.brothersRatio} · Mujeres {resumen.sistersRatio}</p>
            <button type="button" onClick={() => {
              setTexto('')
              setArchivos(prev => ({ ...prev, ministracion: null }))
              mensaje(tipo, null)
            }}>Limpiar texto</button>
          </details>}
          {estado && <p role="status" className={estado.error ? 'fallo' : 'correcto'}>{estado.texto}</p>}
        </section>
      })}
    </div>
  </fieldset>
}
