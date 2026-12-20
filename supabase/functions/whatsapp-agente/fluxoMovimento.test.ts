import { describe, expect, it } from 'vitest'
import { cicloDeMovimento, pediuOfertaPro, respostaSobreMovimento } from './fluxoMovimento'
import { deveMandarBoasVindas, esclarecerPedido, escolheuAvaliacaoDepoisDeEsclarecer, pediuAvaliacaoGratis, respostaDireta, type TurnoTriagem } from './triagem'
import { anexoDeFichaGluteos, cicloTreinoGluteos, intencaoDeTreino, respostaTreinoGluteos, RESPOSTA_FICHA_GLUTEOS } from './fluxoTreino'

const entrada = (texto: string): TurnoTriagem => ({ autor: 'entrada', texto })
const robo = (texto: string): TurnoTriagem => ({ autor: 'robo', texto })
const responder = (texto: string) => respostaSobreMovimento([entrada(texto)])

describe('fluxo de movimento no WhatsApp', () => {
  it.each(['Quero vê como faz agachamento certo', 'Como faço agachamento?', 'Pode mandar um vídeo de agachamento?', 'Quero ver demonstração da flexão'] )('demonstração: %s', texto => {
    const resposta = responder(texto)
    expect(resposta).toContain('Ver vídeo')
    expect(resposta?.includes('Aluno Pro')).toBe(false)
  })
  it.each(['Treino sozinha e não sei se faço certo', 'Será que estou fazendo o agachamento errado?', 'Quero gravar meu agachamento', 'Corrige meu agachamento?', 'Quero conferir meu movimento', 'Posso mandar meu vídeo aqui?'])('execução própria: %s', texto => {
    const resposta = responder(texto)
    expect(resposta).toContain('Aluno Pro')
    expect(resposta).toContain('no app')
    expect(resposta?.includes('fotos')).toBe(false)
  })
  it('pergunta o exercício e continua sem perguntar de novo', () => {
    const primeira = responder('Quero conferir meu movimento')!
    expect(primeira).toContain('Qual exercício')
    const segunda = respostaSobreMovimento([robo(primeira), entrada('Agachamento')])!
    expect(segunda).toContain('Quer que eu te explique como acessar o recurso?')
    expect(segunda.includes('Qual exercício')).toBe(false)
    const terceira = respostaSobreMovimento([robo(segunda), entrada('Sim')])
    expect(terceira).toContain('https://formacerta.app.br')
    expect(terceira).toContain('Você já tem conta no FormaCerta?')
    expect(respostaSobreMovimento([robo(segunda), entrada('Não')])?.includes('Aluno Pro')).toBe(false)
  })
  it('não trata a pergunta do anúncio nem um sim como escolha ou compra', () => {
    const primeira = responder('O que o FormaCerta analisa no meu treino?')!
    expect(primeira).toContain('um exemplo do movimento')
    const esclarece = respostaSobreMovimento([robo(primeira), entrada('sim')])!
    expect(esclarece).toContain('um vídeo de exemplo ou analisar')
    expect(respostaSobreMovimento([robo(esclarece), entrada('exemplo')])).toContain('Ver vídeo')
    expect(responder('sim')).toBeNull()
  })
  it.each(['Quero me cadastrar.', 'Como faço minha avaliação grátis?', 'Monte meu treino', 'Quero ajustar minha ficha atual', 'Sinto dor no agachamento, pode corrigir meu movimento?', 'Quanto custa para analisar meu movimento?', 'Quero assinar', 'Deu erro ao gravar meu agachamento', 'Oi'])('deixa o fluxo existente cuidar de: %s', texto => {
    expect(responder(texto)).toBeNull()
  })
  it('preserva os fluxos de cadastro, treino e avaliação', () => {
    expect(respostaDireta([entrada('Quero me cadastrar.')])).toContain('aluno ou de profissional')
    expect(intencaoDeTreino('Monte meu treino')).toBe('montar')
    expect(pediuAvaliacaoGratis('Como faço minha avaliação grátis?')).toBe(true)
  })
})

it('não leva lembretes antigos para um novo assunto de movimento', () => {
  const contexto = [entrada('Como faço minha avaliação grátis?'), robo('Aqui está o link da avaliação.'), entrada('Quero conferir meu movimento')]
  const resposta = respostaSobreMovimento(contexto)!
  expect(cicloDeMovimento([...contexto, robo(resposta), entrada('Agachamento'), robo('Segue o passo a passo.')])).toBe(true)
  expect(cicloDeMovimento([...contexto, robo(resposta), entrada('Como faço minha avaliação grátis?')])).toBe(false)
})

describe('transições entre assuntos', () => {
  it('permite voltar à avaliação grátis depois de conversar sobre execução', () => {
    const a = entrada('Quero conferir meu movimento')
    const b = robo(respostaSobreMovimento([a])!)
    for (const texto of ['Como faço minha avaliação grátis?', 'Agora quero fazer minha avaliação grátis', 'Na verdade, quero fazer a avaliação grátis']) {
      const c = entrada(texto)
      expect(esclarecerPedido([a, b, c])).toBeNull()
      expect(respostaSobreMovimento([a, b, c])).toBeNull()
      expect(pediuAvaliacaoGratis(texto)).toBe(true)
      expect(cicloDeMovimento([a, b, c])).toBe(false)
    }
  })
  it('pergunta qual caminho seguir para pedidos combinados e não inventa a intenção', () => {
    expect(esclarecerPedido([entrada('Quero a avaliação grátis e quero corrigir meu agachamento')])).toContain('Por onde')
    const pergunta = esclarecerPedido([entrada('Preciso de ajuda')])!
    expect(pergunta).toContain('Você quer ajuda com')
    expect(escolheuAvaliacaoDepoisDeEsclarecer([robo(pergunta), entrada('Avaliação')])).toBe(true)
    expect(escolheuAvaliacaoDepoisDeEsclarecer([robo(pergunta), entrada('Vídeo')])).toBe(false)
    expect(escolheuAvaliacaoDepoisDeEsclarecer([robo('Você quer assinar?'), entrada('Avaliação')])).toBe(false)
    expect(esclarecerPedido([robo('O link da avaliação está aqui.'), entrada('Preciso de ajuda')])).toBeNull()
    expect(esclarecerPedido([entrada('Como faço minha avaliação grátis?')])).toBeNull()
  })
  it('não manda convite automático para quem pede atendimento humano', () => {
    for (const texto of ['Quero falar com alguém da equipe', 'Posso falar com o Ney?', 'Preciso de atendimento humano']) {
      expect(deveMandarBoasVindas(texto)).toBe(false)
      expect(esclarecerPedido([entrada(texto)])).toBeNull()
    }
  })
})

describe('sequência de atendimento validada', () => {
  it('orienta sobre treinar corretamente sem convite de avaliação', () => {
    const resposta = responder('Como faço pra treinar corretamente?')
    expect(resposta).toBe('Qual exercício você quer conferir?')
    expect(resposta?.includes('avaliação')).toBe(false)
  })
  it('muda para o objetivo de glúteos, usa a academia já informada e encaminha print com legenda', () => {
    const inicio = entrada('Como faço pra treinar corretamente?')
    const explicou = robo(respostaSobreMovimento([inicio])!)
    const meta = entrada('Eu quero aumentar os meus glúteos')
    const etapa1 = [inicio, explicou, meta]
    expect(respostaSobreMovimento(etapa1)).toBeNull()
    const local = respostaTreinoGluteos(etapa1)!
    expect(local).toContain('em casa ou na academia')
    const etapa2 = [...etapa1, robo(local), entrada('Eu treino na academia e não tô vendo resultado')]
    const ficha = respostaTreinoGluteos(etapa2)!
    expect(ficha).toContain('Quais exercícios')
    expect(ficha.includes('em casa ou na academia')).toBe(false)
    expect(cicloTreinoGluteos([...etapa2, robo(ficha)])).toBe(true)
    expect(anexoDeFichaGluteos('image', [...etapa2, robo(ficha), entrada('Te mandei minha ficha')])).toBe(true)
    expect(anexoDeFichaGluteos('document', [...etapa2, robo(ficha), entrada('Minha ficha')])).toBe(true)
    expect(anexoDeFichaGluteos('image', [...etapa2, robo(ficha), entrada('Fotos da avaliação')])).toBe(false)
    expect(respostaTreinoGluteos([entrada('Treino na academia'), robo('Qual é seu objetivo?'), meta])).toContain('Quais exercícios')
    expect(anexoDeFichaGluteos('video', [...etapa2, robo(ficha), entrada('agacha')])).toBe(false)
    expect(RESPOSTA_FICHA_GLUTEOS).toContain('equipe conferir')
    expect(RESPOSTA_FICHA_GLUTEOS.includes('analisei')).toBe(false)
    expect(cicloTreinoGluteos([...etapa2, robo(ficha), entrada('Quero fazer minha avaliação grátis')])).toBe(false)
  })
  it('não usa o roteiro de glúteos para encaminhar qualquer imagem ou responder dor', () => {
    expect(anexoDeFichaGluteos('image', [robo('Envie as fotos de avaliação'), entrada('Fotos')])).toBe(false)
    expect(respostaTreinoGluteos([entrada('Quero aumentar os glúteos mas sinto dor')])).toBeNull()
  })
})


describe('conversão contextual sem iniciar cobrança', () => {
  it('pergunta uma coisa por vez para dúvida de execução', () => {
    const primeira = responder('Como faço pra treinar corretamente?')!
    const segunda = respostaSobreMovimento([entrada('Como faço pra treinar corretamente?'), robo(primeira), entrada('Agachamento')])!
    expect(segunda).toContain('um exemplo do movimento')
    const terceira = respostaSobreMovimento([entrada('Agachamento'), robo(segunda), entrada('Quero conferir')])!
    expect(terceira).toContain('Quer que eu te explique como acessar')
    expect(terceira).not.toContain('Qual exercício')
  })
  it('quando ainda falta o exercício, aproveita a escolha de conferir a execução', () => {
    const primeira = responder('O que o FormaCerta analisa no meu treino?')!
    const segunda = respostaSobreMovimento([robo(primeira), entrada('Quero conferir')])!
    expect(segunda).toContain('Qual exercício você quer conferir?')
  })
  it.each(['Quero testar o Aluno Pro para conferir meu agachamento', 'Quero experimentar o Aluno Pro', 'Como faço para assinar o Aluno Pro'])('deixa o agente consultar a oferta atual: %s', texto => {
    expect(pediuOfertaPro([entrada(texto)])).toBe(true)
    expect(responder(texto)).toBeNull()
    expect(cicloDeMovimento([entrada(texto), robo('Vou te explicar a oferta atual.')])).toBe(true)
  })
  it('não presume compra ou adesão a partir de uma negativa, abreviatura ou saudação', () => {
    for (const texto of ['Não quero testar o Aluno Pro', 'Sim', 'S', 'Oi', 'Quero cancelar o Aluno Pro']) expect(pediuOfertaPro([entrada(texto)])).toBe(false)
    const oferta = responder('Quero conferir meu agachamento')!
    const clarificacao = respostaSobreMovimento([robo(oferta), entrada('S')])!
    expect(clarificacao).toContain('Só pra confirmar')
    const acesso = respostaSobreMovimento([robo(clarificacao), entrada('Sim')])!
    expect(acesso).toContain('Você já tem conta no FormaCerta?')
    expect(respostaSobreMovimento([robo(acesso), entrada('S')])).toContain('Só pra confirmar')
    expect(pediuOfertaPro([robo(acesso), entrada('Sim')])).toBe(false)
    expect(respostaSobreMovimento([robo(acesso), entrada('Sim')])).toBeNull()
    expect(cicloDeMovimento([robo(acesso), entrada('Sim')])).toBe(true)
  })
})
