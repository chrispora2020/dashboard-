import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { createWorker, PSM } from 'tesseract.js'
import workerPath from 'tesseract.js/dist/worker.min.js?url'
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import idioma from '@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz?url'
import { leerRegistro } from './valientes'

GlobalWorkerOptions.workerSrc = pdfWorker

export async function leerValientes(archivo, avance) {
  const tarea = getDocument({ data: await archivo.arrayBuffer(), isEvalSupported: false })
  let worker
  try {
    const pdf = await tarea.promise
    if (pdf.numPages > 100) throw new Error('El PDF supera las 100 páginas. Dividilo por unidad.')
    const paginas = []
    for (let i = 1; i <= pdf.numPages; i++) {
      avance('Leyendo página ' + i + ' de ' + pdf.numPages)
      const pagina = await pdf.getPage(i)
      const original = pagina.getViewport({ scale: 1 })
      const viewport = pagina.getViewport({ scale: Math.min(1600 / original.width, 2400 / original.height) })
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await pagina.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
      if (!worker) {
        worker = await createWorker('spa', 1, {
          workerPath, corePath, langPath: new URL('.', new URL(idioma, location.href)).href
        })
        await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
      }
      const { data } = await worker.recognize(canvas)
      const registro = leerRegistro(data.text)
      paginas.push({ ...registro, imagen: canvas.toDataURL('image/jpeg', 0.78) })
      canvas.width = 0
      pagina.cleanup()
    }
    return paginas
  } finally {
    await worker?.terminate()
    await tarea.destroy()
  }
}
