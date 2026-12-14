/** Resultado da avaliação de postura devolvido na hora pelo WhatsApp.
 * Regras puras e testáveis: não acessam banco nem WhatsApp.
 */

export const MARCA_RESULTADO = '[Resultado da avaliação enviado pelo robô]'

export type AnaliseResumo = { completa?: unknown; score?: unknown; pontos?: unknown }

/** Só devolve a nota quando a leitura das 4 fotos ficou completa. */
export function resultadoPronto(analise: AnaliseResumo | null | undefined): analise is { completa: true; score: number; pontos?: unknown } {
  return analise?.completa === true && typeof analise.score === 'number' && analise.score >= 0 && analise.score <= 100
}

export function textoPontuacao(score: number) {
  if (score >= 85) return 'Postura muito boa'
  if (score >= 65) return 'Alguns pontos para ajustar'
  return 'Vale focar na correção'
}

function primeiroNome(nome: string) {
  return nome.trim().split(/\s+/)[0] ?? ''
}

/** Mensagem com a nota, até 3 pontos e o convite para o teste do Aluno Pro (frases aprovadas pelo Ney em 6/dez/2026). */
export function textoResultado(nome: string, score: number, pontos: string[], diasGratis: number): string {
  const n = primeiroNome(nome)
  const lista = pontos.filter((p) => typeof p === 'string' && p.trim()).slice(0, 3)
  const nota = Math.round(score)
  const linhas = [
    `${n ? n + ', sua' : 'Sua'} avaliação de postura ficou pronta! ✅`,
    '',
    `*Nota: ${nota} de 100* · ${textoPontuacao(nota)}`,
  ]
  if (lista.length) {
    linhas.push('', 'Os pontos que mais pedem atenção:', ...lista.map((p) => `• ${p}`))
  } else {
    linhas.push('', 'Nenhum desvio importante apareceu nas fotos. 👏')
  }
  linhas.push('', 'É uma triagem pelas fotos, não um diagnóstico.', '')
  linhas.push('Sua postura já tem nota. Agora veja seu exercício em vídeo: no Aluno Pro, você grava o agachamento, o app conta as repetições e mostra onde ajustar.')
  linhas.push(diasGratis > 0 ? `São ${diasGratis} dias grátis, sem pagar nada agora.` : 'Posso te explicar como funciona.')
  linhas.push('', 'Quer começar o seu teste?')
  return linhas.join('\n')
}
