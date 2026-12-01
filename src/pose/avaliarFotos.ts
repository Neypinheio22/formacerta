import { analyzeView, bodyVisible } from './analysis'
import type { Point, ViewResult } from './types'

export type FotoRecebida = Pick<ViewResult, 'view' | 'image' | 'width' | 'height'> & { landmarks?: unknown }

/** Pontos da captura validada no app. Não reutiliza achados enviados pelo visitante. */
export function pontosValidos(valor: unknown): Point[] | null {
  if (!Array.isArray(valor) || valor.length !== 33) return null
  if (!valor.every((p) => p && typeof p === 'object' &&
    typeof p.x === 'number' && Number.isFinite(p.x) && Math.abs(p.x) <= 5 &&
    typeof p.y === 'number' && Number.isFinite(p.y) && Math.abs(p.y) <= 5 &&
    (p.visibility === undefined || (typeof p.visibility === 'number' && Number.isFinite(p.visibility) && p.visibility >= 0 && p.visibility <= 1)))) return null
  return valor.map(({ x, y, visibility }) => ({ x, y, visibility }))
}

export function avaliarPontos(foto: FotoRecebida, valor: unknown): ViewResult | null {
  const landmarks = pontosValidos(valor)
  if (!landmarks || !bodyVisible(foto.view, landmarks)) return null
  return { ...foto, landmarks, findings: analyzeView(foto.view, landmarks, foto.width, foto.height) }
}

/** Fotos antigas são processadas em canvas, como no CameraCapture do fluxo normal. */
export async function avaliarFotoRecebida(foto: FotoRecebida, detectar: (canvas: HTMLCanvasElement) => Promise<Point[] | null>): Promise<ViewResult> {
  const existente = avaliarPontos(foto, foto.landmarks)
  if (existente) return existente
  const imagem = new Image()
  imagem.src = foto.image
  await imagem.decode()
  const canvas = document.createElement('canvas')
  canvas.width = imagem.naturalWidth
  canvas.height = imagem.naturalHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Não foi possível preparar a foto para análise.')
  ctx.drawImage(imagem, 0, 0)
  const resultado = avaliarPontos({ ...foto, width: canvas.width, height: canvas.height }, await detectar(canvas))
  if (!resultado) throw new Error(`Não foi possível identificar o corpo inteiro na foto ${foto.view}.`)
  return resultado
}
