import { it } from 'vitest'
import { confirmouInteresseNaAvaliacao, deveLembrarConvite } from './lembreteConvite'
const casos: Array<[string, boolean, Array<[string, string]>]> = [
  ["pedido de cadastro seguido de convite indevido",false,[["entrada","Quero me cadastrar."],["robo","Toque para começar [Convite individual enviado]"]]],
  ["botão e tutorial não demonstram interesse",false,[["entrada","Oi"],["robo","[Convite individual enviado]"],["robo","[Vídeo: tutorial da avaliação]"]]],
  ["pedido explícito de avaliação grátis",true,[["entrada","Como faço minha avaliação grátis?"],["robo","[Convite individual enviado]"],["robo","[Vídeo: tutorial da avaliação]"]]],
  ["pedido explícito de avaliação postural",true,[["entrada","Eu quero fazer uma avaliação postural."],["robo","[Convite individual enviado]"]]],
  ["cadastro mais recente substitui pedido antigo",false,[["entrada","Quero avaliação grátis."],["robo","[Convite individual enviado]"],["entrada","Agora quero criar uma conta."],["robo","Você quer conta de aluno ou profissional?"]]],
  ["pedido novo de avaliação após cadastro",true,[["entrada","Quero fazer cadastro"],["robo","Você quer conta de aluno ou profissional?"],["entrada","Quero fazer a avaliação."],["robo","[Convite individual enviado]"]]],
  ["sim após oferta inequívoca",true,[["robo","Sua primeira avaliação é grátis. Quer que eu te envie o botão da avaliação?"],["entrada","Sim, por favor."],["robo","[Convite individual enviado]"]]],
  ["sim para dúvida de conta",false,[["robo","Sua primeira avaliação é grátis. Você já tem conta?"],["entrada","Sim."],["robo","[Convite individual enviado]"]]],
  ["sim para tutorial não autoriza lembrete",false,[["robo","Quer que eu explique as fotos?"],["entrada","Sim."],["robo","[Vídeo: tutorial da avaliação]"]]],
  ["negativa explícita",false,[["entrada","Não quero fazer avaliação grátis."],["robo","[Convite individual enviado]"]]],
  ["resposta ambígua sem contexto",false,[["entrada","1"],["robo","[Convite individual enviado]"]]],
  ["sem mensagem recebida",false,[["robo","[Convite individual enviado]"]]],
  ["entrou outra intenção na última mensagem",false,[["entrada","Quero avaliação grátis."],["robo","[Convite individual enviado]"],["entrada","Quanto custa o personal?"],["robo","Personal à parte."]]],
  ["escolheu avaliação grátis no menu",true,[["robo","Escolha:\n1. Avaliação postural grátis\n2. Aluno Pro"],["entrada","1"],["robo","[Convite individual enviado]"]]],
  ["escolheu cadastro no menu",false,[["robo","Escolha:\n1. Cadastro\n2. Avaliação postural grátis"],["entrada","1"],["robo","[Convite individual enviado]"]]],
]
const agora = Date.parse('2026-12-16T12:00:00Z')
const situacao = { agora, ultimaEntradaEm: '2026-12-16T09:00:00Z', ultimoAutor: 'robo',
  convite: { enviado_em: null, expira_em: '2026-12-20T12:00:00Z', lembrete_convite_em: null } }
for (const [nome, esperado, turnos] of casos) {
  it(nome, () => {
    const historico = turnos.map(([autor, texto]) => ({ autor, texto }))
    if ((confirmouInteresseNaAvaliacao(historico) && deveLembrarConvite(situacao)) !== esperado) throw new Error(nome)
  })
}
it('não lembra avaliação concluída, vencida ou já lembrada', () => {
  for (const estado of [
    { ...situacao.convite, enviado_em: '2026-12-16T10:00:00Z' },
    { ...situacao.convite, expira_em: '2026-12-16T10:00:00Z' },
    { ...situacao.convite, lembrete_convite_em: '2026-12-16T10:00:00Z' },
  ]) if (deveLembrarConvite({ ...situacao, convite: estado })) throw new Error('lembrete indevido')
})
