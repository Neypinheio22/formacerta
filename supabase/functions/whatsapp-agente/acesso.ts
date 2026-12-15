/** Operações de acesso. Senhas e links de confirmação nunca entram no retorno ao modelo/CRM. */
export type ResultadoAcesso = Record<string, unknown>
export type DependenciasAcesso = {
  consultar(email: string): Promise<{ existe: boolean; email_confirmado?: boolean }>
  reservarEnvio(): Promise<boolean>
  gerarCadastro(nome: string, email: string): Promise<{ link?: string; erro?: boolean; criado?: boolean }>
  enviarAcesso(email: string, link: string): Promise<boolean>
  recuperar(email: string): Promise<boolean>
}

export function dadosCadastroValidos(nome: string, email: string, autorizou: boolean) {
  return autorizou === true && nome.trim().length >= 3 && nome.trim().length <= 120 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && email.trim().length <= 254
}

export function ferramentasAcesso(d: DependenciasAcesso) {
  return {
    async criarAcessoAluno(nome: string, email: string, autorizou: boolean): Promise<ResultadoAcesso> {
      if (!dadosCadastroValidos(nome,email,autorizou)) return { criado:false, motivo:'Peça apenas o dado que falta: nome completo, e-mail ou autorização explícita após explicar os termos e a privacidade. Não use nome de outro cadastro.' }
      const destino=email.trim().toLowerCase()
      const conta=await d.consultar(destino)
      if (conta.existe) return { criado:false, ja_existe:true, email_confirmado:conta.email_confirmado, motivo:'A conta já existe. Não crie outra nem altere a senha. Ajude com confirmação ou recuperação de acesso.' }
      if (!await d.reservarEnvio()) return { criado:false, motivo:'Aguarde 10 minutos antes de outro envio.' }
      const cadastro=await d.gerarCadastro(nome.trim(),destino)
      if (!cadastro.link || cadastro.erro) return { criado:cadastro.criado === true, acesso_enviado_por_email:false, motivo:'Não foi possível concluir o envio do acesso. Consulte o cadastro antes de repetir; se já existir, oriente usar Esqueci a senha no app para receber outro link. Encaminhe à equipe se persistir.' }
      const enviado=await d.enviarAcesso(destino,cadastro.link)
      return { criado:true, acesso_enviado_por_email:enviado, login:destino, precisa_confirmar_email:true,
        motivo:enviado ? 'O e-mail com o link de primeiro acesso foi aceito para envio. Peça conferir a caixa de entrada e o spam, abrir o link e definir a própria senha no FormaCerta. Não confirme recebimento, login ou avaliação.' : 'A conta foi criada, mas a entrega do acesso falhou. Não prometa envio. Oriente usar Esqueci a senha no app para receber outro link ou encaminhe à equipe. Não crie outra conta.' }
    },
    async recuperarSenha(email: string): Promise<ResultadoAcesso> {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length>254) return {enviado:false,motivo:'Peça o e-mail completo.'}
      if (!await d.reservarEnvio()) return {enviado:false,motivo:'Já houve um envio há menos de 10 minutos. Oriente a conferir caixa de entrada e Spam.'}
      const enviado=await d.recuperar(email.trim().toLowerCase())
      return { enviado, motivo:enviado ? 'Solicitação de recuperação enviada. Se houver conta, o e-mail terá o link para escolher uma nova senha. Não peça nem tente adivinhar a senha.' : 'Não foi possível solicitar a recuperação. Encaminhe para a equipe se persistir.' }
    },
  }
}

/** Vincula a autorização explícita à última proposta e ao endereço mais recente. */
export function cadastroAutorizadoNoHistorico(historico: {autor: string; texto: string}[], nome: string, email: string) {
  if (!dadosCadastroValidos(nome,email,true)) return false
  const normalizar=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
  const emails=(s:string)=>s.toLowerCase().match(/[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}/g)??[]
  const ultimo=historico.at(-1)
  const proposta=historico.at(-2)
  if(ultimo?.autor !== 'entrada' || proposta?.autor !== 'robo') return false
  const resposta=normalizar(ultimo.texto).replace(/[.!]+$/, '').trim()
  if(!/^(autorizo(?: a criacao(?: da conta)?)?|sim,? autorizo|sim,? pode criar|pode criar)$/.test(resposta)) return false
  const destino=email.trim().toLowerCase()
  const pergunta=normalizar(proposta.texto)
  const confirmados=emails(proposta.texto)
  if(new Set(confirmados).size !== 1 || confirmados[0] !== destino ||
     !pergunta.includes('https://formacerta.app.br/privacidade.html') ||
     !/\b(criar|criacao)\b/.test(pergunta) || !/\bconta (?:gratuita )?de alun[oa]\b/.test(pergunta) ||
     !/\b(autoriza|autorizo)\b/.test(pergunta) || !/\btermos\b/.test(pergunta) ||
     !/\bdados de saude\b/.test(pergunta) || !/\bprimeiro acesso\b/.test(pergunta)) return false
  const entradas=historico.slice(0,-2).filter(t=>t.autor==='entrada')
  const ultimoComEmail=entradas.filter(t=>t.texto.includes('@')).at(-1)
  const informados=emails(ultimoComEmail?.texto??'')
  return new Set(informados).size === 1 && informados[0] === destino &&
    entradas.some(t=>normalizar(t.texto).includes(normalizar(nome)))
}
