import { describe, expect, it, vi } from 'vitest'
import { avaliarFotoRecebida, avaliarPontos, pontosValidos } from './avaliarFotos'
import { analyzeView } from './analysis'
import { LM, VIEWS, type Point } from './types'

function pontos(): Point[] {
  const p = Array.from({ length: 33 }, () => ({ x: .5, y: .5, visibility: .99 }))
  for (const [id, x, y] of [[LM.orelhaEsq,.54,.11],[LM.orelhaDir,.46,.11],[LM.ombroEsq,.6,.25],[LM.ombroDir,.4,.25],[LM.quadrilEsq,.56,.52],[LM.quadrilDir,.44,.52],[LM.joelhoEsq,.56,.72],[LM.joelhoDir,.44,.72],[LM.tornozeloEsq,.56,.92],[LM.tornozeloDir,.44,.92]]) p[id] = { x,y,visibility:.99 }
  return p
}
describe('análise das fotos recebidas', () => {
  it('calcula os mesmos achados do fluxo normal nas quatro vistas', () => {
    for (const { id: view } of VIEWS) {
      const landmarks = pontos()
      const foto = { view, width: 720, height: 1280, image: 'foto', landmarks }
      expect(avaliarPontos(foto, landmarks)?.findings).toEqual(analyzeView(view, landmarks,720,1280))
    }
  })
  it('reabre pontos salvos sem baixar nem executar o detector novamente', async () => {
    const detectar=vi.fn()
    const foto={view:'frente' as const,image:'foto',width:720,height:1280,landmarks:pontos()}
    const resultado=await avaliarFotoRecebida(foto,detectar)
    expect(resultado.landmarks).toHaveLength(33)
    expect(resultado.findings.length).toBeGreaterThan(0)
    expect(detectar).not.toHaveBeenCalled()
  })
  it('rejeita pontos incompletos, não finitos ou fora dos limites', () => {
    expect(pontosValidos(pontos().slice(1))).toBeNull()
    expect(pontosValidos(pontos().map((p,i)=>i===0?{...p,x:NaN}:p))).toBeNull()
    expect(pontosValidos(pontos().map((p,i)=>i===0?{...p,visibility:2}:p))).toBeNull()
  })
  it('não inventa resultados quando o corpo está cortado', () => {
    const landmarks=pontos(); landmarks[LM.tornozeloEsq].visibility=.1
    expect(avaliarPontos({view:'frente',width:720,height:1280,image:'foto'},landmarks)).toBeNull()
  })
})
