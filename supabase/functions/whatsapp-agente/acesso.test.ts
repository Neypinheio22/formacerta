import { describe, expect, it, vi } from 'vitest'
import { dadosCadastroValidos, ferramentasAcesso, senhaInicial, type DependenciasAcesso } from './acesso'

function deps(): DependenciasAcesso {
  return {consultar:vi.fn().mockResolvedValue({existe:false}),reservarEnvio:vi.fn().mockResolvedValue(true),gerarCadastro:vi.fn().mockResolvedValue({criado:true,link:'https://auth.example/segredo'}),enviarAcesso:vi.fn().mockResolvedValue(true),recuperar:vi.fn().mockResolvedValue(true)}
}
describe('acesso assistido pelo WhatsApp',()=>{
  it('exige concordância e duas digitações iguais do e-mail',async()=>{
    const d=deps(),f=ferramentasAcesso(d)
    expect(dadosCadastroValidos('Natália Torres','aluna@example.com','outra@example.com',true)).toBe(false)
    await f.criarAcessoAluno('Natália Torres','aluna@example.com','aluna@example.com',false)
    expect(d.gerarCadastro).not.toHaveBeenCalled()
    expect(d.enviarAcesso).not.toHaveBeenCalled()
  })
  it('não altera nem cria acesso para uma conta existente',async()=>{
    const d=deps();vi.mocked(d.consultar).mockResolvedValue({existe:true,email_confirmado:true})
    expect(await ferramentasAcesso(d).criarAcessoAluno('Natália Torres','aluna@example.com','aluna@example.com',true)).toMatchObject({criado:false,ja_existe:true})
    expect(d.gerarCadastro).not.toHaveBeenCalled()
    expect(d.enviarAcesso).not.toHaveBeenCalled()
  })
  it('envia a senha ao e-mail sem retorná-la ao modelo ou histórico',async()=>{
    const d=deps();const r=await ferramentasAcesso(d).criarAcessoAluno(' Natália Torres ','ALUNA@example.com','aluna@example.com',true)
    expect(r).toMatchObject({criado:true,acesso_enviado_por_email:true,precisa_confirmar_email:true})
    const senha=vi.mocked(d.gerarCadastro).mock.calls[0][2]
    expect(d.enviarAcesso).toHaveBeenCalledWith('aluna@example.com',senha,'https://auth.example/segredo')
    expect(JSON.stringify(r)).not.toContain(senha)
    expect(JSON.stringify(r)).not.toContain('https://auth.example/segredo')
  })
  it('respeita o limite de envios antes de criar uma conta',async()=>{
    const d=deps();vi.mocked(d.reservarEnvio).mockResolvedValue(false)
    const r=await ferramentasAcesso(d).criarAcessoAluno('Natália Torres','aluna@example.com','aluna@example.com',true)
    expect(r.criado).toBe(false);expect(d.gerarCadastro).not.toHaveBeenCalled()
  })
  it('não promete entrega quando o envio falha',async()=>{
    const d=deps();vi.mocked(d.enviarAcesso).mockResolvedValue(false)
    expect(await ferramentasAcesso(d).criarAcessoAluno('Natália Torres','aluna@example.com','aluna@example.com',true)).toMatchObject({criado:true,acesso_enviado_por_email:false})
  })
  it('informa criação parcial sem repetir nem alterar a senha',async()=>{
    const d=deps();vi.mocked(d.gerarCadastro).mockResolvedValue({criado:true,erro:true})
    expect(await ferramentasAcesso(d).criarAcessoAluno('Natália Torres','aluna@example.com','aluna@example.com',true)).toMatchObject({criado:true,acesso_enviado_por_email:false})
    expect(d.enviarAcesso).not.toHaveBeenCalled()
  })
  it('solicita recuperação sem expor a existência da conta',async()=>{
    const d=deps();expect(await ferramentasAcesso(d).recuperarSenha('aluna@example.com')).toMatchObject({enviado:true})
    expect(d.recuperar).toHaveBeenCalledWith('aluna@example.com')
    expect(d.gerarCadastro).not.toHaveBeenCalled()
  })
  it('gera senhas diferentes com entropia e tipos de caracteres',()=>{
    const a=senhaInicial(),b=senhaInicial();expect(a).not.toBe(b);expect(a.length).toBeGreaterThan(30);expect(a).toMatch(/[A-Z]/);expect(a).toMatch(/[a-z]/);expect(a).toMatch(/\d/);expect(a).toMatch(/@/)
  })
})
