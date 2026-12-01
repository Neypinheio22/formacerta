import { describe, expect, it } from 'vitest'
import { analiseCompleta, secaoWhatsApp } from './avaliacaoWhatsApp'
import { VIEWS, type ViewResult } from '../pose/types'

const views = VIEWS.map(({ id }) => ({ view: id, image: '', width: 720, height: 1280, landmarks: [], findings: [{ id: 'teste', title: 'Ombros', value: '0°', status: 'ok', detail: 'Alinhados', exercises: [] }] })) as ViewResult[]
describe('relatório recebido pelo WhatsApp', () => {
  it('não atribui nota perfeita a fotos sem leitura', () => {
    const fotos = views.map((v) => ({ ...v, findings: [] }))
    expect(analiseCompleta(fotos)).toBe(false)
    const s = secaoWhatsApp('id', '2026-12-01', fotos)
    expect(s.linhas.some((l) => l.rotulo === 'Pontuação')).toBe(false)
    expect(s.textos.join(' ')).toContain('Não foi atribuída pontuação')
  })
  it('não mistura análise parcial com relatório completo', () => {
    expect(analiseCompleta(views.slice(1))).toBe(false)
    expect(analiseCompleta(views.map((v, i) => i === 2 ? { ...v, findings: [] } : v))).toBe(false)
  })
  it('reutiliza o relatório do app quando as quatro leituras estão completas', () => {
    expect(analiseCompleta(views)).toBe(true)
    expect(secaoWhatsApp('id', '2026-12-01', views).linhas.some((l) => l.rotulo === 'Pontuação')).toBe(true)
  })
})
