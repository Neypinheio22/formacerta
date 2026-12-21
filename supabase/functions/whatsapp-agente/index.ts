// Agente de WhatsApp do FormaCerta.
// A Meta chama esta função a cada mensagem que chega no número oficial. O agente
// (Claude) responde dúvidas do app, planos e cadastro, e passa para o Ney quando
// precisa. O Ney responde pela Administração → WhatsApp (ou pelo celular, se o
// número estiver num parceiro com coexistência): o robô fica quieto naquela
// conversa por algumas horas.
//
// Segredos (Supabase → Edge Functions → Secrets):
//   WHATSAPP_TOKEN         token permanente da Meta (usuário do sistema)
//   WHATSAPP_APP_SECRET    chave secreta do aplicativo na Meta (confere que o aviso veio da Meta)
//   WHATSAPP_VERIFY_TOKEN  senha inventada pelo Ney, colada também no Webhook da Meta
//   ANTHROPIC_API_KEY      chave da IA (console.anthropic.com)
// Opcionais: WHATSAPP_NUMERO_ID (id do número na Meta), AGENTE_MODELO, AGENTE_HORAS_HUMANO (padrão 12), RESEND_API_KEY e EMAIL_REMETENTE (já existem).
// Nome que aparece em cima das respostas da equipe pelo app: NOME_ATENDIMENTO (padrão "Atendimento FormaCerta").
// Venda por Pix: MP_ACCESS_TOKEN (já existe, o mesmo da função mercado-pago).
// Lembrete de 3 dias: WHATSAPP_MODELO_LEMBRETE (nome do modelo aprovado na Meta) e WHATSAPP_MODELO_IDIOMA (padrão pt_BR).
//
// Também é chamada a cada 5 minutos pelo pg_cron com {"tarefa": "lembretes"}:
// manda as mensagens agendadas pelo administrador, os lembretes de 24 horas e 3 dias
// e avisa quando um Pix gerado aqui foi pago (e move a conversa para "Fechou" no funil).
// Também manda as mensagens do teste grátis do Aluno Pro (dias 1, 3, 5 e último dia).
// Fora da janela de 24 horas, só vai se houver modelo aprovado na Meta para aquele dia
// (opcionais, cada envio é cobrado pela Meta): WHATSAPP_MODELO_TESTE_DIA1, WHATSAPP_MODELO_TESTE_DIA3,
// WHATSAPP_MODELO_TESTE_DIA5 e WHATSAPP_MODELO_TESTE_ULTIMO (o modelo recebe o primeiro nome como {{1}}).
import { cadastroAutorizadoNoHistorico, ferramentasAcesso } from './acesso.ts'
import Anthropic from 'npm:@anthropic-ai/sdk@1.4.0'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { escreverLembrete, MODELO_PADRAO, responder, type Ferramentas, type Turno } from './agente.ts'
import { BOAS_VINDAS, VIDEO_TUTORIAL_CAMINHO, VIDEO_TUTORIAL_LEGENDA, VIDEO_TUTORIAL_MARCA, videoTutorialJaEnviado, deveMandarBoasVindas, cicloDeSaudacao, esclarecerPedido, escolheuAvaliacaoDepoisDeEsclarecer, deveEncaminharMidia, falhaTecnicaRepetida, orientacaoContraRepeticao, pediuAvaliacaoGratis, respostaDireta, respostaInicialLead, triagemEtapaAvaliacao, mensagemStatusAvaliacao } from './triagem.ts'
import { orientarCadastroProfissional, URL_VIDEO_CADASTRO_PROFISSIONAL, MARCA_VIDEO_CADASTRO_PROFISSIONAL, LEGENDA_VIDEO_CADASTRO_PROFISSIONAL } from './fluxoCadastroProfissional.ts'
import { cicloDeMovimento, respostaSobreMovimento } from './fluxoMovimento.ts'
import { baixarAudioMeta } from './audio.ts'
import { diasDoTeste, etapaDoTeste, MARCA_TESTE, textoDoTeste, type EtapaTeste } from './teste.ts'
import { MARCA_RESULTADO, resultadoPronto, textoResultado } from './resultado.ts'
import { APRESENTACAO_TREINO, ofertaAposQualificacaoTreino, respostaAOfertaTreinoPro, ARQUIVO_EXEMPLO_TREINO, LEGENDA_EXEMPLO_TREINO, MARCA_EXEMPLO_TREINO, URL_EXEMPLO_TREINO, anexoDeFichaGluteos, cicloTreinoGluteos, intencaoDeTreino, podeAnexarExemploTreino, primeiroPassoDeTreino, respostaTreinoPorObjetivo, RESPOSTA_FICHA_GLUTEOS } from './fluxoTreino.ts'
import { confirmouInteresseNaAvaliacao, deveLembrarConvite, LEMBRETE_CONVITE, LEMBRETE_CONVITE_ATE_HORAS, LEMBRETE_CONVITE_DE_HORAS } from './lembreteConvite.ts'
import { baixarFotoMeta } from './fotos.ts'
import { assinaturaValida, lerAviso, mandarBotaoUrl, mandarDocumento, mandarImagem, mandarModelo, mandarVideo, mandarTexto, marcarLidaDigitando, type EcoDoCelular, type MensagemRecebida } from './whatsapp.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void }

const ADMIN = 'ney.comercial@gmail.com'
const APP = Deno.env.get('APP_URL') ?? 'https://formacerta.app.br/'
const HORAS_HUMANO = Number(Deno.env.get('AGENTE_HORAS_HUMANO') ?? '12') || 12
const HORAS_PASSOU = 24
const LIMITE_RESPOSTAS_DIA = 30
const ESPERA_MS = 3000
const CODIGO_MINUTOS = 15
const CODIGO_TENTATIVAS = 5
const MP = 'https://api.mercadopago.com'

const banco = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

const escapar = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const daquiHoras = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()

async function avisarNey(telefone: string, nome: string, motivo: string, resumo: string) {
  const chave = Deno.env.get('RESEND_API_KEY')
  if (!chave) return
  const html = `
    <div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
      <p>O robô do WhatsApp passou uma conversa para você.</p>
      <p><strong>Quem:</strong> ${escapar(nome || 'Sem nome')} (+${escapar(telefone)})<br>
      <strong>Motivo:</strong> ${escapar(motivo)}</p>
      <p>${escapar(resumo)}</p>
      <p><a href="${APP}" style="background:#36f294;color:#020b16;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Abrir o FormaCerta</a></p>
      <p style="color:#555">Responda em Administração → WhatsApp. O robô fica quieto nessa conversa por ${HORAS_PASSOU} horas, ou até você tocar em "Devolver ao robô".</p>
    </div>`
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('EMAIL_REMETENTE') || 'FormaCerta <onboarding@resend.dev>',
      to: [ADMIN],
      subject: `WhatsApp: ${nome || telefone} precisa de você (${motivo})`,
      html,
    }),
  }).catch((e) => console.error('Resend', e))
}

type Conversa = {
  id: string
  telefone: string
  nome: string
  numero_id: string
  atendimento: 'robo' | 'humano'
  humano_ate: string | null
  ultimo_reenvio_em: string | null
  usuario_id: string | null
  codigo_hash: string | null
  codigo_email: string | null
  codigo_expira_em: string | null
  codigo_enviado_em: string | null
  codigo_tentativas: number
}
const CAMPOS_CONVERSA = 'id, telefone, nome, numero_id, atendimento, humano_ate, ultimo_reenvio_em, usuario_id, codigo_hash, codigo_email, codigo_expira_em, codigo_enviado_em, codigo_tentativas'

const emailValido = (e: string) => /^\S+@\S+\.\S+$/.test(e)

async function resumir(texto: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto)))
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Código de 6 números para provar que a conta é de quem está no WhatsApp. */
async function mandarCodigoPorEmail(email: string, codigo: string): Promise<boolean> {
  const chave = Deno.env.get('RESEND_API_KEY')
  if (!chave) return false
  const html = `
    <div style="font-family:Arial,sans-serif;font-size:15px;color:#111">
      <p>Seu código para continuar no WhatsApp do FormaCerta:</p>
      <p style="font-size:30px;font-weight:bold;letter-spacing:6px">${codigo}</p>
      <p>Digite esse código na conversa do WhatsApp. Ele vale por ${CODIGO_MINUTOS} minutos.</p>
      <p style="color:#555">Se não foi você que pediu, ignore este e-mail: sem o código ninguém mexe na sua conta.</p>
    </div>`
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: Deno.env.get('EMAIL_REMETENTE') || 'FormaCerta <onboarding@resend.dev>',
      to: [email],
      subject: `${codigo} é o seu código do FormaCerta`,
      html,
    }),
  }).catch(() => null)
  return !!r?.ok
}

/** Cria o Pix no Mercado Pago para um pagamento pendente (igual à função mercado-pago). */
async function criarPix(pagamentoId: string, email: string): Promise<{ codigo: string; link: string | null } | null> {
  const tokenMp = Deno.env.get('MP_ACCESS_TOKEN')
  if (!tokenMp) return null
  const { data: pg } = await banco.from('pagamentos').select('id, valor, descricao, situacao, pix_copia_cola, link_pagamento').eq('id', pagamentoId).maybeSingle()
  if (!pg || pg.situacao !== 'pendente') return null
  if (pg.pix_copia_cola) return { codigo: pg.pix_copia_cola, link: pg.link_pagamento ?? null }
  const r = await fetch(`${MP}/v1/payments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tokenMp}`, 'Content-Type': 'application/json', 'X-Idempotency-Key': `pix-${pg.id}` },
    body: JSON.stringify({
      transaction_amount: Number(pg.valor),
      description: `FormaCerta: ${pg.descricao}`,
      payment_method_id: 'pix',
      payer: { email },
      external_reference: pg.id,
      notification_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/mercado-pago-aviso`,
    }),
  })
  const mp = await r.json().catch(() => null)
  const pix = mp?.point_of_interaction?.transaction_data
  if (!r.ok || !pix?.qr_code) {
    console.error('Mercado Pago não gerou o Pix', r.status, JSON.stringify(mp)?.slice(0, 500))
    return null
  }
  await banco
    .from('pagamentos')
    .update({ forma: 'pix', gateway_id: String(mp.id), pix_copia_cola: pix.qr_code, pix_qr: pix.qr_code_base64 ?? null, link_pagamento: pix.ticket_url ?? null })
    .eq('id', pg.id)
  return { codigo: pix.qr_code, link: pix.ticket_url ?? null }
}

/** Linha de contexto para o robô quando a conversa já está ligada a uma conta. */
async function contextoDaConta(c: Conversa): Promise<string> {
  if (!c.usuario_id) return ''
  const { data } = await banco.rpc('whatsapp_resumo_conta', { p_usuario: c.usuario_id })
  return data ? `[Conta ligada (código confirmado): ${JSON.stringify(data)}]` : ''
}

type Imagem = { chave: string; titulo: string; quando_usar: string; legenda: string; url: string }
/** O que vai logo depois da resposta do robô: texto (código do Pix) ou imagem de passo a passo. */
type Extra = string | { imagem: string; legenda: string; titulo: string } | { video: string; legenda: string; titulo: string }
const MAX_IMAGENS_POR_RESPOSTA = 2

/** Imagens ligadas em Administração → WhatsApp → Imagens do robô. */
async function carregarImagens(): Promise<Imagem[]> {
  const { data, error } = await banco.from('whatsapp_imagens').select('chave, titulo, quando_usar, legenda, url').eq('ativo', true).order('ordem').limit(30)
  if (error) console.error('Imagens do robô', error.message)
  return (data ?? []) as Imagem[]
}

function listaDeImagens(imagens: Imagem[]): string {
  if (!imagens.length) return ''
  return `[Imagens que você pode mandar com mandar_imagem:\n${imagens.map((i) => `- ${i.chave}: ${i.titulo}. Quando usar: ${i.quando_usar || i.titulo}`).join('\n')}]`
}

async function abrirConversa(telefone: string, nome: string, numeroId = '', entrada = false): Promise<Conversa> {
  const dados: Record<string, unknown> = { telefone, ultima_mensagem_em: new Date().toISOString() }
  if (entrada) dados.ultima_entrada_em = dados.ultima_mensagem_em
  if (nome) dados.nome = nome.slice(0, 120)
  if (numeroId) dados.numero_id = numeroId
  const { data, error } = await banco
    .from('whatsapp_conversas')
    .upsert(dados, { onConflict: 'telefone' })
    .select(CAMPOS_CONVERSA)
    .single()
  if (error || !data) throw new Error(`Conversa: ${error?.message}`)
  return data as Conversa
}

/** Guarda a mensagem. Devolve null se ela já tinha chegado antes (a Meta repete avisos). */
async function guardar(conversaId: string, autor: Turno['autor'], texto: string, waId: string | null, midia?: { midia_tipo: string; midia_id: string | null }): Promise<number | null> {
  const { data, error } = await banco
    .from('whatsapp_mensagens')
    .insert({ conversa_id: conversaId, autor, texto: texto.slice(0, 8000), wa_id: waId, ...midia })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') return null
    throw new Error(`Mensagem: ${error.message}`)
  }
  return data.id as number
}

/** Salva a gravação em bucket privado e registra o identificador para recuperação.
 * Falha na mídia não bloqueia o atendimento nem a transferência ao humano.
 */
async function salvarAudioDaMensagem(m: MensagemRecebida, idMensagem: number, conversaId: string, token: string) {
  if (m.tipo !== 'audio') return
  const { error: erroMeta } = await banco.from('whatsapp_mensagens')
    .update({ midia_tipo: 'audio', midia_id: m.midiaId || null }).eq('id', idMensagem)
  if (erroMeta) {
    console.error('Não foi possível registrar identificador do áudio', erroMeta.message)
    return
  }
  if (!m.midiaId) {
    console.error('Webhook de áudio sem identificador de mídia')
    return
  }
  try {
    const audio = await baixarAudioMeta(m.midiaId, token)
    const extensoes: Record<string, string> = { 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/amr': 'amr', 'audio/3gpp': '3gp', 'audio/opus': 'opus', 'audio/webm': 'webm', 'audio/x-m4a': 'm4a' }
    const caminho = `${conversaId}/${idMensagem}.${extensoes[audio.tipo] || 'bin'}`
    const { error: erroUpload } = await banco.storage.from('whatsapp-audios')
      .upload(caminho, audio.dados, { contentType: audio.tipo, upsert: false })
    if (erroUpload) throw erroUpload
    const { error: erroBanco } = await banco.from('whatsapp_mensagens')
      .update({ midia_caminho: caminho }).eq('id', idMensagem)
    if (erroBanco) throw erroBanco
  } catch (e) {
    console.error('Não foi possível salvar a gravação recebida', e)
  }
}

async function salvarFotoDaMensagem(m: MensagemRecebida, idMensagem: number, conversaId: string, token: string) {
  if (m.tipo !== 'image') return
  const { error } = await banco.from('whatsapp_mensagens')
    .update({ midia_tipo: 'image', midia_id: m.midiaId || null }).eq('id', idMensagem)
  if (error) { console.error('Não foi possível registrar a foto', error.message); return }
  if (!m.midiaId) return
  try {
    const foto = await baixarFotoMeta(m.midiaId, token)
    const caminho = `${conversaId}/${idMensagem}.${foto.extensao}`
    const { error: uploadErro } = await banco.storage.from('whatsapp-fotos').upload(caminho, foto.dados, { contentType: foto.tipo, upsert: false })
    if (uploadErro && !/already exists|duplicate/i.test(uploadErro.message)) throw uploadErro
    const { error: updateErro } = await banco.from('whatsapp_mensagens').update({ midia_caminho: caminho }).eq('id', idMensagem)
    if (updateErro) throw updateErro
  } catch { console.error('Não foi possível salvar a foto recebida; identificador preservado para recuperação pelo CRM.') }
}

async function passarParaHumano(c: Conversa, motivo: string, resumo: string) {
  const { error } = await banco
    .from('whatsapp_conversas')
    .update({ atendimento: 'humano', humano_ate: daquiHoras(HORAS_PASSOU), motivo_humano: motivo.slice(0, 500) })
    .eq('id', c.id)
  if (error) throw new Error(error.message)

  const { error: etapaErro } = await banco.from('whatsapp_conversas')
    .update({ etapa: 'follow_up', etapa_em: new Date().toISOString() })
    .eq('id', c.id)
    .in('etapa', ['novo', 'conversando', 'aguardando'])
  if (etapaErro) console.error('Etapa do atendimento humano', etapaErro.message)

  await avisarNey(c.telefone, c.nome, motivo, resumo)
}

async function enviarConviteAvaliacao(c: Conversa, token: string, texto?: string) {
  const convite = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('')
  const { data, error } = await banco.rpc('avaliacao_whatsapp_emitir', { p_conversa:c.id, p_convite:convite })
  if (error) return { enviado:false, motivo:'Não foi possível abrir o convite. Encaminhe à equipe.' }
  if (data !== true) return { enviado:false, avaliacao_recebida:true, motivo:'A avaliação já foi recebida. Consulte verificar_progresso e aguarde a revisão da equipe.' }
  const url = new URL('/avaliacao-whatsapp/', APP)
  url.hash = new URLSearchParams({convite}).toString()
  const mensagem = texto ?? 'Sua avaliação de postura é grátis. Abra o botão, preencha nome e objetivo e tire as quatro fotos com o corpo inteiro, incluindo os pés. Não precisa criar conta. Depois de enviar, a sua nota de 0 a 100 aparece na hora, na página e aqui no WhatsApp.'
  const id = await mandarBotaoUrl(c.numero_id,token,c.telefone,mensagem,'Avaliação grátis',url.href)
    ?? await mandarTexto(c.numero_id,token,c.telefone,`${mensagem}\n\n${url.href}`,false)
  if (!id) return {enviado:false,motivo:'A entrega pelo WhatsApp falhou. Não confirme o envio.'}
  await guardar(c.id,'robo',`${mensagem} [Convite individual enviado]`,id)
  return {enviado:true,motivo:'Botão individual enviado nesta conversa. Oriente a abrir e diga uma etapa por vez. Não repita o link nem peça cadastro.'}
}

const VIDEO_TUTORIAL = new URL(VIDEO_TUTORIAL_CAMINHO, APP).href

/** Manda o vídeo tutorial da avaliação uma vez por conversa (as boas-vindas e o pedido de avaliação grátis já levam). */
async function enviarVideoTutorial(c: Conversa, token: string) {
  const { count } = await banco.from('whatsapp_mensagens').select('id', { count: 'exact', head: true })
    .eq('conversa_id', c.id).eq('autor', 'robo').like('texto', `${VIDEO_TUTORIAL_MARCA}%`)
  if ((count ?? 0) > 0) return
  const id = await mandarVideo(c.numero_id, token, c.telefone, VIDEO_TUTORIAL, VIDEO_TUTORIAL_LEGENDA)
  if (id) await guardar(c.id, 'robo', `${VIDEO_TUTORIAL_MARCA} ${VIDEO_TUTORIAL_LEGENDA}`, id)
}

/** `extras`: mensagens que vão logo depois da resposta do robô (ex.: o código do Pix, imagens). */
function ferramentas(c: Conversa, extras: Extra[] = [], imagens: Imagem[] = [], historico: Turno[] = []): Ferramentas {
  const acesso = ferramentasAcesso({
    async consultar(email) {
      const {data,error}=await banco.rpc('whatsapp_situacao_cadastro',{p_email:email})
      if(error) throw new Error('Consulta de cadastro indisponível.')
      return data
    },
    async reservarEnvio() {
      const limite=daquiHoras(-1/6)
      const agora=new Date().toISOString()
      const {data,error}=await banco.from('whatsapp_conversas').update({ultimo_reenvio_em:agora}).eq('id',c.id)
        .or(`ultimo_reenvio_em.is.null,ultimo_reenvio_em.lt.${limite}`).select('id').maybeSingle()
      if(error || !data) return false
      c.ultimo_reenvio_em=agora
      return true
    },
    async gerarCadastro(nome,email) {
      // A reserva de identidade é atômica no Auth: nunca reutiliza conta existente.
      const {data:novo,error:erroNovo}=await banco.auth.admin.createUser({email,email_confirm:false,user_metadata:{nome,papel:'aluno'}})
      if(erroNovo || !novo.user) return {erro:true}
      const {data,error}=await banco.auth.admin.generateLink({type:'recovery',email,options:{redirectTo:APP}})
      if(error || !data.properties?.action_link || data.user?.id !== novo.user.id) return {criado:true,erro:true}
      return {criado:true,link:data.properties.action_link}
    },
    async enviarAcesso(email,link) {
      const chave=Deno.env.get('RESEND_API_KEY')
      if(!chave) return false
      try {
        const r=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${chave}`,'Content-Type':'application/json'},body:JSON.stringify({
          from:Deno.env.get('EMAIL_REMETENTE') || 'FormaCerta <avisos@formacerta.app.br>',to:[email],subject:'Seu acesso ao FormaCerta',
          html:`<p>Você solicitou uma conta de aluno pelo atendimento do FormaCerta.</p><p><a href="${escapar(link)}">Confirmar e-mail e definir minha senha</a></p><p>Use este link para escolher sua senha no FormaCerta. Se ele expirar, entre em ${escapar(APP)} e use Esqueci a senha. Não compartilhe o link nem sua senha.</p>`
        })})
        return r.ok
      } catch {return false}
    },
    async recuperar(email) {
      const {error}=await banco.auth.resetPasswordForEmail(email,{redirectTo:APP})
      return !error
    },
  })
  return {
    ...acesso,
    async criarAcessoAluno(nome,email,autorizou) {
      if(!cadastroAutorizadoNoHistorico(historico,nome,email)) return {criado:false,motivo:'Confira nome e último e-mail informado. Mostre esse e-mail na proposta de conta gratuita de aluno, explique termos, dados de saúde no primeiro acesso e privacidade, e peça a resposta AUTORIZO. Não peça nova digitação do e-mail.'}
      return await acesso.criarAcessoAluno(nome,email,autorizou)
    },
    async enviarAvaliacaoGratis() {
      return await enviarConviteAvaliacao(c,Deno.env.get('WHATSAPP_TOKEN')!)
    },
    async verificarProgresso() {
      const {data:avaliacao,error:erroAvaliacao}=await banco.from('avaliacoes_whatsapp').select('enviado_em,analise').eq('conversa_id',c.id).maybeSingle()
      if(erroAvaliacao) return {erro:'Não foi possível conferir a avaliação agora.'}
      const convite={fotos_recebidas:Boolean(avaliacao?.enviado_em),analise_completa:avaliacao?.analise?.completa === true}
      if(!c.usuario_id) return {...convite,conta_verificada:false,orientacao:'Para verificar dados da conta no app, use vincular_conta e confirmar_codigo. O envio pelo convite já foi conferido nesta conversa.'}
      const [{data:conta,error},{count,error:erroResultados}]=await Promise.all([
        banco.rpc('whatsapp_resumo_conta',{p_usuario:c.usuario_id}),
        banco.from('resultados').select('id',{count:'exact',head:true}).eq('aluno_id',c.usuario_id).eq('tipo','postura'),
      ])
      if(error || erroResultados) return {erro:'Não foi possível conferir o progresso da conta.'}
      return {...convite,conta_verificada:true,conta,avaliacoes_posturais_salvas:count ?? 0,orientacao:'Cadastro, login e avaliação salva são etapas diferentes. Se não há avaliação recebida ou salva, ajude a concluir o envio.'}
    },
    async verPlanos() {
      const [{ data: planos }, { data: config }] = await Promise.all([
        banco.from('planos').select('id, publico, nome, descricao, preco_mensal, preco_anual, limite_alunos, profissionais, recursos').eq('ativo', true).order('publico').order('ordem'),
        banco.from('config_cobranca').select('dias_gratis').maybeSingle(),
      ])
      return {
        planos: (planos ?? []).map((p) => ({ ...p, publico: p.publico === 'profissional' ? 'personal' : 'aluno', limite_alunos: p.limite_alunos ?? 'ilimitado' })),
        dias_gratis_no_primeiro_plano_pago: config?.dias_gratis ?? 0,
        observacao: 'Plano anual = preço anual pago de uma vez. Alunos de personal com plano Essencial, Pro ou Estúdio ganham o Aluno Pro.',
      }
    },
    async consultarCadastro(email) {
      if (!/^\S+@\S+\.\S+$/.test(email)) return { erro: 'E-mail inválido. Peça o e-mail completo.' }
      const { data, error } = await banco.rpc('whatsapp_situacao_cadastro', { p_email: email })
      if (error) throw new Error(error.message)
      return data
    },
    async reenviarConfirmacao(email) {
      if (!/^\S+@\S+\.\S+$/.test(email)) return { erro: 'E-mail inválido.' }
      if (c.ultimo_reenvio_em && Date.now() - new Date(c.ultimo_reenvio_em).getTime() < 10 * 60_000) {
        return { enviado: false, motivo: 'Já foi reenviado há menos de 10 minutos. Peça para aguardar e olhar no Spam.' }
      }
      const { data: s } = await banco.rpc('whatsapp_situacao_cadastro', { p_email: email })
      if (!s?.existe) return { enviado: false, motivo: 'Não existe cadastro com esse e-mail.' }
      if (s.email_confirmado) return { enviado: false, motivo: 'Esse e-mail já está confirmado.' }
      const { error } = await banco.auth.resend({ type: 'signup', email, options: { emailRedirectTo: APP } })
      if (error) return { enviado: false, motivo: error.message }
      c.ultimo_reenvio_em = new Date().toISOString()
      await banco.from('whatsapp_conversas').update({ ultimo_reenvio_em: c.ultimo_reenvio_em }).eq('id', c.id)
      return { enviado: true, remetente: 'avisos@formacerta.app.br' }
    },
    async passarParaHumano(motivo, resumo) {
      await passarParaHumano(c, motivo || 'atendimento', resumo)
      return { ok: true }
    },
    async vincularConta(email) {
      if (!emailValido(email)) return { enviado: false, motivo: 'E-mail inválido. Peça o e-mail completo.' }
      if (c.codigo_enviado_em && Date.now() - new Date(c.codigo_enviado_em).getTime() < 60_000) {
        return { enviado: false, motivo: 'Um código foi enviado há menos de 1 minuto. Peça para olhar a caixa de entrada e o Spam.' }
      }
      const { data: conta } = await banco.rpc('whatsapp_conta_por_email', { p_email: email })
      if (!conta?.existe) return { enviado: false, motivo: 'Não existe conta com esse e-mail. Confira o e-mail ou ajude a pessoa a se cadastrar.' }
      if (!conta.email_confirmado) return { enviado: false, motivo: 'O e-mail dessa conta ainda não foi confirmado. Use reenviar_confirmacao.' }
      const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0')
      const agora = new Date()
      c.codigo_hash = await resumir(`${c.id}:${codigo}`)
      c.codigo_email = String(conta.email)
      c.codigo_expira_em = new Date(agora.getTime() + CODIGO_MINUTOS * 60_000).toISOString()
      c.codigo_enviado_em = agora.toISOString()
      c.codigo_tentativas = 0
      const {error:erroCodigo} = await banco
        .from('whatsapp_conversas')
        .update({ usuario_id:null, codigo_hash: c.codigo_hash, codigo_email: c.codigo_email, codigo_expira_em: c.codigo_expira_em, codigo_enviado_em: c.codigo_enviado_em, codigo_tentativas: 0 })
        .eq('id', c.id)
      c.usuario_id=null
      if(erroCodigo) { c.codigo_hash=null; return {enviado:false,motivo:'Não foi possível registrar a verificação. Tente novamente ou encaminhe à equipe.'} }
      if (!(await mandarCodigoPorEmail(c.codigo_email, codigo))) return { enviado: false, motivo: 'Não consegui mandar o e-mail agora. Passe para humano.' }
      return { enviado: true, remetente: 'avisos@formacerta.app.br', vale_minutos: CODIGO_MINUTOS }
    },
    async confirmarCodigo(codigo) {
      const limpo = codigo.replace(/\D/g, '')
      if (!c.codigo_hash || !c.codigo_email) return { ok: false, motivo: 'Nenhum código pedido. Peça o e-mail e use vincular_conta.' }
      if (!c.codigo_expira_em || new Date(c.codigo_expira_em).getTime() < Date.now()) return { ok: false, motivo: 'O código venceu. Use vincular_conta para mandar outro.' }
      if (c.codigo_tentativas >= CODIGO_TENTATIVAS) return { ok: false, motivo: 'Muitas tentativas erradas. Use vincular_conta para mandar um código novo.' }
      if (limpo.length !== 6 || (await resumir(`${c.id}:${limpo}`)) !== c.codigo_hash) {
        c.codigo_tentativas += 1
        await banco.from('whatsapp_conversas').update({ codigo_tentativas: c.codigo_tentativas }).eq('id', c.id)
        return { ok: false, motivo: 'Código errado.', tentativas_restantes: CODIGO_TENTATIVAS - c.codigo_tentativas }
      }
      const { data: conta } = await banco.rpc('whatsapp_conta_por_email', { p_email: c.codigo_email })
      if (!conta?.existe) return { ok: false, motivo: 'Conta não encontrada.' }
      const {data:vinculo,error:erroVinculo}=await banco.from('whatsapp_conversas')
        .update({usuario_id:String(conta.id),codigo_hash:null,codigo_expira_em:null,codigo_tentativas:0})
        .eq('id',c.id).eq('codigo_hash',c.codigo_hash).select('id').maybeSingle()
      if(erroVinculo || !vinculo) return {ok:false,motivo:'Não foi possível confirmar o vínculo, ou o código já foi substituído. Solicite outro código.'}
      c.usuario_id=String(conta.id)
      c.codigo_hash=null
      const { data: resumo } = await banco.rpc('whatsapp_resumo_conta', { p_usuario: c.usuario_id })
      return { ok: true, conta: resumo }
    },
    async gerarPix(plano, ciclo) {
      if (!c.usuario_id) return { erro: 'Conversa ainda não ligada a uma conta. Peça o e-mail e use vincular_conta e depois confirmar_codigo.' }
      const { data: pedido, error } = await banco.rpc('whatsapp_pedir_plano', { p_usuario: c.usuario_id, p_plano: plano, p_ciclo: ciclo })
      if (error) return { erro: error.message }
      if (pedido?.acao !== 'pagar') return pedido
      const { data: perfil } = await banco.from('perfis').select('email').eq('id', c.usuario_id).maybeSingle()
      const pix = await criarPix(String(pedido.pagamento_id), String(perfil?.email ?? c.codigo_email ?? ''))
      if (!pix) return { erro: 'O Mercado Pago não gerou o Pix agora. Sugira tentar de novo em alguns minutos ou pagar pelo app (Conta → Meu plano e pagamentos).' }
      await banco.from('whatsapp_conversas').update({ pix_pagamento_id: pedido.pagamento_id, pix_avisado_em: null }).eq('id', c.id)
      extras.push(pix.codigo)
      if (pix.link) extras.push(`Se preferir, abra o QR Code do Pix aqui: ${pix.link}`)
      return { ...pedido, pix_gerado: true, codigo: 'vai numa mensagem separada, logo depois da sua resposta (não escreva o código)' }
    },
    async pararLembretes() {
      await banco.from('whatsapp_conversas').update({ sem_lembretes: true }).eq('id', c.id)
      return { ok: true }
    },
    async mandarImagem(chave: string) {
      const img = imagens.find((i) => i.chave === chave.toLowerCase())
      if (!img) return { erro: `Não existe imagem "${chave}". Use só as chaves da lista: ${imagens.map((i) => i.chave).join(', ') || 'nenhuma'}.` }
      const fila = extras.filter((e): e is { imagem: string; legenda: string; titulo: string } => typeof e !== 'string' && 'imagem' in e)
      if (fila.some((e) => e.imagem === img.url)) return { ok: true, observacao: 'Essa imagem já vai nesta resposta.' }
      if (fila.length >= MAX_IMAGENS_POR_RESPOSTA) return { erro: `No máximo ${MAX_IMAGENS_POR_RESPOSTA} imagens por resposta.` }
      extras.push({ imagem: img.url, legenda: img.legenda, titulo: img.titulo })
      return { ok: true, vai: 'logo depois da sua resposta, com a legenda', legenda: img.legenda }
    },
    async mandarVideoTutorial() {
      if (extras.some((e) => typeof e !== 'string' && 'video' in e)) return { ok: true, observacao: 'O vídeo já vai nesta resposta.' }
      extras.push({ video: VIDEO_TUTORIAL, legenda: VIDEO_TUTORIAL_LEGENDA, titulo: 'tutorial da avaliação' })
      return { ok: true, vai: 'logo depois da sua resposta, com a legenda', legenda: VIDEO_TUTORIAL_LEGENDA, ja_tinha_enviado_antes: videoTutorialJaEnviado(historico) }
    },
  }
}

/** O Ney respondeu pelo celular (só com parceiro de coexistência): guarda e deixa o robô quieto nessa conversa. */
async function tratarEco(eco: EcoDoCelular) {
  const c = await abrirConversa(eco.para, '')
  const novo = await guardar(c.id, 'humano', eco.texto, eco.id)
  if (novo === null) return
  await banco.from('whatsapp_conversas').update({ atendimento: 'humano', humano_ate: daquiHoras(HORAS_HUMANO), motivo_humano: 'Ney respondeu pelo celular' }).eq('id', c.id)
}

const ROTULO_TIPO = new Map([
  ['audio', 'áudio'], ['image', 'foto'], ['video', 'vídeo'], ['document', 'documento'],
  ['sticker', 'figurinha'], ['location', 'localização'], ['contacts', 'contato'],
  ['interactive', 'interação'], ['reaction', 'reação'],
])
// Reações e figurinhas entram no histórico do CRM, sem atropelar uma pergunta anterior.
const SEM_RESPOSTA = 'midia_tipo.is.null,midia_tipo.not.in.(reaction,sticker)'

async function tratarMensagem(m: MensagemRecebida) {
  const token = Deno.env.get('WHATSAPP_TOKEN')
  if (!token) return console.error('WHATSAPP_TOKEN não configurado')
  const semResposta = m.tipo === 'reaction' || m.tipo === 'sticker'
  const c = await abrirConversa(m.de, m.nome, m.numeroId, !semResposta)
  const rotulo = ROTULO_TIPO.get(m.tipo) ?? 'conteúdo não disponibilizado pelo WhatsApp'
  const anexoOuReacao = semResposta || m.tipo === 'video' || m.tipo === 'document'
  const texto = (m.tipo === 'video' || m.tipo === 'document') && m.texto
    ? `[Recebido: ${rotulo}] Legenda: ${m.texto}`
    : (m.texto || `[Recebido: ${rotulo}]`)
  const minhaId = await guardar(c.id, 'entrada', texto, m.id, anexoOuReacao ? { midia_tipo: m.tipo, midia_id: m.midiaId ?? null } : undefined)
  if (minhaId === null || semResposta) return
  if (m.anuncioId) {
    const { error } = await banco.rpc('whatsapp_registrar_anuncio', { p_conversa: c.id, p_anuncio: m.anuncioId })
    if (error) console.error('Origem do anúncio', error.message)
  }
  // Recebe e guarda o áudio antes de encerrar o fluxo ou transferir o atendimento.
  await salvarAudioDaMensagem(m, minhaId, c.id, token)
  await salvarFotoDaMensagem(m, minhaId, c.id, token)
  // Funil: quem estava em follow-up, aguardando ou perdido e escreveu de novo volta para "Em conversa".
  await banco
    .from('whatsapp_conversas')
    .update({ etapa: 'conversando', etapa_em: new Date().toISOString() })
    .eq('id', c.id)
    .in('etapa', c.atendimento === 'humano' ? ['aguardando', 'perdido'] : ['follow_up', 'aguardando', 'perdido'])
    .then(({ error }) => error && console.error('Etapa', error.message))

  if (c.atendimento === 'humano') {
    if (!c.humano_ate || new Date(c.humano_ate).getTime() > Date.now()) return
    await banco.from('whatsapp_conversas').update({ atendimento: 'robo', humano_ate: null, motivo_humano: '' }).eq('id', c.id)
    c.atendimento = 'robo'
  }

  await marcarLidaDigitando(m.numeroId, token, m.id)

  // Quem manda várias mensagens seguidas recebe uma resposta só, para a última.
  await new Promise((r) => setTimeout(r, ESPERA_MS))
  const { data: ultima } = await banco.from('whatsapp_mensagens').select('id').eq('conversa_id', c.id).eq('autor', 'entrada').or(SEM_RESPOSTA).order('id', { ascending: false }).limit(1).single()
  if (ultima?.id !== minhaId) return
  const { data: agora } = await banco.from('whatsapp_conversas').select('atendimento').eq('id', c.id).single()
  if (agora?.atendimento === 'humano') return

  const { data: linhas } = await banco
    .from('whatsapp_mensagens')
    .select('autor, texto')
    .eq('conversa_id', c.id)
    .gte('criado_em', daquiHoras(-72))
    .or(SEM_RESPOSTA)
    .order('id', { ascending: false })
    .limit(30)
  const historico = ((linhas ?? []) as Turno[]).reverse()

  if (m.tipo === 'location' || m.tipo === 'contacts') {
    const aviso = m.tipo === 'location' ? 'Recebi uma localização. Como posso te ajudar com ela?' : 'Recebi um cartão de contato. Como posso te ajudar com ele?'
    const id = await mandarTexto(m.numeroId, token, m.de, aviso)
    if (id) await guardar(c.id, 'robo', aviso, id)
    return
  }

  // Não inventar leitura de mídia: encaminha quando não pode conferir o conteúdo.
  const semConteudoDaMeta = !m.texto.trim() && !['audio', 'image', 'video', 'document'].includes(m.tipo)
  const fichaGluteos = anexoDeFichaGluteos(m.tipo, historico)
  if (fichaGluteos || deveEncaminharMidia(m.tipo, m.texto) || m.tipo === 'video' || m.tipo === 'document' || semConteudoDaMeta) {
    const audio = m.tipo === 'audio'
    if (!semConteudoDaMeta) await passarParaHumano(c, fichaGluteos ? 'revisão de ficha: glúteos' : audio ? 'áudio sem transcrição' : 'mídia para conferir', `A pessoa enviou ${rotulo}. Conferir o conteúdo original e a etapa do atendimento; não pedir reenvio sem verificar.`)
    const aviso = semConteudoDaMeta ? 'O WhatsApp não disponibilizou o conteúdo dessa mensagem aqui. Você pode me dizer por texto o que precisa?' : fichaGluteos ? RESPOSTA_FICHA_GLUTEOS : audio
      ? 'Recebi seu áudio e encaminhei para a equipe conferir. Você pode aguardar por aqui; não precisa reenviar.'
      : 'Recebi seu arquivo e encaminhei para a equipe conferir e te ajudar no próximo passo. Você pode aguardar por aqui; não precisa reenviar.'
    const enviadoId = await mandarTexto(m.numeroId, token, m.de, aviso)
    if (enviadoId) await guardar(c.id, 'robo', aviso, enviadoId)
    return
  }

  // Trava de segurança contra custo alto: muitas respostas no dia passam para o Ney.
  const { count } = await banco.from('whatsapp_mensagens').select('id', { count: 'exact', head: true }).eq('conversa_id', c.id).eq('autor', 'robo').gte('criado_em', daquiHoras(-24))
  if ((count ?? 0) >= LIMITE_RESPOSTAS_DIA) {
    await passarParaHumano(c, 'conversa muito longa', `O robô já respondeu ${count} vezes nas últimas 24 horas e parou.`)
    return
  }


  if (falhaTecnicaRepetida(historico)) {
    await passarParaHumano(c, 'dificuldade técnica persistente', historico.slice(-6).map((t) => `${t.autor}: ${t.texto}`).join('\n').slice(0, 2000))
    const aviso = 'Como as tentativas não resolveram, encaminhei a dificuldade para a equipe continuar daqui. Não precisa repetir as informações que já enviou.'
    const id = await mandarTexto(m.numeroId, token, m.de, aviso)
    if (id) await guardar(c.id, 'robo', aviso, id)
    return
  }

  // Resposta de cadastro profissional não reabre a triagem, nem cria conta.
  const cadastroProf = orientarCadastroProfissional(historico)
  if (cadastroProf) {
    if (cadastroProf.video) {
      const { count, error } = await banco.from('whatsapp_mensagens')
        .select('id', { count: 'exact', head: true }).eq('conversa_id', c.id).eq('autor', 'robo')
        .not('wa_id', 'is', null).like('texto', `${MARCA_VIDEO_CADASTRO_PROFISSIONAL}%`)
      if (!error && count === 0) {
        const id = await mandarVideo(m.numeroId, token, m.de, URL_VIDEO_CADASTRO_PROFISSIONAL, LEGENDA_VIDEO_CADASTRO_PROFISSIONAL).catch(() => null)
        if (id) {
          await guardar(c.id, 'robo', `${MARCA_VIDEO_CADASTRO_PROFISSIONAL} ${LEGENDA_VIDEO_CADASTRO_PROFISSIONAL}`, id)
          return
        }
      }
    }
    const id = await mandarTexto(m.numeroId, token, m.de, cadastroProf.texto)
    if (id) await guardar(c.id, 'robo', cadastroProf.texto, id)
    return
  }

  const perguntaDeTriagem = esclarecerPedido(historico)
  if (perguntaDeTriagem) {
    const id = await mandarTexto(m.numeroId, token, m.de, perguntaDeTriagem)
    if (id) await guardar(c.id, 'robo', perguntaDeTriagem, id)
    return
  }

  // Análise da execução e demonstração nunca iniciam o convite de postura.
  const movimento = respostaSobreMovimento(historico)
  if (movimento) {
    const id = await mandarTexto(m.numeroId, token, m.de, movimento)
    if (id) await guardar(c.id, 'robo', movimento, id)
    return
  }

  const etapaAvaliacao = triagemEtapaAvaliacao(historico)
  if (etapaAvaliacao) {
    let resposta: string
    if (etapaAvaliacao.tipo === 'verificar_envio') {
      const { data, error } = await banco.from('avaliacoes_whatsapp').select('enviado_em')
        .eq('conversa_id', c.id).maybeSingle()
      resposta = mensagemStatusAvaliacao(error ? 'indisponivel' : data?.enviado_em ? 'recebida' : 'pendente')
    } else {
      resposta = etapaAvaliacao.texto
    }
    const id = await mandarTexto(m.numeroId, token, m.de, resposta)
    if (id) await guardar(c.id, 'robo', resposta, id)
    return
  }

  const treinoPorObjetivo = respostaTreinoPorObjetivo(historico)
  if (treinoPorObjetivo) {
    const id = await mandarTexto(m.numeroId, token, m.de, treinoPorObjetivo)
    if (id) await guardar(c.id, 'robo', treinoPorObjetivo, id)
    return
  }

  // Pedido de treino não é convite de avaliação. O PDF do exemplo é fixo, sem dados de alunos.
  const respostaOfertaTreino = respostaAOfertaTreinoPro(historico)
  if (respostaOfertaTreino) {
    const id = await mandarTexto(m.numeroId, token, m.de, respostaOfertaTreino)
    if (id) await guardar(c.id, 'robo', respostaOfertaTreino, id)
    return
  }
  const ofertaQualificada = ofertaAposQualificacaoTreino(historico)
  const fluxoTreino = ofertaQualificada ? { intencao: 'montar' as const, pergunta: ofertaQualificada } : primeiroPassoDeTreino(historico, m.texto)
  if (fluxoTreino) {
    const pergunta = fluxoTreino.pergunta ?? ''
    if (fluxoTreino.intencao !== 'ajustar') {
      const { count: exemplos, error: erroExemplos } = await banco.from('whatsapp_mensagens')
        .select('id', { count: 'exact', head: true }).eq('conversa_id', c.id).eq('autor', 'robo')
        .not('wa_id', 'is', null).like('texto', `${MARCA_EXEMPLO_TREINO}%`)
      if (podeAnexarExemploTreino(fluxoTreino.intencao, (exemplos ?? 0) > 0, !erroExemplos)) {
        const legenda = [LEGENDA_EXEMPLO_TREINO, ofertaQualificada ? '' : 'O Aluno Pro ajuda a conferir a execução nos exercícios compatíveis. Personalização por personal é opcional e contratada à parte.', pergunta].filter(Boolean).join('\n\n')
        const id = await mandarDocumento(m.numeroId, token, m.de, URL_EXEMPLO_TREINO, ARQUIVO_EXEMPLO_TREINO, legenda).catch(() => null)
        if (id) {
          await guardar(c.id, 'robo', `${MARCA_EXEMPLO_TREINO}\n${legenda}`, id)
          return
        }
      }
    }
    // Se o anexo não estiver disponível, ainda respondemos ao pedido, sem fingir envio.
    const introducao = ofertaQualificada ? '' : fluxoTreino.intencao === 'ajustar'
      ? 'Posso te ajudar a encaminhar a revisão do treino.'
      : APRESENTACAO_TREINO
    const resposta = [introducao, pergunta].filter(Boolean).join('\n\n')
    const id = await mandarTexto(m.numeroId, token, m.de, resposta)
    if (id) await guardar(c.id, 'robo', resposta, id)
    return
  }

  // Primeiro contato: as boas-vindas aprovadas já levam o botão da avaliação grátis.
  if (!intencaoDeTreino(m.texto) && deveMandarBoasVindas(m.texto)) {
    const { count: respostas } = await banco.from('whatsapp_mensagens').select('id', { count: 'exact', head: true }).eq('conversa_id', c.id).in('autor', ['robo', 'humano'])
    if (respostas === 0) {
      const r = await enviarConviteAvaliacao(c, token, BOAS_VINDAS)
      if (r.enviado) { await enviarVideoTutorial(c, token); return }
      // Se o botão falhar, segue o atendimento normal.
    }
  }

  if (pediuAvaliacaoGratis(m.texto) || escolheuAvaliacaoDepoisDeEsclarecer(historico)) {
    const r=await enviarConviteAvaliacao(c,token)
    if(r.enviado) await enviarVideoTutorial(c,token)
    if(!r.enviado) {
      const aviso=r.avaliacao_recebida ? 'Já recebemos sua avaliação. Nossa equipe vai continuar o atendimento nesta conversa.' : 'Não consegui abrir o convite agora. Encaminhei para a equipe te ajudar por aqui.'
      if(!r.avaliacao_recebida) await passarParaHumano(c,'convite indisponível','Não foi possível emitir ou entregar o convite de avaliação.')
      const id=await mandarTexto(m.numeroId,token,m.de,aviso)
      if(id) await guardar(c.id,'robo',aviso,id)
    }
    return
  }

  const textoTriagem = respostaDireta(historico) ?? respostaInicialLead(historico, c.nome)
  if (textoTriagem) {
    const enviadoId = await mandarTexto(m.numeroId, token, m.de, textoTriagem)
    if (enviadoId) await guardar(c.id, 'robo', textoTriagem, enviadoId)
    return
  }

  let resposta: string
  const extras: Extra[] = []
  try {
    const cliente = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
    const [imagens, conta] = await Promise.all([carregarImagens(), contextoDaConta(c)])
    const contexto = [conta, listaDeImagens(imagens), orientacaoContraRepeticao(historico)].filter(Boolean).join('\n')
    const r = await responder(cliente, Deno.env.get('AGENTE_MODELO') || MODELO_PADRAO, historico, c.nome, ferramentas(c, extras, imagens, historico), contexto)
    resposta = r.texto
    if (!resposta && !r.passouParaHumano) {
      await passarParaHumano(c, 'robô sem resposta', `Última mensagem: ${texto.slice(0, 300)}`)
      resposta = 'Vou chamar uma pessoa da equipe para te ajudar com isso. O Ney responde por aqui assim que puder. 😉'
    }
  } catch (e) {
    console.error('Agente falhou', e)
    await passarParaHumano(c, 'erro no robô', `O robô deu erro ao responder. Última mensagem: ${texto.slice(0, 300)}`)
    resposta = 'Tive um probleminha aqui agora. Já avisei a equipe e o Ney te responde por aqui assim que puder.'
  }
  for (const item of resposta ? [resposta, ...extras] : extras) {
    if (typeof item === 'string') {
      const enviadoId = await mandarTexto(m.numeroId, token, m.de, item)
      if (enviadoId) await guardar(c.id, 'robo', item, enviadoId)
    } else if ('video' in item) {
      const enviadoId = await mandarVideo(m.numeroId, token, m.de, item.video, item.legenda)
      if (enviadoId) await guardar(c.id, 'robo', `${VIDEO_TUTORIAL_MARCA} ${item.legenda}`, enviadoId)
    } else {
      const enviadoId = await mandarImagem(m.numeroId, token, m.de, item.imagem, item.legenda)
      if (enviadoId) await guardar(c.id, 'robo', `[Imagem: ${item.titulo}]${item.legenda ? ` ${item.legenda}` : ''}`, enviadoId)
    }
  }
}

// ---- Tarefas do pg_cron (a cada 5 minutos) ----

type ConversaLembrete = Conversa & { ultima_entrada_em: string; lembrete_24h_em: string | null; lembrete_3d_em: string | null; etapa?: string }
const horas = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 3600_000 : Infinity)
const comNey = (c: Conversa) => c.atendimento === 'humano' && (!c.humano_ate || new Date(c.humano_ate).getTime() > Date.now())

/** Avisa na conversa quando o Pix gerado ali foi pago (o plano já ativou pelo mercado-pago-aviso). */
async function avisarPixPagos(token: string) {
  const { data } = await banco
    .from('whatsapp_conversas')
    .select('id, telefone, numero_id, ultima_entrada_em, pix_pagamento_id, pagamento:pagamentos(situacao, descricao, criado_em)')
    .not('pix_pagamento_id', 'is', null)
    .is('pix_avisado_em', null)
    .limit(20)
  for (const c of (data ?? []) as unknown as { id: string; telefone: string; numero_id: string; ultima_entrada_em: string | null; pagamento: { situacao: string; descricao: string; criado_em: string } | null }[]) {
    const pg = c.pagamento
    const parar = !pg || pg.situacao === 'cancelado' || (pg.situacao === 'pendente' && horas(pg.criado_em) > 48)
    if (!parar && pg?.situacao !== 'pago') continue
    // Marca antes de mandar: duas chamadas ao mesmo tempo não mandam duas vezes.
    const { data: marcou } = await banco.from('whatsapp_conversas').update({ pix_avisado_em: new Date().toISOString() }).eq('id', c.id).is('pix_avisado_em', null).select('id')
    if (!marcou?.length || parar) continue
    await banco.from('whatsapp_conversas').update({ etapa: 'fechado', etapa_em: new Date().toISOString() }).eq('id', c.id)
    const numeroId = c.numero_id || Deno.env.get('WHATSAPP_NUMERO_ID') || ''
    if (!numeroId || horas(c.ultima_entrada_em) > 23.9) continue
    const texto = `✅ Pagamento confirmado! ${pg!.descricao} já está ativo na sua conta. É só entrar em https://formacerta.app.br e aproveitar. Qualquer dúvida, é só chamar aqui. 💚`
    const id = await mandarTexto(numeroId, token, c.telefone, texto)
    if (id) await guardar(c.id, 'robo', texto, id)
  }
}

/** Lembrete do convite: só para quem pediu avaliação e ainda não enviou as fotos. */
async function lembrarConvites(token: string) {
  const { data } = await banco
    .from('whatsapp_conversas')
    .select(`${CAMPOS_CONVERSA}, ultima_entrada_em, etapa`)
    .eq('sem_lembretes', false)
    .gte('ultima_entrada_em', daquiHoras(-LEMBRETE_CONVITE_ATE_HORAS))
    .lte('ultima_entrada_em', daquiHoras(-LEMBRETE_CONVITE_DE_HORAS))
    .order('ultima_entrada_em')
    .limit(20)
  for (const c of (data ?? []) as unknown as (Conversa & { ultima_entrada_em: string; etapa?: string })[]) {
    try {
      if (comNey(c)) continue
      const { data: convite } = await banco.from('avaliacoes_whatsapp')
        .select('enviado_em, expira_em, lembrete_convite_em').eq('conversa_id', c.id).maybeSingle()
      const { data: mensagens, error: erroHistorico } = await banco.from('whatsapp_mensagens')
        .select('autor, texto').eq('conversa_id', c.id).order('id', { ascending: false }).limit(12)
      if (erroHistorico || !mensagens?.length) continue
      const ultima = mensagens[0]
      const historico = [...mensagens].reverse() as Turno[]
      if (cicloDeSaudacao(historico) || cicloDeMovimento(historico) || cicloTreinoGluteos(historico) || !confirmouInteresseNaAvaliacao(historico)) continue
      if (!deveLembrarConvite({ agora: Date.now(), ultimaEntradaEm: c.ultima_entrada_em, ultimoAutor: ultima?.autor, etapa: c.etapa, convite })) continue
      const { count: agendadas } = await banco.from('whatsapp_agendadas').select('id', { count: 'exact', head: true }).eq('conversa_id', c.id).eq('situacao', 'agendada')
      if ((agendadas ?? 0) > 0) continue
      // Marca antes de mandar: se dois ciclos rodarem juntos, só um manda.
      const { data: marcou } = await banco.from('avaliacoes_whatsapp')
        .update({ lembrete_convite_em: new Date().toISOString() })
        .eq('conversa_id', c.id).is('lembrete_convite_em', null).is('enviado_em', null)
        .select('conversa_id')
      if (!marcou?.length) continue
      const r = await enviarConviteAvaliacao(c, token, LEMBRETE_CONVITE)
      if (!r.enviado) console.error('Lembrete do convite não enviado', c.id, r.motivo)
    } catch (e) {
      console.error('Lembrete do convite', c.id, e)
    }
  }
}

/** Lembrete para quem parou de responder: perto de 24 horas (texto livre) e perto de 3 dias (modelo da Meta). */
async function mandarLembretes(token: string) {
  // Só em horário comercial de Brasília (8h às 21h).
  const hora = (new Date().getUTCHours() + 21) % 24
  if (hora < 8 || hora >= 21) return
  const cliente = new Anthropic({ apiKey: Deno.env.get('ANTHROPIC_API_KEY') })
  const modelo = Deno.env.get('AGENTE_MODELO') || MODELO_PADRAO
  const modeloMeta = Deno.env.get('WHATSAPP_MODELO_LEMBRETE') ?? ''
  const idioma = Deno.env.get('WHATSAPP_MODELO_IDIOMA') || 'pt_BR'

  await lembrarConvites(token).catch((e) => console.error('Lembrete do convite', e))

  const tipos: { coluna: 'lembrete_24h_em' | 'lembrete_3d_em'; de: number; ate: number }[] = [{ coluna: 'lembrete_24h_em', de: 20, ate: 23.5 }]
  if (modeloMeta) tipos.push({ coluna: 'lembrete_3d_em', de: 68, ate: 96 })

  for (const tipo of tipos) {
    const { data } = await banco
      .from('whatsapp_conversas')
      .select(`${CAMPOS_CONVERSA}, ultima_entrada_em, lembrete_24h_em, lembrete_3d_em, etapa`)
      .eq('sem_lembretes', false)
      .gte('ultima_entrada_em', daquiHoras(-tipo.ate))
      .lte('ultima_entrada_em', daquiHoras(-tipo.de))
      .order('ultima_entrada_em')
      .limit(10)
    for (const c of (data ?? []) as unknown as ConversaLembrete[]) {
      try {
        if (comNey(c)) continue
        // Fechou, perdeu ou já tem mensagem agendada pelo administrador: o robô não manda lembrete.
        if (c.etapa === 'fechado' || c.etapa === 'perdido') continue
        const { count: agendadas } = await banco.from('whatsapp_agendadas').select('id', { count: 'exact', head: true }).eq('conversa_id', c.id).eq('situacao', 'agendada')
        if ((agendadas ?? 0) > 0) continue
        // Recebeu mensagem do teste do Aluno Pro há pouco: não manda lembrete por cima.
        const { count: doTeste } = await banco.from('whatsapp_teste_mensagens').select('assinatura_id', { count: 'exact', head: true }).eq('conversa_id', c.id).gte('criado_em', daquiHoras(-24))
        if ((doTeste ?? 0) > 0) continue
        const ja = c[tipo.coluna]
        if (ja && ja >= c.ultima_entrada_em) continue
        // Só se a última mensagem foi do robô (a pessoa não respondeu depois).
        const { data: linhas, error: erroHistorico } = await banco.from('whatsapp_mensagens').select('autor, texto').eq('conversa_id', c.id).order('id', { ascending: false }).limit(30)
        if (erroHistorico || !linhas?.length || linhas[0].autor !== 'robo') continue
        const historico = (linhas as Turno[]).reverse()
        if (cicloDeSaudacao(historico) || cicloDeMovimento(historico) || cicloTreinoGluteos(historico)) continue
        const { data: marcou } = await banco
          .from('whatsapp_conversas')
          .update({ [tipo.coluna]: new Date().toISOString() })
          .eq('id', c.id)
          .or(`${tipo.coluna}.is.null,${tipo.coluna}.lt.${c.ultima_entrada_em}`)
          .select('id')
        if (!marcou?.length) continue

        const texto = await escreverLembrete(cliente, modelo, historico, c.nome, await contextoDaConta(c))
        if (!texto) continue
        const numeroId = c.numero_id || Deno.env.get('WHATSAPP_NUMERO_ID') || ''
        if (!numeroId) continue
        if (tipo.coluna === 'lembrete_24h_em') {
          const id = await mandarTexto(numeroId, token, c.telefone, texto)
          if (id) await guardar(c.id, 'robo', texto, id)
        } else {
          const primeiro = c.nome.trim().split(/\s+/)[0] || 'tudo bem'
          const id = await mandarModelo(numeroId, token, c.telefone, modeloMeta, idioma, [primeiro])
          if (id) await guardar(c.id, 'robo', `[Lembrete de 3 dias: modelo "${modeloMeta}" enviado]`, id)
        }
      } catch (e) {
        console.error('Lembrete', c.id, e)
      }
    }
  }
}

type TesteParaMensagem = {
  assinatura_id: string
  inicio: string
  fim: string
  preco_mensal: number
  preco_anual: number
  conversa_id: string
  telefone: string
  nome: string
  numero_id: string
  atendimento: string
  humano_ate: string | null
  ultima_entrada_em: string | null
}

const MODELO_TESTE: Record<EtapaTeste, string> = { dia1: 'DIA1', dia3: 'DIA3', dia5: 'DIA5', ultimo: 'ULTIMO' }

/** Mensagens do teste grátis do Aluno Pro (dias 1, 3, 5 e último dia), uma vez cada. */
async function mandarMensagensDoTeste(token: string) {
  // Só em horário comercial de Brasília (8h às 21h).
  const hora = (new Date().getUTCHours() + 21) % 24
  if (hora < 8 || hora >= 21) return
  const { data, error } = await banco.rpc('whatsapp_testes_para_mensagem')
  if (error) return console.error('Testes do Aluno Pro', error.message)
  const idioma = Deno.env.get('WHATSAPP_MODELO_IDIOMA') || 'pt_BR'
  const agora = new Date()

  for (const t of (data ?? []) as TesteParaMensagem[]) {
    try {
      const inicio = new Date(t.inicio)
      const fim = new Date(t.fim)
      const etapa = etapaDoTeste(inicio, fim, agora)
      if (!etapa) continue
      // Ney atendendo agora: tenta de novo no próximo ciclo (dentro da janela da etapa).
      if (t.atendimento === 'humano' && (!t.humano_ate || new Date(t.humano_ate).getTime() > Date.now())) continue
      const numeroId = t.numero_id || Deno.env.get('WHATSAPP_NUMERO_ID') || ''
      if (!numeroId) continue

      // Marca antes de mandar: duas chamadas ao mesmo tempo não mandam duas vezes.
      const { error: marcou } = await banco.from('whatsapp_teste_mensagens').insert({ assinatura_id: t.assinatura_id, etapa, conversa_id: t.conversa_id, situacao: 'enviando' })
      if (marcou) continue
      const fimEnvio = (situacao: string) => banco.from('whatsapp_teste_mensagens').update({ situacao }).eq('assinatura_id', t.assinatura_id).eq('etapa', etapa)

      const texto = textoDoTeste(etapa, diasDoTeste(inicio, fim), { mensal: Number(t.preco_mensal), anual: Number(t.preco_anual) })
      if (horas(t.ultima_entrada_em) <= 23.9) {
        // Janela de 24 horas aberta: texto livre, sem custo de modelo.
        const id = await mandarTexto(numeroId, token, t.telefone, texto)
        if (!id) { await fimEnvio('falhou'); continue }
        await guardar(t.conversa_id, 'robo', `${MARCA_TESTE[etapa]} ${texto}`, id)
        await fimEnvio('enviada')
        continue
      }
      const modelo = Deno.env.get(`WHATSAPP_MODELO_TESTE_${MODELO_TESTE[etapa]}`) ?? ''
      if (!modelo) { await fimEnvio('janela_fechada'); continue }
      const primeiro = t.nome.trim().split(/\s+/)[0] || 'tudo bem'
      const id = await mandarModelo(numeroId, token, t.telefone, modelo, idioma, [primeiro])
      if (!id) { await fimEnvio('falhou'); continue }
      await guardar(t.conversa_id, 'robo', `${MARCA_TESTE[etapa]} [modelo "${modelo}" enviado] ${texto}`, id)
      await fimEnvio('modelo')
    } catch (e) {
      console.error('Teste do Aluno Pro', t.assinatura_id, e)
    }
  }
}

const nomeAtendimento = () => (Deno.env.get('NOME_ATENDIMENTO') || 'Atendimento FormaCerta').trim()

type Agendada = {
  id: string
  texto: string
  anexo_url: string | null
  anexo_tipo: 'imagem' | 'documento' | null
  anexo_nome: string
  conversa: { id: string; telefone: string; nome: string; numero_id: string; ultima_entrada_em: string | null } | null
}

/**
 * Mensagens agendadas pelo administrador que chegaram na hora (a qualquer hora do dia).
 * Dentro da janela de 24 horas vai o texto (e o anexo). Fora dela o WhatsApp não deixa:
 * vai o modelo aprovado de lembrete (se existir) ou fica marcada como "não enviada".
 */
async function enviarAgendadas(token: string) {
  const { data, error } = await banco
    .from('whatsapp_agendadas')
    .select('id, texto, anexo_url, anexo_tipo, anexo_nome, conversa:whatsapp_conversas(id, telefone, nome, numero_id, ultima_entrada_em)')
    .eq('situacao', 'agendada')
    .lte('enviar_em', new Date().toISOString())
    .order('enviar_em')
    .limit(20)
  if (error) return console.error('Agendadas', error.message)
  const modeloMeta = Deno.env.get('WHATSAPP_MODELO_LEMBRETE') ?? ''
  const idioma = Deno.env.get('WHATSAPP_MODELO_IDIOMA') || 'pt_BR'

  for (const a of (data ?? []) as unknown as Agendada[]) {
    // Marca antes de mandar: duas chamadas ao mesmo tempo não mandam duas vezes.
    const { data: marcou } = await banco.from('whatsapp_agendadas').update({ situacao: 'enviando' }).eq('id', a.id).eq('situacao', 'agendada').select('id')
    if (!marcou?.length) continue
    const fim = (situacao: string, observacao = '') =>
      banco.from('whatsapp_agendadas').update({ situacao, observacao: observacao.slice(0, 500), enviada_em: situacao === 'falhou' ? null : new Date().toISOString() }).eq('id', a.id)
    try {
      const c = a.conversa
      const numeroId = c?.numero_id || Deno.env.get('WHATSAPP_NUMERO_ID') || ''
      if (!c || !numeroId) {
        await fim('falhou', 'Conversa não encontrada.')
        continue
      }
      if (horas(c.ultima_entrada_em) > 23.9) {
        if (!modeloMeta) {
          await fim('falhou', 'Não enviada: a pessoa não escreve há mais de 24 horas e o WhatsApp só deixa mandar modelo aprovado pela Meta.')
          continue
        }
        const primeiro = c.nome.trim().split(/\s+/)[0] || 'tudo bem'
        const id = await mandarModelo(numeroId, token, c.telefone, modeloMeta, idioma, [primeiro])
        if (!id) {
          await fim('falhou', 'O WhatsApp não aceitou o modelo de lembrete.')
          continue
        }
        await guardar(c.id, 'humano', `[Agendada: janela fechada, foi o modelo "${modeloMeta}" no lugar do texto]`, id)
        await fim('modelo', 'A janela de 24 horas estava fechada: foi o modelo de lembrete. Quando a pessoa responder, mande o seu texto.')
        continue
      }
      let algum = false
      if (a.texto.trim()) {
        const texto = `*${nomeAtendimento()}:*\n${a.texto.trim()}`
        const id = await mandarTexto(numeroId, token, c.telefone, texto)
        if (id) {
          algum = true
          await guardar(c.id, 'humano', a.texto.trim(), id)
        }
      }
      if (a.anexo_url) {
        const id =
          a.anexo_tipo === 'documento'
            ? await mandarDocumento(numeroId, token, c.telefone, a.anexo_url, a.anexo_nome || 'arquivo.pdf')
            : await mandarImagem(numeroId, token, c.telefone, a.anexo_url, '')
        if (id) {
          algum = true
          await guardar(c.id, 'humano', `[${a.anexo_tipo === 'documento' ? 'Arquivo' : 'Imagem'}: ${a.anexo_nome || 'anexo'}]`, id)
        }
      }
      if (algum) {
        await fim('enviada')
        await banco.from('whatsapp_conversas').update({ ultima_mensagem_em: new Date().toISOString() }).eq('id', c.id)
      } else await fim('falhou', 'O WhatsApp não aceitou a mensagem.')
    } catch (e) {
      console.error('Agendada', a.id, e)
      await fim('falhou', 'Erro ao enviar. Tente agendar de novo.')
    }
  }
}

/**
 * Resultado da avaliação na hora: quando a página do convite guardou a leitura completa das 4 fotos,
 * o robô manda a nota e os pontos principais e convida para o teste do Aluno Pro.
 * Leitura incompleta continua com a equipe (revisão no painel). Uma vez por avaliação.
 */
async function mandarResultadosAvaliacao(token: string) {
  const { data } = await banco
    .from('avaliacoes_whatsapp')
    .select('conversa_id, nome, analise, enviado_em')
    .is('resultado_enviado_em', null)
    .not('analise', 'is', null)
    .gte('enviado_em', daquiHoras(-20))
    .order('enviado_em')
    .limit(20)
  for (const a of (data ?? []) as { conversa_id: string; nome: string | null; analise: { completa?: unknown; score?: unknown; pontos?: unknown } | null; enviado_em: string }[]) {
    try {
      if (!resultadoPronto(a.analise)) continue
      const { data: c } = await banco.from('whatsapp_conversas').select('id, telefone, numero_id, ultima_entrada_em, motivo_humano').eq('id', a.conversa_id).maybeSingle()
      if (!c) continue
      // Fora da janela de 24 horas do WhatsApp a mensagem livre não chega: fica com a equipe.
      if (!c.ultima_entrada_em || new Date(c.ultima_entrada_em).getTime() < Date.now() - 23.5 * 3600_000) continue
      // Se alguém da equipe já respondeu depois do envio, o robô não se mete.
      const { count: daEquipe } = await banco.from('whatsapp_mensagens').select('id', { count: 'exact', head: true }).eq('conversa_id', c.id).eq('autor', 'humano').gt('criado_em', a.enviado_em)
      if ((daEquipe ?? 0) > 0) continue
      const numeroId = c.numero_id || Deno.env.get('WHATSAPP_NUMERO_ID') || ''
      if (!numeroId) continue
      const { data: marcou } = await banco.from('avaliacoes_whatsapp').update({ resultado_enviado_em: new Date().toISOString() }).eq('conversa_id', a.conversa_id).is('resultado_enviado_em', null).select('conversa_id')
      if (!marcou?.length) continue
      const { data: config } = await banco.from('config_cobranca').select('dias_gratis').maybeSingle()
      const pontos = Array.isArray(a.analise.pontos) ? a.analise.pontos.filter((p): p is string => typeof p === 'string') : []
      const texto = textoResultado(a.nome ?? '', a.analise.score, pontos, Number(config?.dias_gratis ?? 0))
      const id = await mandarTexto(numeroId, token, c.telefone, texto)
      if (!id) {
        await banco.from('avaliacoes_whatsapp').update({ resultado_enviado_em: null }).eq('conversa_id', a.conversa_id)
        continue
      }
      await guardar(c.id, 'robo', `${MARCA_RESULTADO} ${texto}`, id)
      // O robô volta a atender para levar ao teste do Aluno Pro, a não ser que a equipe tenha assumido por outro motivo.
      if (c.motivo_humano === 'Avaliação de postura recebida') {
        await banco.from('whatsapp_conversas').update({ atendimento: 'robo', humano_ate: null, motivo_humano: '' }).eq('id', c.id).eq('motivo_humano', 'Avaliação de postura recebida')
      }
    } catch (e) {
      console.error('Resultado da avaliação', a.conversa_id, e)
    }
  }
}

async function tarefas() {
  const token = Deno.env.get('WHATSAPP_TOKEN')
  if (!token) return
  await mandarResultadosAvaliacao(token).catch((e) => console.error('Resultados da avaliação', e))
  await enviarAgendadas(token).catch((e) => console.error('Agendadas', e))
  await avisarPixPagos(token).catch((e) => console.error('Pix pagos', e))
  await mandarMensagensDoTeste(token).catch((e) => console.error('Testes do Aluno Pro', e))
  await mandarLembretes(token).catch((e) => console.error('Lembretes', e))
}

/** O administrador responde uma conversa pela tela Administração → WhatsApp. */
async function responderPeloApp(req: Request): Promise<Response> {
  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: quem } = await banco.auth.getUser(jwt)
  if (!quem?.user) return json({ erro: 'Entre com a sua conta.' }, 401)
  const { data: perfil } = await banco.from('perfis').select('papel').eq('id', quem.user.id).maybeSingle()
  if (perfil?.papel !== 'admin') return json({ erro: 'Só o administrador pode responder.' }, 403)

  let pedido: { conversa_id?: string; texto?: string; anexo_url?: string; anexo_tipo?: string; anexo_nome?: string }
  try {
    pedido = await req.json()
  } catch {
    return json({ erro: 'Dados inválidos' }, 400)
  }
  const texto = String(pedido.texto ?? '').trim().slice(0, 4000)
  // Anexo: só arquivos que o administrador subiu na pasta whatsapp-anexos.
  const pastaAnexos = `${Deno.env.get('SUPABASE_URL')}/storage/v1/object/public/whatsapp-anexos/`
  const anexoUrl = String(pedido.anexo_url ?? '')
  const anexo = anexoUrl.startsWith(pastaAnexos) && anexoUrl.length <= 500 ? { url: anexoUrl, tipo: pedido.anexo_tipo === 'documento' ? 'documento' : 'imagem', nome: String(pedido.anexo_nome ?? '').slice(0, 120) } : null
  if (anexoUrl && !anexo) return json({ erro: 'Anexo inválido. Envie o arquivo de novo.' }, 400)
  if ((!texto && !anexo) || !/^[0-9a-f-]{36}$/i.test(String(pedido.conversa_id ?? ''))) return json({ erro: 'Escreva a mensagem ou anexe um arquivo.' }, 400)

  const token = Deno.env.get('WHATSAPP_TOKEN')
  if (!token) return json({ erro: 'O WhatsApp ainda não foi ligado (falta o WHATSAPP_TOKEN).' }, 400)
  const { data: c } = await banco.from('whatsapp_conversas').select('id, telefone, numero_id').eq('id', pedido.conversa_id).maybeSingle()
  const numeroId = c?.numero_id || Deno.env.get('WHATSAPP_NUMERO_ID') || ''
  if (!c || !numeroId) return json({ erro: 'Conversa não encontrada.' }, 404)

  // A pessoa vê que agora é alguém da equipe, e não o robô.
  const naoAceitou = 'O WhatsApp não aceitou. Se a pessoa escreveu há mais de 24 horas, só dá para responder quando ela escrever de novo.'
  if (texto) {
    const enviadoId = await mandarTexto(numeroId, token, c.telefone, `*${nomeAtendimento()}:*\n${texto}`)
    if (!enviadoId) return json({ erro: naoAceitou }, 502)
    await guardar(c.id, 'humano', texto, enviadoId)
  }
  if (anexo) {
    // Sem texto, a foto vai com a legenda "Atendimento FormaCerta" (a pessoa vê que é da equipe).
    const legenda = texto ? '' : `*${nomeAtendimento()}*`
    const id =
      anexo.tipo === 'documento'
        ? await mandarDocumento(numeroId, token, c.telefone, anexo.url, anexo.nome || 'arquivo.pdf', legenda)
        : await mandarImagem(numeroId, token, c.telefone, anexo.url, legenda)
    if (!id) return json({ erro: texto ? 'A mensagem foi, mas o WhatsApp não aceitou o anexo. Tente de novo.' : naoAceitou }, 502)
    await guardar(c.id, 'humano', `[${anexo.tipo === 'documento' ? 'Arquivo' : 'Imagem'}: ${anexo.nome || 'anexo'}]`, id)
  }
  await banco.from('whatsapp_conversas').update({ atendimento: 'humano', humano_ate: daquiHoras(HORAS_HUMANO), motivo_humano: 'Você respondeu pelo app' }).eq('id', c.id)
  return json({ enviado: true })
}

async function processar(corpo: unknown) {
  const { recebidas, ecos } = lerAviso(corpo)
  for (const eco of ecos) await tratarEco(eco).catch((e) => console.error('Eco', e))
  await Promise.all(recebidas.map((m) => tratarMensagem(m).catch((e) => console.error('Mensagem', e))))
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })

  // A Meta confere o endereço uma vez, quando o Ney cadastra o Webhook.
  if (req.method === 'GET') {
    const senha = Deno.env.get('WHATSAPP_VERIFY_TOKEN')
    if (senha && url.searchParams.get('hub.mode') === 'subscribe' && url.searchParams.get('hub.verify_token') === senha) {
      return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 })
    }
    return new Response('Proibido', { status: 403 })
  }
  if (req.method !== 'POST') return new Response('Método não permitido', { status: 405 })

  // Sem assinatura da Meta e com login: é o administrador respondendo pelo app.
  if (!req.headers.get('x-hub-signature-256') && req.headers.get('authorization')) return await responderPeloApp(req)

  // Sem assinatura e sem login: o pg_cron pedindo as tarefas (só manda o que já está na hora, uma vez).
  if (!req.headers.get('x-hub-signature-256')) {
    const pedido = await req.json().catch(() => null)
    if (pedido?.tarefa !== 'lembretes') return new Response('Assinatura inválida', { status: 401 })
    EdgeRuntime.waitUntil(tarefas())
    return new Response('ok', { status: 202 })
  }

  const bruto = await req.text()
  if (!(await assinaturaValida(bruto, req.headers.get('x-hub-signature-256'), Deno.env.get('WHATSAPP_APP_SECRET') ?? ''))) {
    return new Response('Assinatura inválida', { status: 401 })
  }
  let corpo: unknown
  try {
    corpo = JSON.parse(bruto)
  } catch {
    return new Response('ok', { status: 200 })
  }
  // Responde já para a Meta (ela repete o aviso se demorar) e trabalha em segundo plano.
  EdgeRuntime.waitUntil(processar(corpo))
  return new Response('ok', { status: 200 })
})
