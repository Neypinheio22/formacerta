import type { TurnoTriagem } from './triagem.ts'

const QUAL_EXERCICIO = 'Qual exercício você quer conferir?'
const ESCOLHA = 'Você quer ver um exemplo do movimento ou conferir a sua própria execução?'
const APRENDER = 'Nos exercícios da sua ficha no FormaCerta, toque em *Ver vídeo* para assistir à demonstração.'
const ANALISAR = 'Com o *Aluno Pro*, você grava seu movimento no app, nos exercícios compatíveis, e vê orientações sobre o que ajustar.'
const AJUDA = 'Quer que eu te explique como acessar o recurso?'
const CONFIRMA_AJUDA = 'Só pra confirmar: você quis dizer sim, pode explicar como acessar?'
const ACESSO = 'Você já tem conta no FormaCerta?'
const normalizar = (s: string) => s.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ')
const exercicioConhecido = /\b(?:agachamento|flexao|supino|levantamento terra|afundo|remada|prancha|stiff|leg press|rosca|passada|abdominal)\b/
const exercicioAvulso = /^(?:o |a )?(?:agachamento|flexao|supino|levantamento terra|afundo|remada|prancha|stiff|leg press|rosca|passada|abdominal)(?: [\p{L} -]{2,25})?[.!?]*$/u

/** Interesse expresso em conhecer/contratar Pro segue ao agente que consulta os planos atuais.
 * O texto isolado nunca autoriza a contratação, o teste ou uma cobrança.
 */
export function pediuOfertaPro(historico: readonly TurnoTriagem[]): boolean {
  const ultimo = historico.at(-1)
  if (ultimo?.autor !== 'entrada') return false
  const texto = normalizar(ultimo.texto)
  if (/\b(?:nao quero|nao preciso|nao gostaria|cancel\w*|reembolso|dor|lesao|erro)\b/.test(texto)) return false
  return /\b(?:quero|gostaria de|posso|como (?:faco para|fazer para|posso))\s+(?:testar|experimentar|assinar|contratar|ativar)\b/.test(texto) &&
    (/\b(?:aluno pro|pro|execucao|movimento|agachamento)\b/.test(texto) ||
      historico.at(-2)?.autor === 'robo' && (historico.at(-2)!.texto.includes(ANALISAR) || historico.at(-2)!.texto.endsWith(ACESSO)))
}

/** Separa demonstração, análise da própria execução e pedidos de ficha. Não recebe vídeo pelo WhatsApp. */
export function respostaSobreMovimento(historico: readonly TurnoTriagem[]): string | null {
  const ultimo = historico.at(-1)
  if (ultimo?.autor !== 'entrada') return null
  const texto = normalizar(ultimo.texto)
  const anterior = historico.at(-2)
  const antes = anterior?.autor === 'robo' ? anterior.texto : ''
  // Não atropelar suporte, compra, avaliação de postura ou pedido de revisão de ficha.
  if (/\b(?:dor|doi|doendo|lesao|lesion\w*|machuc\w*|cirurgia|fisioterap\w*|nao (?:abre|funciona|consigo acessar)|erro|login|senha|reembolso|cancel\w*|cadastro|cadastrar|pagar|pix|assinar|assinatura|preco|quanto (?:custa|fica|e)|avaliacao (?:postural|de postura|gratis)|(?:minha|meu) (?:ficha|treino) (?:inteir\w*|atual)|mont\w* (?:um |a |o |meu |minha )?(?:treino|ficha))\b/.test(texto)) return null

  // O agente consulta preços, condições e elegibilidade. Não interceptar intenção de experimentar/assinar.
  if (pediuOfertaPro(historico)) return null

  if (antes.endsWith(ACESSO) && /^(?:s|sm)[.!?\s]*$/.test(texto)) return 'Só pra confirmar: ' + ACESSO
  const ajudaAtiva = antes.endsWith(AJUDA) || antes.endsWith(CONFIRMA_AJUDA)
  if (ajudaAtiva && /^(?:s|sm)[.!?\s]*$/.test(texto)) return CONFIRMA_AJUDA
  if (ajudaAtiva && /^(?:sim|quero|pode|pode explicar|como (?:acesso|entro|faco))[.!?\s]*$/.test(texto)) {
    return 'Acesse https://formacerta.app.br. A análise por vídeo fica nos exercícios compatíveis do *Aluno Pro*. ' + ACESSO
  }
  if (ajudaAtiva && /^(?:nao|nao quero|agora nao|nao obrigado|nao obrigada|vou pensar)[.!?\s]*$/.test(texto)) {
    return 'Tudo bem! Se surgir alguma dúvida sobre um exercício, posso te ajudar por aqui.'
  }
  if (/^(?:(?:como (?:e que )?)?(?:faco|fazer|posso) (?:pra |para )?)?(?:treinar|malhar) (?:corretamente|certo|do jeito certo)[.!?\s]*$/.test(texto) || /^(?:como (?:eu )?)?(?:treino|malho) (?:corretamente|certo|do jeito certo)[.!?\s]*$/.test(texto)) {
    return QUAL_EXERCICIO
  }
  const escolhaAtiva = antes.endsWith(ESCOLHA) || antes.endsWith('você prefere um vídeo de exemplo ou analisar a sua execução?')
  const demonstracao = /\b(?:demonstracao|como (?:eu )?(?:faco|fazer|se faz|executar)|como (?:faz|se faz) .{0,42}(?:certo|cert[oa]|corretamente)|aprend\w* (?:a )?fazer|ver (?:como|um exemplo)|ve (?:como|um exemplo)|(?:manda|mandar|envia|enviar) (?:um |o )?video (?:demonstrativo|d[eo] ))\b/.test(texto)
  const propria = /\b(?:minha execucao|meu movimento|meu video|gravar (?:meu|minha|o meu|a minha)|(?:corrig(?:ir|e|a)|avalia(?:r)?|confer(?:ir|e)|analisa(?:r)?|revisa(?:r)?) (?:o |a )?(?:meu|minha) (?:movimento|execucao|agachamento|flexao|video)|(?:se |que )?(?:eu )?(?:to|estou) (?:fazendo|treinando)(?: (?:o |a |meu |minha )?(?:agachamento|flexao|supino|exercicio|movimento))? (?:cert[oa]|errad[oa])|(?:se |que )?(?:eu )?(?:faco|treino) (?:certo|errado)|conferir (?:se|meu|minha)|quero conferir meu movimento)\b/.test(texto)
  const contexto = escolhaAtiva || antes.endsWith(QUAL_EXERCICIO)
  if ((demonstracao && propria) || /^o que o formacerta analisa no meu treino[?.!\s]*$/.test(texto)) return 'O FormaCerta tem vídeos demonstrativos e análise da sua execução no Aluno Pro. ' + ESCOLHA
  if ((demonstracao && (contexto || exercicioConhecido.test(texto) || /\b(?:exercicio|movimento|demonstracao)\b/.test(texto))) ||
      (escolhaAtiva && /^(?:exemplo|demonstracao|ver (?:um )?exemplo|quero (?:um )?exemplo|aprender|quero aprender)[.!?\s]*$/.test(texto))) return APRENDER
  if (propria || (escolhaAtiva && /^(?:conferir|quero conferir|minha|a minha|ver a minha|o meu|analise|quero analisar)[.!?\s]*$/.test(texto))) {
    const jaInformouExercicio = escolhaAtiva && historico.slice(-5, -1)
      .some(t => t.autor === 'entrada' && exercicioConhecido.test(normalizar(t.texto)))
    return exercicioConhecido.test(texto) || jaInformouExercicio ? ANALISAR + ' ' + AJUDA : ANALISAR + ' ' + QUAL_EXERCICIO
  }
  if (contexto && exercicioAvulso.test(texto)) return antes.startsWith(ANALISAR) ? ANALISAR + ' ' + AJUDA : ESCOLHA
  if (escolhaAtiva && /^(?:sim|isso|pode|quero)[.!?\s]*$/.test(texto)) return 'Só pra eu te orientar certo: você prefere um vídeo de exemplo ou analisar a sua execução?'
  if (/\b(?:corrigir|correcao|conferir|analisar|analise|melhorar)\b.{0,23}\b(?:execucao|tecnica|movimento)\b/.test(texto)) return ESCOLHA
  return null
}

/** A última entrada continua sendo sobre movimento, mesmo após a resposta do robô. */
export function cicloDeMovimento(historico: readonly TurnoTriagem[]): boolean {
  const ultimaEntrada = historico.findLastIndex(t => t.autor === 'entrada')
  if (ultimaEntrada < 0) return false
  const etapa = historico.slice(0, ultimaEntrada + 1)
  const anterior = etapa.at(-2)
  const respostaAcesso = anterior?.autor === 'robo' && anterior.texto.endsWith(ACESSO) &&
    /^(?:sim|s|sm|nao|ja tenho|tenho|nao tenho|ainda nao|ja me cadastrei)[.!?\s]*$/.test(normalizar(etapa.at(-1)!.texto))
  return respostaAcesso || pediuOfertaPro(etapa) || respostaSobreMovimento(etapa) !== null
}
