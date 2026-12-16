import type { TurnoTriagem } from './triagem.ts'

export const ARQUIVO_EXEMPLO_TREINO = 'Treino-A-Aluno-Exemplo.pdf'
export const URL_EXEMPLO_TREINO = `https://formacerta.app.br/arquivos/${ARQUIVO_EXEMPLO_TREINO}`
export const MARCA_EXEMPLO_TREINO = `[Arquivo: ${ARQUIVO_EXEMPLO_TREINO}]`
export const LEGENDA_EXEMPLO_TREINO = 'Este é um exemplo de ficha do FormaCerta. Cada exercício tem um link de vídeo. A ficha personalizada é montada à parte por um personal.'

type IntencaoTreino = 'montar' | 'exemplo' | 'ajustar'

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
