import { computeScore } from '../pose/analysis'
import { recomendacao } from '../pose/recomendacoes'
import { VIEWS, type ViewResult } from '../pose/types'
import { analiseCompleta } from './avaliacaoWhatsApp'

export const WHATSAPP_FORMACERTA = '551153040224'

export type ResumoConvite = {
  completa: boolean
  score: number | null
  pontos: string[]
  views: { view: ViewResult['view']; landmarks: ViewResult['landmarks']; findings: ViewResult['findings'] }[]
}

/**
 * Leitura automática feita na própria página do convite, logo depois das fotos.
 * Nota só com as 4 vistas analisadas; até 3 pontos, os mais fortes primeiro, sem repetir.
 */
export function resumoConvite(views: ViewResult[]): ResumoConvite {
  const completa = analiseCompleta(views)
  const achados = views.flatMap((v) => v.findings.map((f) => ({ v, f }))).filter(({ f }) => f.status !== 'ok')
  achados.sort((a, b) => (a.f.status === b.f.status ? 0 : a.f.status === 'alerta' ? -1 : 1))
  const pontos: string[] = []
  for (const { v, f } of achados) {
    const nome = recomendacao(f)?.alteracao ?? f.title
    if (pontos.some((p) => p.startsWith(nome + ' ('))) continue
    const vista = (VIEWS.find((x) => x.id === v.view)?.label ?? v.view).toLowerCase()
    pontos.push(`${nome} (${vista})`.slice(0, 80))
    if (pontos.length === 3) break
  }
  return {
    completa,
    score: completa ? computeScore(views.flatMap((v) => v.findings)) : null,
    pontos: completa ? pontos : [],
    views: views.map(({ view, landmarks, findings }) => ({ view, landmarks, findings })),
  }
}

export function linkVoltarWhatsApp() {
  return `https://wa.me/${WHATSAPP_FORMACERTA}?text=${encodeURIComponent('Vi minha nota! Quero começar o teste do Aluno Pro.')}`
}
