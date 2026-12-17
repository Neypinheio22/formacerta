import { describe, expect, it } from 'vitest'
import { deveMandarBoasVindas, pediuAvaliacaoGratis, pediuCadastro, respostaDireta, type TurnoTriagem } from './triagem'

const entrada = (texto: string): TurnoTriagem => ({ autor: 'entrada', texto })
const resposta = 'Claro! Você quer criar uma conta de aluno ou de profissional? Assim te passo o passo certo.'

describe('pedidos de cadastro não disparam o convite da avaliação', () => {
  it.each(['Quero me cadastrar.', 'Como faço pra me cadastrar?', 'Gostaria de fazer meu cadastro', 'Quero criar uma conta!', 'Cadastro'])('%s', texto => {
    expect(pediuCadastro(texto)).toBe(true)
    expect(deveMandarBoasVindas(texto)).toBe(false)
    expect(pediuAvaliacaoGratis(texto)).toBe(false)
    expect(respostaDireta([entrada(texto)])).toBe(resposta)
  })

  it('encaminha o perfil conhecido, dificuldades e pedidos mistos sem mandar boas-vindas', () => {
    for (const texto of ['Quero me cadastrar como profissional', 'Como faço para me cadastrar e fazer a avaliação?', 'Não consigo me cadastrar']) {
      expect(deveMandarBoasVindas(texto)).toBe(false)
      expect(respostaDireta([entrada(texto)])).toBeNull()
    }
    expect(respostaDireta([entrada('Sou aluna'), entrada('Quero me cadastrar')])).toBeNull()
  })

  it('preserva avaliação explícita, saudação e suporte a conta existente', () => {
    expect(pediuAvaliacaoGratis('Como faço minha avaliação grátis?')).toBe(true)
    expect(deveMandarBoasVindas('Oi')).toBe(false)
    expect(respostaDireta([entrada('Oi')])).toBe('Oi! Como posso te ajudar hoje?')
    for (const texto of ['Já tenho cadastro', 'Não quero me cadastrar', 'Quero saber a situação do meu cadastro']) {
      expect(pediuCadastro(texto)).toBe(false)
      expect(respostaDireta([entrada(texto)])).not.toBe(resposta)
    }
  })
})
