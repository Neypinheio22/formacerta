import { describe, expect, it } from 'vitest'
import { diasDoTeste, etapaDoTeste, mesesDeGraca, reais, textoDoTeste } from './teste'

const H = 3600_000
const inicio = new Date('2026-12-07T12:00:00Z')
const fim = new Date(inicio.getTime() + 7 * 24 * H)
const em = (horas: number) => new Date(inicio.getTime() + horas * H)

describe('etapaDoTeste (7 dias)', () => {
  it('manda cada mensagem só na janela dela', () => {
    expect(etapaDoTeste(inicio, fim, em(0))).toBeNull()
    expect(etapaDoTeste(inicio, fim, em(0.5))).toBe('dia1')
    expect(etapaDoTeste(inicio, fim, em(23))).toBe('dia1')
    expect(etapaDoTeste(inicio, fim, em(30))).toBeNull()
    expect(etapaDoTeste(inicio, fim, em(50))).toBe('dia3')
    expect(etapaDoTeste(inicio, fim, em(80))).toBeNull()
    expect(etapaDoTeste(inicio, fim, em(100))).toBe('dia5')
    expect(etapaDoTeste(inicio, fim, em(130))).toBeNull()
    expect(etapaDoTeste(inicio, fim, em(150))).toBe('ultimo')
    expect(etapaDoTeste(inicio, fim, em(169))).toBeNull()
  })

  it('teste curto não repete nem manda fora de hora', () => {
    const curto = new Date(inicio.getTime() + 3 * 24 * H)
    expect(etapaDoTeste(inicio, curto, em(1))).toBe('dia5')
    expect(etapaDoTeste(inicio, curto, em(30))).toBeNull()
    expect(etapaDoTeste(inicio, curto, em(60))).toBe('ultimo')
  })
})

describe('textos', () => {
  it('formata preço como nos textos aprovados', () => {
    expect(reais(24.9)).toBe('R$ 24,90')
    expect(reais(249)).toBe('R$ 249')
    expect(mesesDeGraca(24.9, 249)).toBe(2)
    expect(mesesDeGraca(24.9, 298.8)).toBe(0)
  })

  it('usa os dias e preços do sistema', () => {
    const precos = { mensal: 24.9, anual: 249 }
    expect(diasDoTeste(inicio, fim)).toBe(7)
    expect(textoDoTeste('dia1', 7, precos)).toContain('Seus 7 dias de Aluno Pro começaram! 🔥')
    expect(textoDoTeste('dia3', 7, precos)).toContain('aba de evolução')
    expect(textoDoTeste('dia5', 7, precos)).toBe('Seu teste do Aluno Pro acaba em 2 dias.\nSe quiser continuar, é R$ 24,90 por mês. Ou R$ 249 por ano, que sai como 2 meses de graça.\nQuer que eu te mande o Pix por aqui?')
    expect(textoDoTeste('ultimo', 7, precos)).toContain('mensal (R$ 24,90) ou anual (R$ 249)')
    expect(textoDoTeste('dia5', 7, { mensal: 30, anual: 360 })).not.toContain('de graça')
  })

  it('nunca usa a palavra diagnóstico', () => {
    for (const e of ['dia1', 'dia3', 'dia5', 'ultimo'] as const) expect(textoDoTeste(e, 7, { mensal: 24.9, anual: 249 })).not.toMatch(/diagn/i)
  })
})
