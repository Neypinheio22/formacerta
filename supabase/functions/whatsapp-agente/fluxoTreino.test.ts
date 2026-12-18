import { describe, expect, it } from 'vitest'
import { intencaoDeTreino, podeAnexarExemploTreino, primeiroPassoDeTreino, respostaTreinoPorObjetivo, URL_EXEMPLO_TREINO } from './fluxoTreino'

describe('atendimento de treino com ficha demonstrativa', () => {
  it.each([
    ['Monte meu treino','montar'],
    ['Pode montar uma ficha para mim?', 'montar'],
    ['Quero treino de glúteos.', 'montar'],
    ['Quero melhorar meu treino', 'ajustar'],
    ['Você manda um PDF de exemplo da ficha?', 'exemplo'],
    ['Como funciona o treino?', 'exemplo'],
    ['Quero fazer minha avaliação grátis',null],
    ['Como faço o agachamento?',null],
    ['Quero me cadastrar.',null],
    ['Como vejo meu treino no app?',null],
    ['Quanto custa para montar um treino?',null],
    ['Não quero treino agora',null],
    ['Como funciona?',null],
  ] as const)('entende %s', (texto, intencao) => expect(intencaoDeTreino(texto)).toBe(intencao))

  it('abre o atendimento do pedido real sem impor avaliação', () => {
    expect(primeiroPassoDeTreino([{autor:'entrada',texto:'Monte meu treino'}], 'Monte meu treino'))
      .toEqual({intencao:'montar',pergunta:'Você treina em casa ou na academia? Qual é seu objetivo principal com o treino?'})
    expect(primeiroPassoDeTreino([], 'Quero um treino em casa para ganhar força')?.pergunta)
      .toBe('Quantos dias por semana você consegue treinar?')
  })

  it('não repete a abertura quando o objetivo já estava sendo pedido', () => {
    expect(primeiroPassoDeTreino([
      {autor:'entrada',texto:'Monte meu treino'},
      {autor:'robo',texto:'Qual é seu objetivo principal com o treino?'},
      {autor:'entrada',texto:'Quero treino de glúteos'},
    ],'Quero treino de glúteos')).toBeNull()
  })

  it('pede a ficha atual sem usar o PDF para substituir a revisão', () => {
    expect(primeiroPassoDeTreino([],'Quero revisar minha ficha')?.pergunta).toContain('sem dados pessoais')
    expect(podeAnexarExemploTreino('ajustar', false, true)).toBe(false)
  })

  it('usa somente o PDF público demonstrativo e não reanexa a quem já recebeu', () => {
    expect(URL_EXEMPLO_TREINO).toBe('https://formacerta.app.br/arquivos/Treino-A-Aluno-Exemplo.pdf')
    expect(podeAnexarExemploTreino('montar', false, true)).toBe(true)
    expect(podeAnexarExemploTreino('exemplo', false, true)).toBe(true)
    expect(podeAnexarExemploTreino('montar', true, true)).toBe(false)
    expect(podeAnexarExemploTreino('montar', false, false)).toBe(false)
  })
})

describe('documento nativo no WhatsApp', () => {
  it('envia o arquivo e a legenda no payload de documento, sem depender do PDF personalizado', async () => {
    const { vi } = await import('vitest')
    const { mandarDocumento } = await import('./whatsapp')
    const { ARQUIVO_EXEMPLO_TREINO, LEGENDA_EXEMPLO_TREINO } = await import('./fluxoTreino')
    const fetchSimulado = vi.fn(async (_url: string, _options: RequestInit) => Response.json({ messages: [{ id: 'wamid.exemplo' }] }))
    vi.stubGlobal('fetch', fetchSimulado)
    try {
      await expect(mandarDocumento('numero-teste','token-ficticio','destino-ficticio',URL_EXEMPLO_TREINO,ARQUIVO_EXEMPLO_TREINO,LEGENDA_EXEMPLO_TREINO)).resolves.toBe('wamid.exemplo')
      expect(JSON.parse(fetchSimulado.mock.calls[0][1].body as string)).toMatchObject({
        type:'document', document:{link:URL_EXEMPLO_TREINO,filename:ARQUIVO_EXEMPLO_TREINO,caption:LEGENDA_EXEMPLO_TREINO},
      })
    } finally { vi.unstubAllGlobals() }
  })
})

describe('resposta de local preserva o objetivo da conversa', () => {
  const pergunta = 'Você treina em casa ou na academia?'
  const responder = (pedido: string, bot: string, local: string) => respostaTreinoPorObjetivo([
    { autor: 'entrada', texto: pedido },
    { autor: 'robo', texto: bot },
    { autor: 'entrada', texto: local },
  ])

  it.each([['academia', 'na academia'], ['em casa', 'em casa']])('preserva o foco de cintura ao responder %s', (local, trecho) => {
    expect(responder('Como eu faço pra diminuir a barriga', 'Um personal pode montar sua rotina.\n\n' + pergunta, local))
      .toBe('Entendi, você treina ' + trecho + ' e quer reduzir a cintura. Você já segue uma ficha ou quer ajuda para montar seu treino?')
  })

  it.each(['academia', 'casa'])('preserva o foco de glúteos ao responder %s', (local) => {
    const pedido = 'Quero aumentar meus glúteos'
    const bot = respostaTreinoPorObjetivo([{ autor: 'entrada', texto: pedido }])
    expect(bot).toContain(pergunta)
    expect(responder(pedido, bot!, local)).toContain('Quais exercícios você faz hoje para glúteos?')
  })

  it('não supõe glúteos em perguntas genéricas nem impede mudança de assunto', () => {
    expect(responder('Quero melhorar meu treino', pergunta, 'academia')).toBeNull()
    expect(responder('Quero reduzir a cintura', pergunta, 'academia, quero fazer avaliação grátis')).toBeNull()
  })
})
