import { pediuAvaliacaoGratis } from './triagem.ts'

/**
 * Lembrete do convite (14/dez/2026): 57% das conversas do anúncio param depois do botão da avaliação.
 * Entre 2 e 20 horas depois da última mensagem da pessoa, se ela demonstrou interesse e ainda não mandou as fotos,
 * o robô manda UM lembrete com um botão novo (o convite antigo é trocado pelo novo).
 * Fica antes do lembrete de 24 horas, que continua como está.
 */
export const LEMBRETE_CONVITE = [
  'Oi! Passando para lembrar: sua avaliação postural grátis ainda está te esperando 😊',
  '',
  'São só 4 fotos pelo celular, leva uns 3 minutos e a sua nota de 0 a 100 sai na hora.',
  '',
  'Toque no botão abaixo quando puder. Se tiver alguma dúvida, é só me mandar aqui.',
].join('\n')

export const LEMBRETE_CONVITE_DE_HORAS = 2
export const LEMBRETE_CONVITE_ATE_HORAS = 20

type TurnoInteresse = { autor: string; texto: string | null }
const normalizar = (texto: string | null) => (texto ?? '').toLowerCase()
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()

/** Um convite enviado pelo robô não prova que a pessoa pediu avaliação. */
export function confirmouInteresseNaAvaliacao(historico: readonly TurnoInteresse[]): boolean {
  const i = historico.findLastIndex(t => t.autor === 'entrada')
  if (i < 0) return false
  const texto = normalizar(historico[i].texto)
  const pedido = /^(?:(?:eu )?quero(?: fazer)? |gostaria de fazer |como (?:eu )?(?:faco|fazer) |(?:posso |vou )?fazer )(?:a |minha |uma )?avaliacao(?: postural| de postura)?(?: gratis| gratuita)?[.!? ]*$/
  if (pediuAvaliacaoGratis(texto) || pedido.test(texto) || /^avaliacao (?:postural|de postura)[.!? ]*$/.test(texto)) return true
  const anterior = historico[i - 1]
  if (!anterior || anterior.autor === 'entrada') return false
  // Aceite curto só conta após uma oferta direta, não após uma pergunta de cadastro.
  const oferta = normalizar(anterior.texto)
  // Se a pessoa escolheu uma opção, confirme que a opção 1 do menu era avaliação.
  if (/^1[.! ]*$/.test(texto)) {
    return /(?:^|\n)\s*1(?:\s*[.)\-:]|\uFE0F?\u20E3)\s*(?:(?:fazer|iniciar|comecar)\s+)?(?:a\s+)?avaliacao(?: postural| de postura)? (?:gratis|gratuita)\s*[.!]?\s*$/m
      .test((anterior.texto ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''))
  }
  return (oferta.match(/\?/g) ?? []).length === 1 &&
    /(?:^|[.!]\s+)(?:quer|voce quer) que eu (?:te )?(?:envie|mande) (?:o (?:botao|link) (?:da|de) avaliacao(?: postural| de postura| gratis| gratuita)?(?: para comecar)?|o botao para comecar)\?$/.test(oferta) &&
    /\bavaliacao\b/.test(oferta) &&
    /^(?:sim(?:,? (?:quero|pode|por favor))?|quero|pode (?:mandar|enviar))[.! ]*$/.test(texto)
}

export type SituacaoLembreteConvite = {
  agora: number
  ultimaEntradaEm: string
  ultimoAutor: string | null | undefined
  etapa?: string | null
  convite: { enviado_em: string | null; expira_em: string; lembrete_convite_em: string | null } | null
}

/** Decide se a conversa recebe o lembrete do convite agora. */
export function deveLembrarConvite(s: SituacaoLembreteConvite): boolean {
  if (!s.convite) return false
  if (s.convite.enviado_em) return false
  if (s.convite.lembrete_convite_em) return false
  if (new Date(s.convite.expira_em).getTime() <= s.agora) return false
  if (s.etapa === 'fechado' || s.etapa === 'perdido') return false
  if (s.ultimoAutor !== 'robo') return false
  const horas = (s.agora - new Date(s.ultimaEntradaEm).getTime()) / 3600_000
  return horas >= LEMBRETE_CONVITE_DE_HORAS && horas <= LEMBRETE_CONVITE_ATE_HORAS
}
