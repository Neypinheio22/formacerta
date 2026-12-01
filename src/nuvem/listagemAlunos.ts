import type { Ficha } from './fichas'

/** Contas já aparecem pelo perfil. As fichas sem login também precisam estar em Alunos. */
export function fichasSemAcesso(fichas: Ficha[], busca = '') {
  const termo = busca.trim().toLocaleLowerCase('pt-BR')
  return fichas.filter((f) => !f.aluno_id && `${f.nome} ${f.telefone}`.toLocaleLowerCase('pt-BR').includes(termo))
}
