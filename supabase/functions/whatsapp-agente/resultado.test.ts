import { describe, expect, it } from 'vitest'
import { resultadoPronto, textoPontuacao, textoResultado } from './resultado'

describe('resultado da avaliação pelo WhatsApp', () => {
  it('só devolve nota com leitura completa', () => {
    expect(resultadoPronto({ completa: true, score: 72 })).toBe(true)
    expect(resultadoPronto({ completa: false, score: null })).toBe(false)
    expect(resultadoPronto({ completa: true, score: null })).toBe(false)
    expect(resultadoPronto(null)).toBe(false)
    expect(resultadoPronto({ completa: true, score: 140 })).toBe(false)
  })

  it('usa as mesmas faixas do relatório', () => {
    expect(textoPontuacao(90)).toBe('Postura muito boa')
    expect(textoPontuacao(70)).toBe('Alguns pontos para ajustar')
    expect(textoPontuacao(40)).toBe('Vale focar na correção')
  })

  it('manda nota, até 3 pontos, aviso de triagem e convite', () => {
    const t = textoResultado('Ana Maria', 71.6, ['Ombro elevado (frente)', 'Cabeça à frente (lateral)', 'Joelho para dentro (frente)', 'Quarto'], 7)
    expect(t).toContain('Ana, sua avaliação')
    expect(t).toContain('*Nota: 72 de 100*')
    expect(t).toContain('• Joelho para dentro (frente)')
    expect(t).not.toContain('Quarto')
    expect(t).toContain('triagem pelas fotos, não um diagnóstico')
    expect(t).toContain('7 dias grátis, sem pagar nada agora')
  })

  it('sem pontos e sem dias grátis', () => {
    const t = textoResultado('', 95, [], 0)
    expect(t).toContain('Sua avaliação')
    expect(t).toContain('Nenhum desvio importante')
    expect(t).not.toContain('dias grátis')
  })
})
