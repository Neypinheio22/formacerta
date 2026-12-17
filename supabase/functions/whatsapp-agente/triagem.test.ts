import { describe, expect, it } from 'vitest'
import { BOAS_VINDAS, cicloDeSaudacao, deveMandarBoasVindas, deveEncaminharAudio, deveEncaminharMidia, falhaTecnicaRepetida, orientacaoContraRepeticao, pediuAvaliacaoGratis, recebeuEmailParaAcesso, respostaDireta, respostaInicialLead, videoTutorialJaEnviado, VIDEO_TUTORIAL_MARCA, type TurnoTriagem } from './triagem'

const entrada = (texto: string): TurnoTriagem => ({ autor: 'entrada', texto })
const robo = (texto: string): TurnoTriagem => ({ autor: 'robo', texto })

describe('triagem do WhatsApp', () => {
  it('responde com convite curto ao primeiro pedido genérico', () => {
    const resposta = respostaInicialLead([entrada('Olá! Posso ter mais informações sobre isso?')], 'Joan Pereira')
    expect(resposta).toContain('Olá, Joan!')
    expect(resposta).toContain('primeira avaliação é grátis')
    expect(resposta).toContain('envie o botão')
    expect(resposta).toContain('sem cadastro')
    expect(resposta!.length).toBeLessThan(430)
  })

  it('orienta diretamente quem pergunta como fazer avaliação grátis', () => {
    const resposta = respostaInicialLead([entrada('Como faço minha avaliação grátis?')], 'Ana')
    expect(resposta).toBeNull() // O agente envia o convite pela ferramenta.
  })

  it('não pede novo cadastro quando usuário informa já ter conta', () => {
    const resposta = respostaInicialLead([entrada('Já fiz o cadastro')], 'Ana')
    expect(resposta).toContain('Você já conseguiu entrar')
    expect(resposta).not.toContain('Criar conta')
  })

  it('explica brevemente como funciona a avaliação postural', () => {
    const resposta = respostaInicialLead([entrada('Como funciona a avaliação de postura?')], 'João')
    expect(resposta).toContain('fotos de frente, costas e dos dois lados')
    expect(resposta).toContain('avaliação clínica')
  })

  it('não substitui uma resposta sobre preço, cadastro ou mensagens posteriores', () => {
    expect(respostaInicialLead([entrada('Como funciona o plano e o preço?')], 'José')).toBeNull()
    expect(respostaInicialLead([entrada('Quero informações sobre cadastro')], 'José')).toBeNull()
    expect(respostaInicialLead([entrada('Oi')], 'José')).toBeNull()
    expect(respostaInicialLead([entrada('Quero saber mais'), robo('Como posso ajudar?')], 'José')).toBeNull()
  })

  it('não insere nome inválido no texto', () => {
    const resposta = respostaInicialLead([entrada('Quero saber mais')], '123 😄')
    expect(resposta).toMatch(/^Olá!/)
  })

  it('direciona áudio sem transcrição ao humano, sem afetar mensagens de texto', () => {
    expect(deveEncaminharAudio('audio', '')).toBe(true)
    expect(deveEncaminharAudio('audio', 'Transcrição recebida')).toBe(false)
    expect(deveEncaminharAudio('text', '')).toBe(false)
  })

  it('encaminha fotos, vídeos e documentos não interpretados sem prender a pessoa em perguntas', () => {
    for (const tipo of ['audio', 'image', 'video', 'document']) expect(deveEncaminharMidia(tipo, '')).toBe(true)
    expect(deveEncaminharMidia('text', 'Não abre')).toBe(false)
    expect(deveEncaminharMidia('audio', 'Áudio transcrito')).toBe(false)
    expect(deveEncaminharMidia('sticker', '')).toBe(false)
  })

  it('chama a equipe após duas tentativas técnicas que não resolveram', () => {
    const h = [robo('Abra o botão da avaliação.'), entrada('Não abre'), robo('Abra o link no Chrome.'), entrada('Ainda não abre')]
    expect(falhaTecnicaRepetida(h)).toBe(true)
    expect(falhaTecnicaRepetida(h.slice(0, 2))).toBe(false)
    expect(falhaTecnicaRepetida([...h, entrada('Consegui abrir')])).toBe(false)
    expect(falhaTecnicaRepetida([...h.slice(0, 2), {autor: 'humano', texto: 'Tente abrir o botão agora.'}, entrada('Não abre')])).toBe(false)
    expect(falhaTecnicaRepetida([robo('Quer avaliação?'), entrada('Não'), robo('Quer um treino?'), entrada('Não')])).toBe(false)
    expect(falhaTecnicaRepetida([robo('Como está o agachamento?'), entrada('Não consigo fazer agachamento')])).toBe(false)
  })

  it('impede repetir perguntas de classificação após duas tentativas', () => {
    const h = [entrada('Olá'), robo('É aluno ou personal?'), entrada('Oi ❤️'), robo('Você é aluna ou personal?'), entrada('Oi 😘')]
    expect(orientacaoContraRepeticao(h)).toContain('Não repita essa classificação')
    expect(orientacaoContraRepeticao([entrada('Olá'), robo('É aluno ou personal?')])).toBe('')
  })
})

describe('objetividade com os pedidos reais dos contatos', () => {
  it('responde ao anúncio com benefício, uma pergunta e sem despejar o catálogo', () => {
    const resposta = respostaDireta([entrada('O que o FormaCerta analisa no meu treino?')])!
    expect(resposta).toContain('postura por fotos')
    expect(resposta).toContain('agachamento por vídeo')
    expect(resposta.split(/\s+/).length).toBeLessThanOrEqual(60)
    expect(resposta.match(/\?/g)).toHaveLength(1)
    expect(resposta).not.toContain('Você é aluno')
  })

  it.each(['Preciso de treinos', 'Quero um treino montado por um personal', 'Com treino d glúteo', 'Quero treino personalizado'])('conduz o pedido de ficha sem confundir com PRO: %s', (pedido) => {
    const resposta = respostaDireta([entrada(pedido)])!
    expect(resposta).toContain('contratada à parte do PRO')
    expect(resposta).toContain('casa ou na academia?')
    expect(resposta.split(/\s+/).length).toBeLessThanOrEqual(60)
    expect(resposta.match(/\?/g)).toHaveLength(1)
  })

  it('não repete local informado, nem substitui preço ou dúvida de suporte por oferta', () => {
    expect(respostaDireta([entrada('Eu malho em academia'), robo('Como posso ajudar?'), entrada('Preciso de treinos')])).toBeNull()
    for (const pedido of ['Qual o valor do personal?', 'Não consigo abrir o treino', 'Quero montar treino para meus alunos', 'Já mandei as fotos', 'Quero cancelar o PRO', 'Estou com dor no agachamento']) {
      expect(respostaDireta([entrada(pedido)])).toBeNull()
    }
  })
})

describe('continuidade do atendimento', () => {
  it('continua o diagnóstico após receber o e-mail solicitado para erro de acesso', () => {
    const historico = [
      entrada('Não consegui entrar'),
      robo('Me manda o e-mail que você usou no cadastro que eu confiro o acesso.'),
      entrada('O meu mail é aluno@example.com'),
    ]

    expect(recebeuEmailParaAcesso(historico)).toBe(true)
    expect(recebeuEmailParaAcesso(historico.slice(1))).toBe(false)
    expect(recebeuEmailParaAcesso([entrada('Quero pagar com Pix'), ...historico.slice(1)])).toBe(false)
  })

  it('explica o canal de pagamento sem iniciar uma assinatura', () => {
    const resposta = respostaDireta([entrada('Posso pagar por aqui?')])
    expect(resposta).toContain('Pix nesta conversa')
    expect(resposta).toContain('cartão')
    expect(respostaDireta([entrada('Paguei por aqui, mas não liberou')])).toBeNull()
  })

  it('responde à saudação e depois à intenção específica', () => {
    const oi = entrada('Oi')
    const saudacao = respostaDireta([oi])
    expect(saudacao).toBe('Oi! Como posso te ajudar hoje?')
    const conversa = [oi, robo(saudacao!)]
    expect(respostaDireta([...conversa, entrada('Aprendendo fazer agachamento')])).toContain('Ver vídeo')
    expect(respostaDireta([...conversa, entrada('Fazer avaliação')])).toBeNull()
    expect(respostaDireta([...conversa, entrada('Você pode mandar um vídeo que eu faço perna segunda e quarta?')])).toContain('Qual exercício')
    expect(respostaDireta([...conversa, entrada('Pode mandar um vídeo de agachamento?')])).toContain('Ver vídeo')
    expect(respostaDireta([...conversa, entrada('Quero gravar meu agachamento')])).toBeNull()
  })
})

it('oferece o convite no pedido direto de avaliação gratuita', () => {
  expect(pediuAvaliacaoGratis('Como faço minha avaliação grátis?')).toBe(true)
  expect(pediuAvaliacaoGratis('Quero fazer uma avaliação de postura gratuita')).toBe(true)
  expect(pediuAvaliacaoGratis('Já fiz a avaliação grátis, cadê o relatório?')).toBe(false)
  expect(pediuAvaliacaoGratis('A avaliação que já fiz era grátis?')).toBe(false)
})

describe('boas-vindas do primeiro contato', () => {
  it('manda o botão somente quando a avaliação foi solicitada', () => {
    for (const t of ['Quero fazer minha avaliação grátis', 'Bom dia, quero fazer minha avaliação grátis', 'Quero fazer a avaliação postural']) {
      expect(deveMandarBoasVindas(t)).toBe(true)
    }
    expect(BOAS_VINDAS).toContain('Sua primeira avaliação postural é grátis')
    expect(BOAS_VINDAS).toContain('Quer que eu te explique como tirar as fotos?')
  })

  it('deixa o agente responder assuntos específicos', () => {
    for (const t of ['Quanto custa o plano?', 'Já tenho conta', 'Não consigo entrar', 'Sou personal', 'Quero treino de glúteos', 'O que o FormaCerta analisa no meu treino?', 'Estou com dor no joelho', '']) {
      expect(deveMandarBoasVindas(t)).toBe(false)
    }
  })
})

describe('vídeo tutorial da avaliação', () => {
  it('reconhece quando o vídeo já foi enviado na conversa', () => {
    expect(videoTutorialJaEnviado([{ autor: 'robo', texto: `${VIDEO_TUTORIAL_MARCA} Veja como tirar as fotos.` }])).toBe(true)
    expect(videoTutorialJaEnviado([{ autor: 'entrada', texto: VIDEO_TUTORIAL_MARCA }, { autor: 'robo', texto: 'Oi!' }])).toBe(false)
  })
})

describe('saudação sem oferta', () => {
  it.each(['Bom dia', 'Bom dia!', 'Oi, bom dia! 😊', 'Bom dia, tudo bem?'])('retorna apenas saudação e pergunta aberta: %s', texto => {
    expect(deveMandarBoasVindas(texto)).toBe(false)
    expect(respostaDireta([entrada(texto)])).toBe('Bom dia! Como posso te ajudar hoje?')
    expect(cicloDeSaudacao([entrada(texto), robo('Bom dia! Como posso te ajudar hoje?')])).toBe(true)
  })
  it('preserva a conversa em andamento e não perde um pedido na mesma frase', () => {
    expect(respostaDireta([entrada('Quero montar um treino'), robo('Você treina em casa ou na academia?'), entrada('Boa tarde')])).toBe('Boa tarde! Quer continuar de onde paramos ou falar de outro assunto?')
    expect(deveMandarBoasVindas('Bom dia, quero fazer minha avaliação grátis')).toBe(true)
    expect(cicloDeSaudacao([entrada('Bom dia, quero fazer minha avaliação grátis')])).toBe(false)
    expect(deveMandarBoasVindas('Bom dia! Quero montar um treino')).toBe(false)
    expect(deveMandarBoasVindas('Quero saber mais')).toBe(false)
  })
})
