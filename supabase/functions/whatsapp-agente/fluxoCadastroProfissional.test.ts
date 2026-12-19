import { describe, expect, it } from 'vitest'
import type { TurnoTriagem } from './triagem'
import { orientarCadastroProfissional } from './fluxoCadastroProfissional'

const entrada = (texto: string): TurnoTriagem => ({ autor: 'entrada', texto })
const robo = (texto: string): TurnoTriagem => ({ autor: 'robo', texto })
const pergunta = 'Entendi, é no FormaCerta mesmo. Só preciso saber qual conta você quer criar: *aluno* (para treinar e fazer avaliações) ou *profissional* (personal, fisioterapeuta)?'
const historico = [entrada('Quero me cadastrar.'), robo('Você quer criar uma conta de aluno ou de profissional?'), entrada('Forma certa'), robo(pergunta), entrada('Personal')]
describe('Cadastro profissional pelo WhatsApp', () => {
  it('usa Personal para escolher Profissional na conversa real, sem repetir a classificação', () => {
    const r = orientarCadastroProfissional(historico)!
    expect(r.video).toBe(false)
    expect(r.texto).toContain('escolha *Profissional*')
    expect(r.texto).toContain('Quer que eu te mande um vídeo')
  })
  it.each(['Sim', 'Pode mandar', 'Pode mandar o vídeo'])('envia o tutorial de cadastro após aceite: %s', (resposta) => {
    const convite = orientarCadastroProfissional(historico)!.texto
    expect(orientarCadastroProfissional([...historico, robo(convite), entrada(resposta)])?.video).toBe(true)
  })
  it('envia tutorial quando a pessoa já pede como criar conta de personal', () => {
    expect(orientarCadastroProfissional([entrada('Como faço para me cadastrar como personal?')])?.video).toBe(true)
  })
  it.each(['Personal', 'Sou personal', 'Bom dia', 'Sim', 'Quero um personal', 'Quero contratar um personal', 'Quero criar conta de aluno', 'Como faço minha avaliação grátis?', 'Já criei minha conta profissional', 'Não quero criar conta profissional', 'Esqueci a senha da conta profissional'])('não interfere em outros fluxos: %s', (texto) => {
    expect(orientarCadastroProfissional([entrada(texto)])).toBeNull()
  })
  it('não oferece o vídeo se a resposta foi Aluno', () => {
    expect(orientarCadastroProfissional([robo(pergunta), entrada('Aluno')])).toBeNull()
  })
  it('não usa uma pergunta antiga para classificar depois de mudança de assunto', () => {
    expect(orientarCadastroProfissional([robo(pergunta), entrada('Quero treino'), robo('Você treina em casa ou na academia?'), entrada('Personal')])).toBeNull()
  })
})

describe('abreviaturas no aceite do vídeo profissional', () => {
  const oferta = robo(orientarCadastroProfissional(historico)!.texto)
  it.each(['S', 's.', 'sm'])('confirma %s antes do vídeo', (abreviatura) => {
    const h = [...historico, oferta, entrada(abreviatura)]
    const r = orientarCadastroProfissional(h)!
    expect(r.video).toBe(false)
    expect(r.texto).toContain('você quis dizer “sim, pode mandar o vídeo”?')
    expect(orientarCadastroProfissional([...h, robo(r.texto), entrada('Sim')])?.video).toBe(true)
    expect(orientarCadastroProfissional([...h, robo(r.texto), entrada('Não')])?.video).toBe(false)
    expect(orientarCadastroProfissional([...h, robo(r.texto), entrada('Prefiro não receber o vídeo')])?.video).toBe(false)
    expect(orientarCadastroProfissional([...h, robo(r.texto), entrada('Quero fazer uma avaliação postural')])).toBeNull()
  })
  it('S repetido não autoriza envio, mas o sim por extenso retoma o fluxo', () => {
    const h = [...historico, oferta, entrada('S')]
    const c = orientarCadastroProfissional(h)!
    const h2 = [...h, robo(c.texto), entrada('S')]
    const r = orientarCadastroProfissional(h2)!
    expect(r.video).toBe(false)
    expect(r.texto).toContain('por extenso')
    expect(orientarCadastroProfissional([...h2, robo(r.texto), entrada('Sim')])?.video).toBe(true)
  })
  it('não interpreta S como sim fora do contexto do vídeo', () => {
    expect(orientarCadastroProfissional([entrada('S')])).toBeNull()
    expect(orientarCadastroProfissional([robo('Quer o link da avaliação?'), entrada('S')])).toBeNull()
  })
})
