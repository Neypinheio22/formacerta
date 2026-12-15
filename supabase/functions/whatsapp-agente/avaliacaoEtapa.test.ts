import { describe, expect, it } from 'vitest'
import { mensagemStatusAvaliacao, triagemEtapaAvaliacao, type TurnoTriagem } from './triagem'
const bot = (texto: string): TurnoTriagem => ({ autor: 'robo', texto })
const lead = (texto: string): TurnoTriagem => ({ autor: 'entrada', texto })
const convite = bot('Sua avaliação postural é grátis. Toque no botão da avaliação.')
const fotos = bot('Tire as 4 fotos e toque em Enviar avaliação.')
const rota = (texto: string, antes = convite) => triagemEtapaAvaliacao([antes, lead(texto)])

describe('triagem por etapa da avaliação', () => {
  it('responde preço no contexto da avaliação sem oferecer Pro', () => {
    expect(rota('E quanto?')).toEqual({ tipo:'resposta', texto:'A avaliação postural é grátis. Não precisa pagar nem criar conta.' })
    expect(rota('E quanto?', bot('Quer saber mais do Aluno Pro?'))).toBeNull()
    expect(rota('Quanto custa o Pro?')).toBeNull()
  })
  it.each(['Pode md as fotos', 'Pode me mandar as fotos?', 'Posso mandar as fotos aqui?'])('esclarece %s', texto => {
    expect(rota(texto, fotos)).toMatchObject({ tipo:'resposta', texto:expect.stringContaining('exemplos') })
  })
  it('trata botão e falha sem repetir o tutorial', () => {
    const a = rota('Que botão?')
    const b = rota('Tá indo  não', bot('É o botão Avaliação grátis.'))
    expect(a).toMatchObject({ tipo:'resposta', texto:expect.stringContaining('Você consegue ver') })
    expect(b).toMatchObject({ tipo:'resposta', texto:expect.stringContaining('Chrome ou Safari') })
    expect(triagemEtapaAvaliacao([convite, bot('Abra o botão pelo Chrome ou Safari.'), lead('Não abre')])).toMatchObject({ tipo:'resposta', texto:expect.stringContaining('Qual aviso') })
  })
  it('distingue abertura de envio e reconhece abreviações e erros comuns', () => {
    expect(triagemEtapaAvaliacao([convite, bot('Vamos tentar abrir o botão no Chrome ou Safari.'), lead('Foi')])).toMatchObject({ tipo:'resposta', texto:expect.stringContaining('quando terminar as fotos') })
    for (const texto of ['Protinho', 'Prontinho!', 'Enviei', 'Foi']) expect(rota(texto,fotos)).toEqual({ tipo:'verificar_envio' })
    expect(rota('Foi',bot('Tentou fazer login?'))).toBeNull()
    expect(triagemEtapaAvaliacao([{autor:'humano',texto:fotos.texto},lead('Enviei')])).toBeNull()
  })
  it('não confirma recebimento quando não registrado ou impossível de consultar', () => {
    expect(mensagemStatusAvaliacao('recebida')).toContain('entrou no sistema')
    expect(mensagemStatusAvaliacao('pendente')).toContain('ainda não apareceu')
    expect(mensagemStatusAvaliacao('indisponivel')).toContain('Não consegui conferir')
  })
})
