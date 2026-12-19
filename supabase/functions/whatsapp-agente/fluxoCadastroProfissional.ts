import type { TurnoTriagem } from './triagem.ts'

export const URL_VIDEO_CADASTRO_PROFISSIONAL = 'https://formacerta.app.br/whatsapp/cadastro-profissional-narrado.mp4'
export const MARCA_VIDEO_CADASTRO_PROFISSIONAL = '[Vídeo: cadastro profissional]'
export const LEGENDA_VIDEO_CADASTRO_PROFISSIONAL = 'Como se cadastrar como profissional no FormaCerta. No campo “Eu sou”, escolha *Profissional*.'

const ORIENTACAO = 'Para se cadastrar como personal, abra https://formacerta.app.br, toque em *Criar conta* e, no campo *Eu sou*, escolha *Profissional*. Depois, confirme seu e-mail e aguarde a liberação da equipe.'
const OFERTA = 'Quer que eu te mande um vídeo curto com o passo a passo?'
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ')
const perfilProfissional = /^(?:(?:sou|eu sou) )?(?:(?:um|uma) )?(?:personal(?: trainer)?|profissional(?: de educacao fisica)?)[.!\s]*$/
const perguntaPerfil = (s: string) => /\b(?:conta|cadastro)\b/.test(s) && /\balun[oa]\b/.test(s) && /\b(?:profissional|personal)\b/.test(s) && s.includes('?')
const respostaSim = /^(?:sim|quero|pode|pode mandar|pode enviar|manda|manda sim|por favor|manda o video|pode mandar o video)[.!\s]*$/
const pedeVideo = /\b(?:video|passo a passo|como faco|como fazer|onde clico|nao sei como)\b/
const cadastro = /\b(?:cadastro|me cadastrar|criar (?:a |uma |minha )?conta|conta (?:de |para )?(?:personal|profissional))\b/
const profissional = /\b(?:personal(?: trainer)?|profissional(?: de educacao fisica)?)\b/

export function orientarCadastroProfissional(historico: readonly TurnoTriagem[]): { texto: string, video: boolean } | null {
  const ultimo = historico.at(-1)
  if (ultimo?.autor !== 'entrada') return null
  const texto = norm(ultimo.texto)
  if (/^nao\b/.test(texto)) return null
  // Ajudar a criar conta não é recuperação de acesso, ajuste de treino, nem avaliação.
  if (/\b(?:senha|login|erro|recuperar|entrar na conta|nao (?:abre|funciona|consigo)|ja (?:criei|tenho|me cadastrei|fiz o cadastro)|avalia\w*|treino|treinar|contratar|procurar|outro assunto)\b/.test(texto)) return null

  const anterior = historico.at(-2)
  const pergunta = anterior?.autor === 'robo' ? norm(anterior.texto) : ''
  const ofertaAtiva = pergunta.endsWith(norm(OFERTA))
  const pedidoExplicito = cadastro.test(texto) && profissional.test(texto)
  const confirmouPerfil = perfilProfissional.test(texto) && perguntaPerfil(pergunta)
  const pediuVideoDepoisDaOferta = ofertaAtiva && (respostaSim.test(texto) || (pedeVideo.test(texto) && !/^nao\b/.test(texto)))

  if (pediuVideoDepoisDaOferta || (pedidoExplicito && pedeVideo.test(texto))) return { texto: ORIENTACAO, video: true }
  if (pedidoExplicito || confirmouPerfil) return { texto: ORIENTACAO + '\n\n' + OFERTA, video: false }
  return null
}
