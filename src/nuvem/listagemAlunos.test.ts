import { describe, expect, it } from 'vitest'
import { fichasSemAcesso } from './listagemAlunos'
import { fichaVazia, type Ficha } from './fichas'

const luana = { ...fichaVazia('Luana'), id: 'ficha-luana', aluno_id: null, telefone: '5592999999999' } as Ficha
const comConta = { ...luana, id: 'ficha-cema', nome: 'Cema', aluno_id: 'conta-cema' }
describe('fichas na lista administrativa de alunos', () => {
  it('inclui a ficha recebida sem cadastro de acesso', () => {
    expect(fichasSemAcesso([luana, comConta])).toEqual([luana])
  })
  it('encontra Luana por nome e telefone', () => {
    expect(fichasSemAcesso([luana], ' LUANA ')).toEqual([luana])
    expect(fichasSemAcesso([luana], '5592')).toEqual([luana])
    expect(fichasSemAcesso([luana], 'outra')).toEqual([])
  })
  it('deixa de listar a ficha separadamente quando uma conta é vinculada', () => {
    expect(fichasSemAcesso([{ ...luana, aluno_id: 'nova-conta-luana' }])).toEqual([])
  })
})
