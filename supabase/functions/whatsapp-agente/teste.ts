/** Mensagens de WhatsApp durante o teste grátis do Aluno Pro (textos aprovados pelo Ney em 6/dez/2026).
 * Regras puras e testáveis: não acessam banco nem WhatsApp.
 */

export type EtapaTeste = 'dia1' | 'dia3' | 'dia5' | 'ultimo'

const HORA = 3600_000

/** Marca que vai no histórico da conversa, para o agente saber de onde veio a mensagem. */
export const MARCA_TESTE: Record<EtapaTeste, string> = {
  dia1: '[Teste do Aluno Pro: mensagem do dia 1]',
  dia3: '[Teste do Aluno Pro: mensagem do dia 3]',
  dia5: '[Teste do Aluno Pro: mensagem do dia 5]',
  ultimo: '[Teste do Aluno Pro: mensagem do último dia]',
}

/**
 * Qual mensagem vale agora, pelo início e pelo fim do teste.
 * Cada uma tem uma janela de 24 horas; fora dela, não é mandada (não manda atrasada).
 * - dia 1: do início (depois de 5 minutos) até 24 horas;
 * - dia 3: de 48 a 72 horas depois do início;
 * - dia 5: de 72 a 48 horas antes do fim ("acaba em 2 dias");
 * - último dia: nas últimas 24 horas.
 * Se o teste for curto e as janelas se cruzarem, vale a mais perto do fim.
 */
export function etapaDoTeste(inicio: Date, fim: Date, agora: Date): EtapaTeste | null {
  const desde = (agora.getTime() - inicio.getTime()) / HORA
  const falta = (fim.getTime() - agora.getTime()) / HORA
  if (falta <= 0 || desde < 0) return null
  if (falta <= 24) return 'ultimo'
  if (falta > 48 && falta <= 72) return 'dia5'
  if (desde >= 48 && desde < 72 && falta > 72) return 'dia3'
  if (desde >= 5 / 60 && desde < 24 && falta > 72) return 'dia1'
  return null
}

/** Dias do teste, arredondados (ex.: 7). */
export function diasDoTeste(inicio: Date, fim: Date): number {
  return Math.max(1, Math.round((fim.getTime() - inicio.getTime()) / (24 * HORA)))
}

/** R$ no jeito dos textos aprovados: 24,90 e 249 (sem ",00"). */
export function reais(valor: number): string {
  const inteiro = Math.abs(valor - Math.round(valor)) < 0.005
  return 'R$ ' + (inteiro ? String(Math.round(valor)) : valor.toFixed(2).replace('.', ','))
}

/** Quantos meses de graça o anual dá em relação a 12 mensais (ex.: 249 contra 298,80 = 2). */
export function mesesDeGraca(mensal: number, anual: number): number {
  if (mensal <= 0 || anual <= 0) return 0
  return Math.floor((12 * mensal - anual) / mensal + 1e-9)
}

export type Precos = { mensal: number; anual: number }

/** O texto aprovado de cada etapa. Preços e dias vêm do sistema, para nunca ficarem velhos. */
export function textoDoTeste(etapa: EtapaTeste, dias: number, precos: Precos): string {
  switch (etapa) {
    case 'dia1':
      return [
        `Seus ${dias} dias de Aluno Pro começaram! 🔥`,
        'Dica para hoje: grave uma série de agachamento com o celular de lado, a uns 2 metros. O app conta as repetições e mostra o que ajustar.',
        'Conseguiu gravar?',
      ].join('\n')
    case 'dia3':
      return [
        'Como está indo o treino?',
        'Já viu a aba de evolução? Cada exercício gravado vira um registro para você comparar depois.',
        'Qual exercício você mais quer acertar?',
      ].join('\n')
    case 'dia5': {
      const meses = mesesDeGraca(precos.mensal, precos.anual)
      const anual = meses >= 1
        ? `Ou ${reais(precos.anual)} por ano, que sai como ${meses === 1 ? '1 mês' : `${meses} meses`} de graça.`
        : `Ou ${reais(precos.anual)} por ano.`
      return [
        'Seu teste do Aluno Pro acaba em 2 dias.',
        `Se quiser continuar, é ${reais(precos.mensal)} por mês. ${anual}`,
        'Quer que eu te mande o Pix por aqui?',
      ].join('\n')
    }
    case 'ultimo':
      return [
        'Hoje é o último dia do seu teste.',
        `Para seguir com a correção em vídeo e a evolução, escolha mensal (${reais(precos.mensal)}) ou anual (${reais(precos.anual)}).`,
        'Se não quiser agora, tudo bem: sua avaliação grátis continua no app. Posso te ajudar com algo?',
      ].join('\n')
  }
}
