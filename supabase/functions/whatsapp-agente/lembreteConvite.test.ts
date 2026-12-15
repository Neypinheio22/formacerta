import { describe, expect, it } from 'vitest'
import { deveLembrarConvite, LEMBRETE_CONVITE, type SituacaoLembreteConvite } from './lembreteConvite'

const agora = Date.parse('2026-12-15T15:00:00Z')
const horasAtras = (h: number) => new Date(agora - h * 3600_000).toISOString()
const base = (): SituacaoLembreteConvite => ({
  agora,
  ultimaEntradaEm: horasAtras(3),
  ultimoAutor: 'robo',
  etapa: 'novo',
  convite: { enviado_em: null, expira_em: horasAtras(-24 * 6), lembrete_convite_em: null },
})

describe('lembrete do convite', () => {
  it('manda para quem recebeu o botão e sumiu há algumas horas', () => {
    expect(deveLembrarConvite(base())).toBe(true)
  })
  it('espera 2 horas e não passa de 20 horas', () => {
    expect(deveLembrarConvite({ ...base(), ultimaEntradaEm: horasAtras(1) })).toBe(false)
    expect(deveLembrarConvite({ ...base(), ultimaEntradaEm: horasAtras(21) })).toBe(false)
  })
  it('não manda se já mandou as fotos, já foi lembrado ou o convite venceu', () => {
    expect(deveLembrarConvite({ ...base(), convite: { ...base().convite!, enviado_em: horasAtras(2) } })).toBe(false)
    expect(deveLembrarConvite({ ...base(), convite: { ...base().convite!, lembrete_convite_em: horasAtras(1) } })).toBe(false)
    expect(deveLembrarConvite({ ...base(), convite: { ...base().convite!, expira_em: horasAtras(1) } })).toBe(false)
    expect(deveLembrarConvite({ ...base(), convite: null })).toBe(false)
  })
  it('não manda se a pessoa respondeu depois do robô ou a conversa fechou', () => {
    expect(deveLembrarConvite({ ...base(), ultimoAutor: 'entrada' })).toBe(false)
    expect(deveLembrarConvite({ ...base(), ultimoAutor: 'humano' })).toBe(false)
    expect(deveLembrarConvite({ ...base(), etapa: 'perdido' })).toBe(false)
  })
  it('fala da nota na hora e não diz diagnóstico', () => {
    expect(LEMBRETE_CONVITE).toContain('nota de 0 a 100 sai na hora')
    expect(LEMBRETE_CONVITE.toLowerCase()).not.toContain('diagnóstico')
  })
})
