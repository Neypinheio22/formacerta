import { describe, expect, it, vi } from 'vitest'
import { cadastroAutorizadoNoHistorico, dadosCadastroValidos, ferramentasAcesso, type DependenciasAcesso } from './acesso'

function deps(): DependenciasAcesso {
  return {consultar:vi.fn().mockResolvedValue({existe:false}),reservarEnvio:vi.fn().mockResolvedValue(true),gerarCadastro:vi.fn().mockResolvedValue({criado:true,link:'https://auth.example/segredo'}),enviarAcesso:vi.fn().mockResolvedValue(true),recuperar:vi.fn().mockResolvedValue(true)}
}
describe('acesso assistido pelo WhatsApp',()=>{
  it('exige consentimento e um e-mail válido',async()=>{
    const d=deps(),f=ferramentasAcesso(d)
    expect(dadosCadastroValidos('Natália Torres','aluna.example.com',true)).toBe(false)
    await f.criarAcessoAluno('Natália Torres','aluna@example.com',false)
    expect(d.gerarCadastro).not.toHaveBeenCalled()
    expect(d.enviarAcesso).not.toHaveBeenCalled()
  })
  it('não altera nem cria acesso para uma conta existente',async()=>{
    const d=deps();vi.mocked(d.consultar).mockResolvedValue({existe:true,email_confirmado:true})
    expect(await ferramentasAcesso(d).criarAcessoAluno('Natália Torres','aluna@example.com',true)).toMatchObject({criado:false,ja_existe:true})
    expect(d.gerarCadastro).not.toHaveBeenCalled()
    expect(d.enviarAcesso).not.toHaveBeenCalled()
  })
  it('envia só o link ao e-mail, sem retornar o segredo ao modelo',async()=>{
    const d=deps();const r=await ferramentasAcesso(d).criarAcessoAluno(' Natália Torres ','ALUNA@example.com',true)
    expect(r).toMatchObject({criado:true,acesso_enviado_por_email:true,precisa_confirmar_email:true})
    expect(d.gerarCadastro).toHaveBeenCalledWith('Natália Torres','aluna@example.com')
    expect(d.enviarAcesso).toHaveBeenCalledWith('aluna@example.com','https://auth.example/segredo')
    expect(JSON.stringify(r)).not.toContain('https://auth.example/segredo')
  })
  it('respeita o limite de envios antes de criar uma conta',async()=>{
    const d=deps();vi.mocked(d.reservarEnvio).mockResolvedValue(false)
    const r=await ferramentasAcesso(d).criarAcessoAluno('Natália Torres','aluna@example.com',true)
    expect(r.criado).toBe(false);expect(d.gerarCadastro).not.toHaveBeenCalled()
  })
  it('não promete entrega quando o envio falha',async()=>{
    const d=deps();vi.mocked(d.enviarAcesso).mockResolvedValue(false)
    expect(await ferramentasAcesso(d).criarAcessoAluno('Natália Torres','aluna@example.com',true)).toMatchObject({criado:true,acesso_enviado_por_email:false})
  })
  it('informa criação parcial sem repetir nem alterar a senha',async()=>{
    const d=deps();vi.mocked(d.gerarCadastro).mockResolvedValue({criado:true,erro:true})
    expect(await ferramentasAcesso(d).criarAcessoAluno('Natália Torres','aluna@example.com',true)).toMatchObject({criado:true,acesso_enviado_por_email:false})
    expect(d.enviarAcesso).not.toHaveBeenCalled()
  })
  it('solicita recuperação sem expor a existência da conta',async()=>{
    const d=deps();expect(await ferramentasAcesso(d).recuperarSenha('aluna@example.com')).toMatchObject({enviado:true})
    expect(d.recuperar).toHaveBeenCalledWith('aluna@example.com')
    expect(d.gerarCadastro).not.toHaveBeenCalled()
  })
})

describe('autorização conferida nas mensagens reais',()=>{
  const nome='Natália Novaes Torres', email='aluna@example.com'
  const entrada=(texto:string)=>({autor:'entrada',texto})
  const proposta=(e=email)=>({autor:'robo',texto:`Você autoriza criar uma conta gratuita de aluno para ${e}? No primeiro acesso você poderá aceitar os termos e a autorização dos dados de saúde. https://formacerta.app.br/privacidade.html. Responda AUTORIZO.`})
  const base=[entrada(nome),entrada(email),proposta(),entrada('AUTORIZO')]
  it('aceita um único e-mail, com consentimento vinculado ao endereço',()=>{
    expect(cadastroAutorizadoNoHistorico(base,nome,email)).toBe(true)
  })
  it('aceita a correção do e-mail sem nova digitação quando a proposta usa o corrigido',()=>{
    expect(cadastroAutorizadoNoHistorico([entrada(nome),entrada('errado@example.com'),entrada(email),proposta(),entrada('Autorizo.')],nome,email)).toBe(true)
  })
  it('não aceita inventar dados, trocar o destino, reaproveitar autorização ou adivinhar endereço ambíguo',()=>{
    expect(cadastroAutorizadoNoHistorico(base,nome,'outra@example.com')).toBe(false)
    expect(cadastroAutorizadoNoHistorico(base,'Outra pessoa',email)).toBe(false)
    expect(cadastroAutorizadoNoHistorico([entrada(nome),entrada(email),entrada('outra@example.com'),proposta(),entrada('AUTORIZO')],nome,email)).toBe(false)
    expect(cadastroAutorizadoNoHistorico([entrada(nome),entrada(email+' ou outra@example.com'),proposta(),entrada('AUTORIZO')],nome,email)).toBe(false)
    expect(cadastroAutorizadoNoHistorico([...base,entrada('outra@example.com'),entrada('AUTORIZO')],nome,email)).toBe(false)
    expect(cadastroAutorizadoNoHistorico([entrada(nome),entrada(email),proposta('outra@example.com'),entrada('AUTORIZO')],nome,email)).toBe(false)
  })
  it('recusa sim ambíguo, negativa, autorização condicional ou uma proposta sem termos',()=>{
    for(const resposta of ['sim','sim, mas não quero criar','autorizo depois','pode criar se for grátis','autorizo para outra@example.com']) {
      expect(cadastroAutorizadoNoHistorico([...base.slice(0,-1),entrada(resposta)],nome,email)).toBe(false)
    }
    expect(cadastroAutorizadoNoHistorico(base.filter((_,i)=>i!==2),nome,email)).toBe(false)
    expect(cadastroAutorizadoNoHistorico([entrada(nome),entrada(email),{...proposta(),texto:proposta().texto.replace('os termos','a página')},entrada('AUTORIZO')],nome,email)).toBe(false)
  })
})
