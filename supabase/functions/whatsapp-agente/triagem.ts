/** Regras simples e testáveis de triagem para o WhatsApp do FormaCerta.
 * Não acessam dados pessoais, cobranças ou APIs externas.
 */
export type TurnoTriagem = { autor: 'entrada' | 'robo' | 'humano'; texto: string }

function normalizar(texto: string): string {
  return texto.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()
}

const ABERTURA_AVALIACAO = 'Sua primeira avaliação de postura é grátis 😊 Você já tem conta no FormaCerta ou quer ajuda para começar?'

export function recebeuEmailParaAcesso(historico: TurnoTriagem[]): boolean {
  const ultimo = historico.at(-1)
  if (ultimo?.autor !== 'entrada' || !/[^\s@]+@[^\s@]+\.[^\s@.]+/.test(ultimo.texto)) return false

  const anterior = historico.at(-2)
  const pediuEmail = anterior?.autor === 'robo' &&
    /\b(manda|mande|envie|informe|qual|passe|passa|diga|diz)\b.*e[- ]?mail/s.test(normalizar(anterior.texto))
  const motivo = historico.slice(0, -1).reverse().find(turno => turno.autor === 'entrada')
  return Boolean(pediuEmail && motivo && /\b(nao (consigo|consegui|consegue) (entrar|acessar|fazer login)|erro (ao|para) (entrar|acessar)|problema (no login|de acesso)|nao (chegou|recebi).{0,35}e[- ]?mail|aguardando (a )?liberacao)\b/.test(normalizar(motivo.texto)))
}

export function pediuAvaliacaoGratis(mensagem: string): boolean {
  const texto = normalizar(mensagem)
  return /^(?:(?:agora|na verdade|entao)[, ]+\s*)?(?:(?:como (?:faco|fazer)|quero(?: fazer)?|gostaria de fazer|fazer) )?(?:a |minha |uma )?avaliacao(?: postural| de postura)? (?:gratis|gratuita)[.!?\s]*$/.test(texto)
}

/** Pedido explícito de nova conta, distinto de acesso ou avaliação. */
export function pediuCadastro(mensagem: string): boolean {
  const texto = normalizar(mensagem)
  if (/\b(?:nao|ja)\s+(?:quero|preciso|tenho|fiz|criei|me cadastrei)\b/.test(texto)) return false
  return /\b(?:cadastre[- ]me|me cadastre|(?:como|quero|gostaria|preciso|posso|consigo|tem como|da para)\b[^.!?\n]{0,55}\b(?:me cadastrar|me inscrever|(?:fazer|criar|abrir|iniciar) (?:(?:o|a|um|uma|meu|minha) )?(?:cadastro|conta)))\b/.test(texto) ||
    /^(?:cadastro|criar conta|fazer cadastro)(?:[?.!\s]*)$/.test(texto)
}


/** Dúvida genérica ou dois pedidos distintos: pergunte antes de mandar qualquer link. */
export function esclarecerPedido(historico: readonly TurnoTriagem[]): string | null {
  const ultimo = historico.at(-1)
  if (ultimo?.autor !== 'entrada') return null
  const s = normalizar(ultimo.texto).replace(/[.!?]+$/, '')
  const postura = /\b(?:avaliacao (?:de postura|postural|gratis|gratuita)|avaliar (?:a |minha )?postura|(?:4|quatro) fotos)\b/.test(s)
  const outroPedido = /\b(?:minha execucao|meu movimento|corrigir (?:o |meu )?(?:movimento|exercicio|agachamento)|(?:monte|montar|quero|preciso de) (?:um |meu )?treino|(?:quero|como (?:faco para|posso)) me cadastrar)\b/.test(s)
  if (postura && outroPedido && !/\b(?:nao quero|em vez de|na verdade|agora quero)\b/.test(s)) {
    const opcoes = [
      /\b(?:minha execucao|meu movimento|corrigir)\b/.test(s) && 'análise do movimento por vídeo',
      /\b(?:me cadastrar)\b/.test(s) && 'cadastro',
      /\btreino\b/.test(s) && 'treino',
    ].filter(Boolean)
    return 'Por onde você quer começar: avaliação de postura por fotos ou ' + (opcoes[0] || 'treino') + '?'
  }
  if (!historico.some(t => t.autor !== 'entrada') &&
      /^(?:oi[,! ]+|ola[,! ]+)?(?:me ajuda|pode me ajudar|preciso de ajuda|quero (?:saber|entender) mais|queria (?:saber|entender) mais|(?:posso ter|quero|queria) mais informacoes(?: sobre isso)?|como funciona|tenho uma duvida)$/.test(s)) {
    return 'Claro! Você quer ajuda com avaliação de postura, treino, execução de um exercício ou com sua conta?'
  }
  return null
}

/** Resposta curta depois de o robô ter perguntado qual caminho seguir. */
export function escolheuAvaliacaoDepoisDeEsclarecer(historico: readonly TurnoTriagem[]): boolean {
  const ultima = historico.at(-1)
  const anterior = historico.at(-2)
  if (ultima?.autor !== 'entrada' || anterior?.autor !== 'robo') return false
  if (!/^(?:Por onde você quer começar: avaliação de postura por fotos ou |Claro! Você quer ajuda com avaliação de postura, treino,)/.test(anterior.texto)) return false
  return /^(?:(?:a |quero (?:a )?|pela )?avaliacao(?: de postura(?: por fotos)?| postural| gratis)?|postura|por fotos)[.!?\s]*$/.test(normalizar(ultima.texto))
}

/** Usa a última intervenção do robô para distinguir etapas da avaliação, sem presumir recebimento. */
export function triagemEtapaAvaliacao(historico: TurnoTriagem[]): { tipo: 'resposta'; texto: string } | { tipo: 'verificar_envio' } | null {
  const ultimo = historico.at(-1)
  const anterior = historico.at(-2)
  if (ultimo?.autor !== 'entrada' || anterior?.autor !== 'robo') return null
  const texto = normalizar(ultimo.texto).replace(/[.!?]+$/, '').trim().replace(/\s+/g,' ')
  const antes = normalizar(anterior.texto)
  const etapa = /\b(?:avaliacao (?:postural|de postura|gratis|gratuita)|enviar avaliacao|(?:as |nas )?(?:4|quatro) fotos|foto da frente|botao (?:da|de) avaliacao)\b/.test(antes)
  const contextoBotao = /\b(?:botao|link|chrome|safari)\b/.test(antes) &&
    historico.slice(-6,-2).some(t => t.autor === 'robo' &&
      /\b(?:avaliacao gratis|avaliacao postural|botao da avaliacao|enviar avaliacao)\b/.test(normalizar(t.texto)))
  if (!etapa && !contextoBotao) return null
  const dizer = (texto: string) => ({ tipo: 'resposta' as const, texto })
  if (/^(?:e )?(?:quanto(?: custa| e| fica)?|qual (?:e )?o (?:valor|preco)|tem custo|e pago)$/.test(texto) &&
      !/\b(?:aluno pro|assinatura|mensalidade|pagamento)\b/.test(antes)) {
    return dizer('A avaliação postural é grátis. Não precisa pagar nem criar conta.')
  }
  if (/^(?:pode(?: me)? (?:md|manda|mandar|enviar)|posso (?:mandar|enviar)|como (?:mando|envio)) (?:as |minhas )?fotos(?: aqui)?$/.test(texto)) {
    return dizer('Você quer ver exemplos das quatro poses ou quer saber onde enviar suas fotos?')
  }
  if (/^(?:que botao|qual botao|cade o botao|nao (?:vi|achei|encontro|vejo|to vendo) (?:o )?botao)$/.test(texto)) {
    return dizer('É o botão *Avaliação grátis* que aparece nesta conversa. Você consegue ver esse botão aí?')
  }
  if (/^(?:(?:o )?(?:botao|link) )?(?:nao abre|nao abriu|nao funciona|nao ta indo|ta indo nao|nao vai)$/.test(texto)) {
    if (/\b(?:chrome|safari)\b/.test(antes)) return dizer('Qual aviso aparece quando você tenta abrir o botão? Se não aparecer nada, pode me dizer isso.')
    return dizer('Se o botão da avaliação abrir uma página dentro do WhatsApp e ela não carregar, use o menu da página para abrir no Chrome ou Safari. Se não abrir nada, que aviso aparece?')
  }
  if (/^(?:pront[oa]|prontinh[oa]|protinh[oa]|ja (?:mandei|enviei)|enviei|mandei|terminei|finalizei|deu certo|foi)$/.test(texto)) {
    const envio = /\b(?:enviar avaliacao|envio|enviou|recebemos|mandou as fotos|enviar as fotos)\b/.test(antes)
    const abertura = /\b(?:conseguiu (?:ver|abrir)|chrome|safari|tenta(?:r)? abrir)\b/.test(antes)
    if (/^(?:foi|deu certo)$/.test(texto) && abertura) return dizer('Na página da avaliação, quando terminar as fotos, toque em *Enviar avaliação*.')
    if (envio) return { tipo: 'verificar_envio' }
  }
  return null
}

export function mensagemStatusAvaliacao(status: 'recebida' | 'pendente' | 'indisponivel'): string {
  if (status === 'recebida') return 'Confirmei aqui: sua avaliação entrou no sistema.'
  if (status === 'indisponivel') return 'Não consegui conferir o envio agora. A página mostrou alguma confirmação depois que você tocou em *Enviar avaliação*?'
  return 'Aqui ainda não apareceu o envio. Você conseguiu tocar em *Enviar avaliação* no fim da página? Se deu erro, me diga o que apareceu.'
}

/** Responde aos pedidos mais comuns sem reiniciar o atendimento. */
export function respostaDireta(historico: TurnoTriagem[]): string | null {
  const ultimo = historico.at(-1)
  if (ultimo?.autor !== 'entrada') return null

  const texto = normalizar(ultimo.texto)
  const anterior = historico.at(-2)
  if (pediuCadastro(ultimo.texto)) {
    const perfilInformado = historico.some(t => t.autor === 'entrada' &&
      /\b(?:sou|como|conta de|cadastro de) (?:alun[oa]|personal|profissional)\b/.test(normalizar(t.texto)))
    if (perfilInformado || /\b(?:alun[oa]|profissional|personal|avaliacao|foto|senha|login|erro|problema|nao consigo|nao consegui)\b/.test(texto)) return null
    return 'Claro! Você quer criar uma conta de aluno ou de profissional? Assim te passo o passo certo.'
  }
  if (/^o que o formacerta analisa no meu treino[?.!\s]*$/.test(texto)) {
    return 'O FormaCerta ajuda a avaliar sua postura por fotos e conferir a execução de movimentos como o agachamento por vídeo. Você quer melhorar a execução de um exercício ou precisa de um treino montado?'
  }

  const pedidoDeTreino = /^(?:(?:eu )?(?:quero|preciso de|gostaria de|com) (?:um |uma )?)?treino(?:s)?(?: (?:montado por um personal|personalizado|de gluteos?|d gluteo|para mim))?[!.?\s]*$/.test(texto)
  if (pedidoDeTreino) {
    const entradas = historico.filter((t) => t.autor === 'entrada').map((t) => normalizar(t.texto)).join('\n')
    const informouLocal = /\b(?:trein\w*|malh\w*)\b[^\n]{0,25}\b(?:em casa|(?:na|em) academia)\b/.test(entradas)
    if (informouLocal) return null // Continua com o objetivo e o serviço; não repete a pergunta de local.
    return 'Um personal pode montar sua rotina para acompanhar no FormaCerta, com vídeos e registro de cargas. A montagem do treino é contratada à parte do PRO. Você treina em casa ou na academia?'
  }

  if (anterior?.autor === 'robo' && anterior.texto.endsWith(ABERTURA_AVALIACAO)) {
    if (/^(sim|ja tenho( conta)?|tenho( conta)?|ja fiz (o )?cadastro)[!.\s]*$/.test(texto)) {
      return 'Entre em https://formacerta.app.br e toque em *Começar avaliação*. O app vai te guiar nas quatro fotos.'
    }
    if (/^(nao|nao tenho( conta)?|quero ajuda( para comecar)?|como comeco)[!.?\s]*$/.test(texto)) {
      return null // Pode oferecer avaliação sem cadastro ou criação assistida, conforme a intenção.
    }
  }

  if (/^(?:posso|da para|tem como) pagar (?:com pix )?(?:por aqui|aqui|pelo whatsapp)[?.!]*$/.test(texto)) {
    return 'Dá para pagar por Pix nesta conversa depois de confirmar sua conta e o plano. Para pagar com cartão, abra *Conta → Meu plano e pagamentos* no app.'
  }

  if (historico.length === 1 && /^(oi+|ola|bom dia|boa tarde|boa noite)[!.\s]*$/.test(texto)) {
    return 'Oi! Que bom te ver por aqui 💪 Posso te ajudar com a avaliação postural grátis, os planos ou alguma dúvida do app. Qual delas?'
  }

  if (/^(?:(?:quero|gostaria de) )?fazer (?:a |minha )?avaliacao(?: postural| de postura)?(?: gratis| gratuita)?[!.?]*$/.test(texto)) {
    return null // A ferramenta do agente envia o botão individual, sem obrigar cadastro.
  }

  if (/^(?:aprendendo (?:a )?fazer|quero aprender (?:a )?fazer|como (?:fazer|faco)) (?:o )?agachamento[!.?]*$/.test(texto)) {
    return 'Para assistir à demonstração, abra o agachamento no seu treino e toque em *Ver vídeo*. Quer ajuda para encontrar o exercício no app?'
  }

  if (/^(?:voce )?pode (?:me )?(?:mandar|enviar) (?:um )?video\b/.test(texto) &&
    !/\b(gravacao|avaliacao|postura|meu video)\b/.test(texto)) {
    return /\bagachamento\b/.test(texto)
      ? 'Para assistir à demonstração, abra o agachamento no seu treino e toque em *Ver vídeo*. Quer ajuda para encontrar o exercício no app?'
      : 'Qual exercício você quer ver em vídeo? Posso te mostrar onde encontrar a demonstração no FormaCerta.'
  }

  return null
}

/** Primeira resposta aprovada do funil (6/dez/2026). Vai junto com o botão "Avaliação grátis". */
export const BOAS_VINDAS = [
  'Oi! Que bom ter você aqui 💪',
  '',
  'Sua primeira avaliação postural é grátis e leva poucos minutos: são 4 fotos pelo celular (frente, costas e os dois lados).',
  '',
  'Toque no botão abaixo para começar.',
  'Quer que eu te explique como tirar as fotos?',
].join('\n')

/** Vídeo tutorial aprovado pelo Ney em 13/dez/2026: como tirar as 4 fotos e enviar a avaliação. */
export const VIDEO_TUTORIAL_CAMINHO = '/videos/tutorial-avaliacao.mp4'
export const VIDEO_TUTORIAL_LEGENDA = 'Veja em menos de 1 minuto como tirar as 4 fotos e enviar sua avaliação. Ficou com dúvida? É só perguntar aqui.'
export const VIDEO_TUTORIAL_MARCA = '[Vídeo: tutorial da avaliação]'

/** O vídeo já foi enviado nesta conversa? */
export function videoTutorialJaEnviado(historico: { autor: string; texto: string }[]): boolean {
  return historico.some((t) => t.autor === 'robo' && t.texto.includes(VIDEO_TUTORIAL_MARCA))
}

/**
 * Na primeira mensagem de uma conversa nova, o robô já manda as boas-vindas com o botão
 * da avaliação grátis. Não manda quando a pessoa chega com um assunto específico
 * (preço, conta, pagamento, problema, saúde, personal, treino montado): aí o agente responde primeiro.
 */
export function deveMandarBoasVindas(mensagem: string): boolean {
  const texto = normalizar(mensagem)
  if (!texto || pediuCadastro(mensagem)) return false
  if (/\b(?:(?:falar|conversar) com (?:o ney|um humano|uma pessoa|um atendente|alguem(?: da equipe)?)|atendimento humano|cancele|me cobraram|reclamacao)\b/.test(texto)) return false
  if (/\b(ja (tenho|criei|fiz) ((o|a|um|uma) )?(conta|cadastro)|ja (me )?cadastrei|sou cadastrad[oa]|tenho cadastro)\b/.test(texto)) return false
  if (/\b(preco|precos|valor|valores|quanto (custa|e|fica)|plano|planos|pagamento|pagar|pix|cartao|assinatura|assinar|cadastro|senha|login|conta|e-?mail|erro|problema|nao (consigo|consegui|abre|abriu|funciona)|cancel\w*|reembolso|estorno|dor|doi|doendo|lesao|machuc\w*|cirurgia|medico|fisioterap\w*|personal|profissional|cref|meus alunos|estudio|parceria|resultado|relatorio)\b/.test(texto)) return false
  if (/\b(treino|ficha)\b.{0,30}\b(montad\w*|personalizad\w*|gluteos?|pernas?|hipertrofia|emagrec\w*|para mim)\b/.test(texto)) return false
  if (/^(?:(?:eu )?(?:quero|preciso de|gostaria de) (?:um |uma )?)?treinos?[!.?\s]*$/.test(texto)) return false
  if (/^o que o formacerta analisa no meu treino[?.!\s]*$/.test(texto)) return false
  return true
}

/** Resposta curta apenas para o primeiro pedido genérico de informações. */
export function respostaInicialLead(historico: TurnoTriagem[], nome: string): string | null {
  if (historico.length !== 1 || historico[0]?.autor !== 'entrada') return null

  const texto = normalizar(historico[0].texto)
  // Quando já existe cadastro, não mandar o tutorial de criação de conta novamente.
  if (/\b(ja (tenho|criei|fiz) ((o|a|um|uma) )?(conta|cadastro)|ja (me )?cadastrei|sou cadastrad[oa]|tenho cadastro)\b/.test(texto)) {
    return 'Que bom! 😊 Você já conseguiu entrar no FormaCerta ou está aguardando a confirmação/liberação do cadastro? Se precisar, ajudo nessa etapa.'
  }

  // Pedidos recorrentes dos anúncios: entregar a instrução antes de enviar imagens.
  if (/\b(como faco (minha |a )?avaliacao( gratis| gratuita)?|como fazer (minha |a )?avaliacao( gratis| gratuita)?|quero fazer (minha |a )?avaliacao( gratis| gratuita)?|como funciona a avaliacao de postura|como funciona a avaliacao postural)\b/.test(texto)) {
    const primeiroNome = nome.trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, '').slice(0, 30)
    const saudacao = primeiroNome ? 'Olá, ' + primeiroNome + '! 😊' : 'Olá! 😊'
    if (/como funciona/.test(texto)) {
      return [
        saudacao + ' A avaliação postural do FormaCerta é feita por fotos de frente, costas e dos dois lados. Ela ajuda a observar sua postura e acompanhar a evolução, sem substituir uma avaliação clínica.',
        '',
        'Sua primeira avaliação é grátis e pode ser feita sem cadastro. Quer que eu te envie o botão para começar?',
      ].join('\n')
    }
    return null // O agente entrega o convite e acompanha o próximo passo.
  }

  const perguntaGenerica = /\b(posso (ter|saber) (mais )?informac(?:ao|oes)|quero (mais )?informac(?:ao|oes)|gostaria de (mais )?informac(?:ao|oes)|como funciona|quero saber mais|tenho interesse)\b/.test(texto)
  const assuntoEspecifico = /\b(preco|valor|plano|pagamento|pix|cadastro|senha|conta|email|erro|problema|cancelamento|reembolso|dor|lesao|consulta)\b/.test(texto)
  if (!perguntaGenerica || assuntoEspecifico) return null

  const primeiroNome = nome.trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, '').slice(0, 30)
  const saudacao = primeiroNome ? 'Olá, ' + primeiroNome + '! 😊' : 'Olá! 😊'
  return [
    saudacao + ' O FormaCerta ajuda você a avaliar sua postura e acompanhar sua evolução pelo celular.',
    '',
    'Sua primeira avaliação é grátis e sem cadastro. Quer que eu envie o botão para começar?',
  ].join('\n')
}

/** Áudio sem transcrição não pode ser interpretado pela IA; encaminhar a uma pessoa. */
export function deveEncaminharAudio(tipo: string, texto: string): boolean {
  return tipo === 'audio' && !texto.trim()
}

/** A função atual só interpreta texto: a equipe precisa conferir mídias recebidas. */
export function deveEncaminharMidia(tipo: string, texto: string): boolean {
  return deveEncaminharAudio(tipo, texto) || (['image', 'video', 'document'].includes(tipo) && !texto.trim())
}

/** Duas falhas explícitas após orientações técnicas: parar o ciclo e chamar a equipe. */
export function falhaTecnicaRepetida(historico: TurnoTriagem[]): boolean {
  const ultimaHumana = historico.findLastIndex((t) => t.autor === 'humano')
  const recentes = historico.slice(Math.max(ultimaHumana + 1, historico.length - 6))
  const falhou = (t: TurnoTriagem) => t.autor === 'entrada' && /^(?:(?:ainda|continua|continuo|mesmo assim) )?(?:nao abre|nao abriu|nao consigo (?:abrir|entrar|acessar)|nao funcionou|deu (?:o mesmo )?erro)[!.?\s]*$/.test(normalizar(t.texto))
  if (!recentes.length || !falhou(recentes[recentes.length - 1])) return false
  return recentes.filter((t, i) => falhou(t) && recentes[i - 1]?.autor === 'robo' && /\b(botao|link|navegador|chrome|safari|camera|senha|e-?mail|entrar|acesso)\b/.test(normalizar(recentes[i - 1].texto))).length >= 2
}

/** Evita insistência na mesma pergunta quando a pessoa não informa o perfil. */
export function orientacaoContraRepeticao(historico: TurnoTriagem[]): string {
  const perguntasSobrePerfil = historico.filter(
    (t) => t.autor === 'robo' && /\?/.test(t.texto) && /alun[oa]|personal/i.test(t.texto),
  ).length
  if (perguntasSobrePerfil < 2) return ''
  return '[Orientação de atendimento: você já perguntou sobre aluno/personal pelo menos duas vezes. Não repita essa classificação. Responda ao conteúdo mais recente, ofereça o link https://formacerta.app.br e uma ajuda concreta. Se houver dúvida ou somente emojis, acolha sem pressionar e faça no máximo uma pergunta diferente.]'
}
