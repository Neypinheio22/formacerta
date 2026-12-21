import type { TurnoTriagem } from './triagem.ts'

export const ARQUIVO_EXEMPLO_TREINO = 'Treino-A-Aluno-Exemplo.pdf'
export const URL_EXEMPLO_TREINO = `https://formacerta.app.br/arquivos/${ARQUIVO_EXEMPLO_TREINO}`
export const MARCA_EXEMPLO_TREINO = `[Arquivo: ${ARQUIVO_EXEMPLO_TREINO}]`
export const LEGENDA_EXEMPLO_TREINO = 'Este é um exemplo de ficha do FormaCerta, com links de vídeo dos exercícios; não é seu treino personalizado. No app você pode consultar a série sugerida sem contratar personal.'

type IntencaoTreino = 'montar' | 'exemplo' | 'ajustar'

export const APRESENTACAO_TREINO = 'No FormaCerta você pode começar pela série sugerida, com vídeos dos exercícios, sem contratar personal. O Aluno Pro permite conferir a execução por vídeo nos movimentos compatíveis. A ficha personalizada por personal é uma opção contratada à parte.'

export const CONFIRMA_TREINO_PRO = 'Só para confirmar: você quis dizer sim, quer conhecer o Aluno Pro?'
export const OFERTA_TREINO_PRO = 'Você pode começar pela série sugerida do app, com vídeos, sem contratar personal. Com o *Aluno Pro*, confira sua execução nos exercícios compatíveis. O treino personalizado por personal é opcional e contratado à parte. Quer conhecer o Aluno Pro?'

/** A última etapa de qualificação é oportunidade de apresentar o app, não uma venda de personal. */
export function ofertaAposQualificacaoTreino(historico: readonly TurnoTriagem[]): string | null {
  const ultimo = historico.at(-1)
  const anterior = historico.at(-2)
  if (ultimo?.autor !== 'entrada' || anterior?.autor !== 'robo') return null
  const pergunta = normalizar(anterior.texto)
  const resposta = normalizar(ultimo.texto).replace(/[.!]+$/, '')
  if (!/\b(?:equipamentos?|halteres|elasticos|peso do corpo)\b/.test(pergunta) || !pergunta.endsWith('?')) return null
  if (!/^(?:(?:so|somente|apenas) (?:o )?peso (?:do )?corpo|peso (?:do )?corpo|sem equipamentos?|nenhum(?:a)?|nao tenho(?: equipamentos?)?|(?:tenho |uso )?(?:halteres?|elasticos?|caneleiras?|garrafas(?: de agua)?)(?:(?:, | e )(?:halteres?|elasticos?|caneleiras?|garrafas(?: de agua)?))*)$/.test(resposta)) return null
  const recentes = historico.slice(-12)
  if (recentes.some(t => t.autor === 'humano')) return null
  const entradas = recentes.filter(t => t.autor === 'entrada').map(t => normalizar(t.texto)).join(' | ')
  const perguntas = recentes.filter(t => t.autor === 'robo').map(t => normalizar(t.texto)).join(' | ')
  // Não desviar questões de saúde, pedidos de personal, recusa do Pro ou outro assunto.
  if (/\b(?:dor|doi|lesao|machuc\w*|cirurgia|gestante|gravida|nao quero (?:o )?pro|(?:quero|contratar|preciso de) (?:um |uma )?personal|(?:por|com) (?:um |uma )?personal)\b/.test(entradas)) return null
  if (/\b(?:aluno pro)\b/.test(perguntas) && /\bquer conhecer o aluno pro\b/.test(perguntas)) return null
  if (!/\b(?:em casa|na academia|em academia)\b/.test(entradas + perguntas) ||
      !/\b(?:dias por semana|quantos dias)\b/.test(perguntas) ||
      !/\b(?:nivel|comecando|iniciante|ja treina)\b/.test(perguntas) ||
      !/\b(?:gluteos?|bumbum|emagrecer|perder|ganhar|fortalecer|objetivo|hipertrofia|treino)\b/.test(entradas + perguntas)) return null
  return OFERTA_TREINO_PRO
}

/** Não repete oferta nem confunde resposta curta com consentimento para assinar. */
export function respostaAOfertaTreinoPro(historico: readonly TurnoTriagem[]): string | null {
  const ultimo = historico.at(-1)
  const anterior = historico.at(-2)
  if (ultimo?.autor !== 'entrada' || anterior?.autor !== 'robo') return null
  if (!anterior.texto.endsWith(OFERTA_TREINO_PRO) && anterior.texto !== CONFIRMA_TREINO_PRO) return null
  const texto = normalizar(ultimo.texto).replace(/[.!?]+$/, '')
  if (/^(?:nao|nao[,]? obrigad[oa]|agora nao|nao quero|nao tenho interesse no pro|vou pensar)$/.test(texto)) return 'Tudo bem! Você pode conhecer a série sugerida na aba Treino do FormaCerta sem contratar um personal.'
  if (/^(?:s|sm)$/.test(texto)) return CONFIRMA_TREINO_PRO
  // Sim por extenso e pedidos de preço seguem o agente para consultar planos reais.
  return null
}

function normalizar(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
}

export function intencaoDeTreino(mensagem: string): IntencaoTreino | null {
  const s = normalizar(mensagem)
  if (!s || /^(?:nao quero|nao preciso|nao gostaria)\b/.test(s)) return null
  // Análise de postura, análise de execução e dúvidas de conta continuam em seus fluxos.
  if (/\b(?:avaliacao (?:postural|de postura|gratis|gratuita)|agachamento|execucao|login|senha|cadastro|assinar)\b/.test(s)) return null
  if (/\b(?:melhorar|ajustar|revisar|alterar|trocar|avaliar)\b[^.!?]{0,40}\b(?:meu treino|minha ficha|o treino|a ficha|treino atual|ficha atual)\b/.test(s)) return 'ajustar'
  if (/\b(?:exemplo|modelo|previa|pdf)\b[^.!?]{0,45}\b(?:treino|ficha)\b|\b(?:treino|ficha)\b[^.!?]{0,30}\b(?:exemplo|modelo|previa|pdf)\b|\bcomo funciona\b[^.!?]{0,35}\b(?:treino|ficha|montagem do treino)\b/.test(s)) return 'exemplo'
  if (/\b(?:mont[ae](?:r)?|cri[ae](?:r)?|fazer|preparar|manda[r]?|mande|envia[r]?|envie|passa[r]?|passe)\b[^.!?]{0,36}\b(?:treinos?|ficha)\b|\b(?:quero|preciso de|gostaria de)\b[^.!?]{0,26}\b(?:treinos?|ficha)\b|^(?:uma? )?(?:treino(?: personalizado| montado)?|ficha(?: de treino)?)[.!? ]*$/.test(s)) {
    if (/\b(?:preco|valor|quanto|custa|pro|cancelar|pagar)\b/.test(s)) return null
    return 'montar'
  }
  return null
}

export function primeiroPassoDeTreino(historico: TurnoTriagem[], mensagem: string): { intencao: IntencaoTreino; pergunta: string | null } | null {
  const intencao = intencaoDeTreino(mensagem)
  if (!intencao) return null
  if (intencao === 'ajustar') return { intencao, pergunta: 'Pode mandar a ficha que você usa hoje, sem dados pessoais, e me dizer o que quer melhorar?' }
  // Só abre o roteiro uma vez. Se a conversa de montagem já está em curso, o agente
  // normal usa o histórico para pedir apenas o que ainda falta.
  const anteriores = historico.at(-1)?.autor === 'entrada' ? historico.slice(0, -1) : historico
  if (intencao === 'montar' && anteriores.some(t => t.autor !== 'entrada' &&
      /qual (?:e )?(?:o |seu )?objetivo principal|voce treina em casa ou na academia/.test(normalizar(t.texto)))) return null
  const dados = [...anteriores.filter(t => t.autor === 'entrada').slice(-5).map(t => t.texto), mensagem].map(normalizar).join(' | ')
  const local = /\b(?:em casa|na academia|treino (?:em|na) academia)\b/.test(dados)
  const objetivo = /\b(?:emagrecer|perder (?:peso|gordura)|ganhar (?:massa|forca)|hipertrofia|fortalecer|condicionamento|gluteos?)\b/.test(dados)
  if (intencao === 'exemplo') return { intencao, pergunta: 'Você quer só ver como é a ficha ou está procurando um treino montado para você?' }
  return {
    intencao,
    pergunta: !local && !objetivo ? 'Você treina em casa ou na academia? Qual é seu objetivo principal com o treino?'
      : !local ? 'Você treina em casa ou na academia?'
      : !objetivo ? 'Qual é seu objetivo principal com o treino?'
      : 'Quantos dias por semana você consegue treinar?',
  }
}

export function podeAnexarExemploTreino(intencao: IntencaoTreino, jaEnviado: boolean, historicoDisponivel: boolean): boolean {
  return historicoDisponivel && intencao !== 'ajustar' && !jaEnviado
}

const LOCAL_GLUTEOS = 'Você treina em casa ou na academia?'
const ABERTURA_GLUTEOS = 'Entendi, seu objetivo é desenvolver os glúteos. ' + LOCAL_GLUTEOS
const FICHA_GLUTEOS = 'Quais exercícios você faz hoje para glúteos? Se for mais fácil, pode mandar um print da ficha sem seus dados pessoais.'
const objetivoGluteos = /\b(?:aumentar|crescer|ganhar (?:massa|volume)|desenvolver|fortalecer|hipertrofia)\b.{0,45}\b(?:gluteos?|bumbum)\b/
const academia = /\b(?:na academia|em academia)\b/
const casa = /\b(?:em casa|treino caseiro)\b/

export function respostaTreinoGluteos(historico: readonly TurnoTriagem[]): string | null {
  const ultimo = historico.at(-1)
  if (ultimo?.autor !== 'entrada') return null
  const s = normalizar(ultimo.texto)
  if (/\b(?:nao quero|dor|doi|lesao|machuc\w*|erro|login|senha|preco|quanto|avaliacao|execucao|pix|pagamento|assinar|cancel\w*|cadastro|demonstracao)\b/.test(s)) return null
  const anterior = historico.at(-2)
  const abrindo = objetivoGluteos.test(s)
  const respondendoLocal = anterior?.autor === 'robo' && anterior.texto === ABERTURA_GLUTEOS &&
    (academia.test(s) || casa.test(s) || /^(?:academia|casa)[.!?]*$/.test(s))
  if (!abrindo && !respondendoLocal) return null
  const entradaLocal = /^(academia|casa)[.!?]*$/.exec(s)
  const localAnterior = historico.slice(-6, -1).findLast(t => t.autor === 'entrada' && /\btrein\w*\b.{0,25}\b(?:na academia|em academia|em casa)\b/.test(normalizar(t.texto)))
  const local = academia.test(s) || casa.test(s) ? s : entradaLocal?.[1] ?? normalizar(localAnterior?.texto ?? '')
  const treinaAcademia = academia.test(local) || local === 'academia'
  const treinaEmCasa = casa.test(local) || local === 'casa'
  if (treinaAcademia) return 'Entendi. Como você já treina na academia e quer desenvolver os glúteos, vamos olhar primeiro o que você já faz. ' + FICHA_GLUTEOS
  if (treinaEmCasa) return 'Entendi. Como você treina em casa, vamos olhar primeiro o que você já faz. ' + FICHA_GLUTEOS
  return ABERTURA_GLUTEOS
}

/** Respostas curtas de local complementam o objetivo; não iniciam outro fluxo. */
export function respostaTreinoPorObjetivo(historico: readonly TurnoTriagem[]): string | null {
  const [pedido, pergunta, resposta] = historico.slice(-3)
  if (pedido?.autor === 'entrada' && pergunta?.autor === 'robo' && resposta?.autor === 'entrada' &&
      normalizar(pergunta.texto).endsWith(normalizar(LOCAL_GLUTEOS))) {
    const objetivo = normalizar(pedido.texto)
    const local = /^(?:(?:eu )?treino )?(?:(?:na|em) )?(academia|casa)[.!?]*$/.exec(normalizar(resposta.texto))?.[1]
    if (local && /\b(?:diminuir|reduzir|perder|emagrecer|secar)\b[^.!?]{0,35}\b(?:cintura|barriga|pochete)\b/.test(objetivo) &&
        !/\b(?:nao|dor|lesao|gluteos?|bumbum)\b/.test(objetivo)) {
      return 'Entendi, você treina ' + (local === 'academia' ? 'na academia' : 'em casa') +
        ' e quer reduzir a cintura. Você já segue uma ficha ou quer ajuda para montar seu treino?'
    }
  }
  return respostaTreinoGluteos(historico)
}

/** Só promete encaminhar a conversa quando o pedido da ficha veio do próprio bot. */
export function anexoDeFichaGluteos(tipo: string, historico: readonly TurnoTriagem[]): boolean {
  const anterior = historico.at(-2)
  const ultima = historico.at(-1)
  return (tipo === 'image' || tipo === 'document') && ultima?.autor === 'entrada' &&
    !/\b(?:avaliacao (?:de postura|postural|gratis)|fotos (?:da|de) avaliacao)\b/.test(normalizar(ultima.texto)) &&
    anterior?.autor === 'robo' && anterior.texto.endsWith(FICHA_GLUTEOS)
}
export const RESPOSTA_FICHA_GLUTEOS = 'Recebi seu anexo e encaminhei a conversa para a equipe conferir a ficha com foco nos glúteos: exercícios, frequência e progressão de carga. Por enquanto, não precisa reenviar.'

export function cicloTreinoGluteos(historico: readonly TurnoTriagem[]): boolean {
  const ultimaEntrada = historico.findLastIndex(t => t.autor === 'entrada')
  return ultimaEntrada >= 0 && respostaTreinoGluteos(historico.slice(0, ultimaEntrada + 1)) !== null
}
