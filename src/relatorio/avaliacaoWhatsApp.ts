import { computeScore } from '../pose/analysis'
import { VIEWS, type ViewResult } from '../pose/types'
import { secao, type Secao } from './conteudo'

/** Só apresenta pontuação quando as quatro vistas puderam ser analisadas. */
export function analiseCompleta(views: ViewResult[]) {
  return VIEWS.every(({ id }) => views.some((v) => v.view === id && v.findings.length > 0))
}

export function secaoWhatsApp(id: string, date: string, views: ViewResult[], preliminar = false): Secao {
  if (analiseCompleta(views)) {
    const s = secao({ tipo: 'postura', registro: { id, date, views, score: computeScore(views.flatMap((v) => v.findings)) } })
    if (!preliminar) return s
    return {
      ...s,
      linhas: s.linhas.filter((l) => l.rotulo !== 'Reavaliar em'),
      textos: ['Medidas calculadas pelo FormaCerta sobre a postura registrada nas fotos. Para orientar ajustes no treino, os achados devem ser considerados junto à observação dos movimentos por um profissional.'],
      listas: [],
    }
  }
  return {
    id, data: date, titulo: 'Avaliação de postura por fotos',
    linhas: [{ rotulo: 'Registro', valor: 'Quatro fotos recebidas para revisão profissional' }],
    textos: ['Leitura automática incompleta ou indisponível. Não foi atribuída pontuação.' + (preliminar ? '' : ' A conclusão abaixo foi registrada pelo profissional responsável após revisar as fotos.')],
    listas: [], observacoes: '',
    aviso: 'Triagem, não diagnóstico médico. Não substitui avaliação presencial quando necessária.',
  }
}
