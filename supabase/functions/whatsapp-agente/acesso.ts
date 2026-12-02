/** Operações de acesso. Senhas e links de confirmação nunca entram no retorno ao modelo/CRM. */
export type ResultadoAcesso = Record<string, unknown>
export type DependenciasAcesso = {
  consultar(email: string): Promise<{ existe: boolean; email_confirmado?: boolean }>
  reservarEnvio(): Promise<boolean>
  gerarCadastro(nome: string, email: string, senha: string): Promise<{ link?: string; erro?: boolean; criado?: boolean }>
  enviarAcesso(email: string, senha: string, link: string): Promise<boolean>
  recuperar(email: string): Promise<boolean>
}

export function dadosCadastroValidos(nome: string, email: string, confirmacao: string, autorizou: boolean) {
  return autorizou === true && nome.trim().length >= 3 && nome.trim().length <= 120 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().length <= 254 &&
    email.trim().toLowerCase() === confirmacao.trim().toLowerCase()
}

export function senhaInicial(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return 'Fc@' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('') + '9a'
}

export function ferramentasAcesso(d: DependenciasAcesso) {
  return {
    async criarAcessoAluno(nome: string, email: string, confirmacao: string, autorizou: boolean): Promise<ResultadoAcesso> {
      if (!dadosCadastroValidos(nome,email,confirmacao,autorizou)) return { criado:false, motivo:'Peça nome completo, e-mail digitado duas vezes e autorização após apresentar os termos e a privacidade. Não use nome de outro cadastro.' }
      const destino=email.trim().toLowerCase()
      const conta=await d.consultar(destino)
      if (conta.existe) return { criado:false, ja_existe:true, email_confirmado:conta.email_confirmado, motivo:'A conta já existe. Não crie outra nem altere a senha. Ajude com confirmação ou recuperação de acesso.' }
      if (!await d.reservarEnvio()) return { criado:false, motivo:'Aguarde 10 minutos antes de outro envio.' }
      const senha=senhaInicial()
      const cadastro=await d.gerarCadastro(nome.trim(),destino,senha)
      if (!cadastro.link || cadastro.erro) return { criado:cadastro.criado === true, acesso_enviado_por_email:false, motivo:'Não foi possível concluir o envio do acesso. Consulte o cadastro antes de repetir; se já existir, use confirmação e recuperação de senha. Encaminhe à equipe se persistir.' }
      const enviado=await d.enviarAcesso(destino,senha,cadastro.link)
      return { criado:true, acesso_enviado_por_email:enviado, login:destino, precisa_confirmar_email:true,
        motivo:enviado ? 'O e-mail contém o botão para confirmar a conta e a senha inicial. Oriente a confirmar e entrar; depois confira a liberação. Nunca diga que já entrou ou avaliou.' : 'A conta foi criada, mas a entrega do acesso falhou. Não prometa envio. Use reenviar confirmação e recuperação de senha ou encaminhe à equipe.' }
    },
    async recuperarSenha(email: string): Promise<ResultadoAcesso> {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length>254) return {enviado:false,motivo:'Peça o e-mail completo.'}
      if (!await d.reservarEnvio()) return {enviado:false,motivo:'Já houve um envio há menos de 10 minutos. Oriente a conferir caixa de entrada e Spam.'}
      const enviado=await d.recuperar(email.trim().toLowerCase())
      return { enviado, motivo:enviado ? 'Solicitação de recuperação enviada. Se houver conta, o e-mail terá o link para escolher uma nova senha. Não peça nem tente adivinhar a senha.' : 'Não foi possível solicitar a recuperação. Encaminhe para a equipe se persistir.' }
    },
  }
}

/** Confere a autorização nas mensagens reais, além dos parâmetros enviados pelo modelo. */
export function cadastroAutorizadoNoHistorico(historico: {autor: string; texto: string}[], nome: string, email: string) {
  const normalizar=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
  const ultimo=historico.at(-1)
  if(ultimo?.autor !== 'entrada') return false
  const resposta=normalizar(ultimo.texto)
  if(!/^(sim\b|autorizo\b|pode (criar|fazer)\b|concordo\b)/.test(resposta) || /\b(nao|depois|ainda)\b/.test(resposta)) return false
  const entradas=historico.filter(t=>t.autor==='entrada')
  const emailExato=email.trim().toLowerCase()
  const digitacoes=entradas.filter(t=>(t.texto.toLowerCase().match(/[^\s<>"'(),;:]+@[^\s<>"'(),;:]+\.[a-z]{2,}/g)??[]).some(e=>e === emailExato)).length
  if(digitacoes<2 || !entradas.some(t=>normalizar(t.texto).includes(normalizar(nome)))) return false
  const indice=historico.length-1
  const pergunta=historico.slice(0,indice).filter(t=>t.autor==='robo').slice(-3).map(t=>normalizar(t.texto)).join(' ')
  return pergunta.includes('formacerta.app.br/privacidade.html') && /\bcriar\b/.test(pergunta) && /\b(conta|cadastro)\b/.test(pergunta)
}
