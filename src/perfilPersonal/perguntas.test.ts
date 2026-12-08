import { describe, expect, it } from 'vitest'
import { ETAPAS, LETRAS, PERGUNTAS, TOTAL, etapaDa, leitura, limpar, percentual, primeiraEmAberto } from './perguntas'

describe('Perfil do Personal', () => {
  it('tem 16 perguntas em 5 etapas, numeradas em ordem, com 4 alternativas', () => {
    expect(TOTAL).toBe(16)
    expect(ETAPAS).toHaveLength(5)
    expect(PERGUNTAS.map((p) => p.numero)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1))
    for (const p of PERGUNTAS) expect(Object.keys(p.alternativas)).toEqual(LETRAS)
  })

  it('calcula percentual e a próxima pergunta em aberto', () => {
    expect(percentual({})).toBe(0)
    expect(primeiraEmAberto({})).toBe(1)
    expect(percentual({ 1: 'A', 2: 'B', 3: 'C', 4: 'D' })).toBe(25)
    expect(primeiraEmAberto({ 1: 'A', 2: 'B', 4: 'D' })).toBe(3)
    expect(etapaDa(9).numero).toBe(3)
  })

  it('descarta letras e perguntas inválidas vindas do banco', () => {
    expect(limpar({ 1: 'A', 2: 'Z', 99: 'B', 16: 'D' })).toEqual({ 1: 'A', 16: 'D' })
    expect(limpar(null)).toEqual({})
  })

  it('monta a leitura para o administrador', () => {
    const textos = leitura({ 1: 'A', 2: 'B', 7: 'D', 15: 'B', 16: 'B' }).map((s) => s.texto)
    expect(textos).toContain('Começando a carreira')
    expect(textos).toContain('Sem app de treino hoje')
    expect(textos).toContain('Demora para montar treino')
    expect(textos).toContain('Quer testar')
    expect(textos).toContain('Pediu demonstração por vídeo')
  })
})
