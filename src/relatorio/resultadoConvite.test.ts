import { describe, expect, it } from 'vitest'
import type { Finding, ViewResult } from '../pose/types'
import { linkVoltarWhatsApp, resumoConvite } from './resultadoConvite'

const achado = (id: string, status: Finding['status'], extra: Partial<Finding> = {}): Finding =>
  ({ id, title: id, value: '1°', status, detail: '', exercises: [], ...extra })
const vista = (view: ViewResult['view'], findings: Finding[]): ViewResult => ({ view, image: '', width: 1, height: 1, landmarks: [], findings })

describe('resultado na página do convite', () => {
  it('dá nota e até 3 pontos, alertas primeiro e sem repetir', () => {
    const r = resumoConvite([
      vista('frente', [achado('Ombros', 'atencao', { correcao: 'ombroElevado', lado: 'direito' }), achado('Quadril', 'ok')]),
      vista('costas', [achado('Ombros', 'atencao', { correcao: 'ombroElevado', lado: 'direito' })]),
      vista('lateral-esquerda', [achado('Posição da cabeça', 'alerta', { correcao: 'cabecaAnteriorizada' })]),
      vista('lateral-direita', [achado('Joelhos', 'atencao', { correcao: 'joelhoHiperestendido' }), achado('Tronco', 'atencao')]),
    ])
    expect(r.completa).toBe(true)
    expect(typeof r.score).toBe('number')
    expect(r.pontos).toHaveLength(3)
    expect(r.pontos[0]).toMatch(/\(lateral esquerda\)$/)
    expect(r.pontos.filter((p) => p.startsWith('Ombro elevado'))).toHaveLength(1)
  })

  it('sem as 4 vistas não dá nota', () => {
    const r = resumoConvite([vista('frente', [achado('Ombros', 'alerta', { correcao: 'ombroElevado' })])])
    expect(r.completa).toBe(false)
    expect(r.score).toBeNull()
    expect(r.pontos).toEqual([])
  })

  it('volta para o WhatsApp do FormaCerta com a mensagem pronta', () => {
    expect(linkVoltarWhatsApp()).toMatch(/^https:\/\/wa\.me\/551153040224\?text=/)
  })
})
