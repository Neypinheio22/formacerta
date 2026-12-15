/**
 * Lembrete do convite (14/dez/2026): 57% das conversas do anúncio param depois do botão da avaliação.
 * Entre 2 e 20 horas depois da última mensagem da pessoa, se ela ainda não mandou as fotos,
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
