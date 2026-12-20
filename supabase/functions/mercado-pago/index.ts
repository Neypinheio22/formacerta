// Cria a cobrança no Mercado Pago para um pagamento pendente de quem está usando
// o app: Pix (QR Code e copia e cola) ou a página do Mercado Pago para cartão e
// boleto. O token do Mercado Pago fica só aqui, no segredo MP_ACCESS_TOKEN.
import { createClient } from 'npm:@supabase/supabase-js@2'

const APP = Deno.env.get('APP_URL') ?? 'https://formacerta.app.br/'
const MP = 'https://api.mercadopago.com'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return resposta({ erro: 'Método não permitido' }, 405)

  let tokenMp = Deno.env.get('MP_ACCESS_TOKEN')

  const url = Deno.env.get('SUPABASE_URL')!
  const banco = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: quem, error: erroQuem } = await banco.auth.getUser(token)
  if (erroQuem || !quem.user) return resposta({ erro: 'Entre na sua conta de novo.' }, 401)

  let dados: { pagamento?: string; forma?: string; acao?: string; oferta?: string; termos?: string; valor?: number; ciclo?: string; consentiu?: boolean }
  try {
    dados = await req.json()
  } catch {
    return resposta({ erro: 'Dados inválidos' }, 400)
  }
  const schemaPronto = Deno.env.get('GARANTIA_SCHEMA_READY') === 'true'
  const uuid = (valor: unknown) => typeof valor === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor)
  // Explicit actions only. Actor is always derived from the verified bearer token.
  if (dados.acao) {
    if (!schemaPronto) return resposta({ erro: 'Oferta ainda indisponível.' }, 503)
    if (dados.acao === 'status_garantia') {
      const { data: o, error: eo } = await banco.from('aluno_pro_garantia_ofertas')
        .select('pagamento_id,aceito_em,forma').eq('usuario_id',quem.user.id).not('aceito_em','is',null).maybeSingle()
      if (eo) return resposta({ erro: 'Não foi possível consultar a garantia.' }, 503)
      if (!o) return resposta({ resultado: null })
      const [c,e,f] = await Promise.all([
        banco.from('aluno_pro_garantia_contratos').select('garantia_ate,valor').eq('pagamento_id',o.pagamento_id).eq('usuario_id',quem.user.id).maybeSingle(),
        banco.from('aluno_pro_garantia_estornos').select('estado,solicitado_em').eq('pagamento_id',o.pagamento_id).eq('usuario_id',quem.user.id).maybeSingle(),
        banco.from('aluno_pro_garantia_estornos_confirmados').select('confirmado_em,valor,revisao_acesso').eq('pagamento_id',o.pagamento_id).eq('usuario_id',quem.user.id).maybeSingle(),
      ])
      if (c.error || e.error || f.error) return resposta({ erro: 'Não foi possível consultar a garantia.' }, 503)
      return resposta({ resultado: { ...o, contrato: c.data, estorno: e.data, confirmado: f.data } })
    }
    const ofertaPronta = Deno.env.get('GARANTIA_OFFER_READY') === 'true' && Deno.env.get('GARANTIA_CHECKOUT_READY') === 'true' && Deno.env.get('GARANTIA_REFUND_SANDBOX_READY') === 'true' && Deno.env.get('MP_GARANTIA_LIVE_MODE') === 'false'
    if (['oferta_garantia','aceitar_garantia'].includes(dados.acao) && !ofertaPronta) return resposta({ erro: 'Oferta ainda indisponível.' }, 503)
    let rpc: string
    let args: Record<string, unknown> = { p_usuario: quem.user.id }
    if (dados.acao === 'oferta_garantia') {
      rpc = 'aluno_pro_emitir_oferta_garantia'
    } else if (dados.acao === 'aceitar_garantia') {
      if (!uuid(dados.oferta) || dados.consentiu !== true || dados.valor !== 24.90 || dados.ciclo !== 'mensal' ||
          dados.termos !== 'aluno-pro-garantia-7d-v1' || !['pix','cartao'].includes(dados.forma ?? ''))
        return resposta({ erro: 'Confirme os termos, valor mensal e meio de pagamento.' }, 400)
      rpc = 'aluno_pro_aceitar_oferta_garantia'
      args = { ...args, p_oferta: dados.oferta, p_termos: dados.termos, p_valor: dados.valor, p_ciclo: dados.ciclo, p_forma: dados.forma, p_consentiu: true }
    } else if (dados.acao === 'solicitar_estorno') {
      if (!uuid(dados.pagamento)) return resposta({ erro: 'Pedido inválido.' }, 400)
      rpc = 'aluno_pro_solicitar_estorno'
      args = { ...args, p_pagamento: dados.pagamento }
    } else return resposta({ erro: 'Ação inválida.' }, 400)
    const { data, error } = await banco.rpc(rpc, args)
    if (error || !Array.isArray(data) || data.length !== 1) return resposta({ erro: 'Solicitação indisponível. Consulte a equipe antes de repetir.' }, 409)
    return resposta({ resultado: data[0] })
  }
  if (!tokenMp) return resposta({ erro: 'O pagamento pelo app ainda não foi ligado.' }, 503)
  const forma = dados.forma
  if (!/^[0-9a-f-]{36}$/i.test(dados.pagamento ?? '') || (forma !== 'pix' && forma !== 'cartao' && forma !== 'boleto'))
    return resposta({ erro: 'Dados inválidos' }, 400)

  // Só quem deve o pagamento gera a cobrança, e só enquanto ele está pendente.
  const { data: pg } = await banco.from('pagamentos').select('*').eq('id', dados.pagamento).eq('pagador_id', quem.user.id).maybeSingle()
  if (!pg) return resposta({ erro: 'Pagamento não encontrado.' }, 404)
  if (pg.situacao !== 'pendente') return resposta({ erro: pg.situacao === 'pago' ? 'Este pagamento já foi confirmado.' : 'Este pedido foi cancelado.' }, 409)

  let garantia = false
  if (schemaPronto) {
    const { data: oferta, error } = await banco.from('aluno_pro_garantia_ofertas').select('pagamento_id').eq('pagamento_id',pg.id).maybeSingle()
    if (error) return resposta({ erro: 'Não foi possível conferir o pedido.' }, 503)
    if (oferta) {
      garantia = true
      // Separate readiness gate: no guarantee checkout before sandbox validation.
      if (Deno.env.get('GARANTIA_CHECKOUT_READY') !== 'true' || Deno.env.get('MP_GARANTIA_LIVE_MODE') !== 'false') return resposta({ erro: 'Pagamento de garantia ainda indisponível.' }, 503)
      tokenMp = Deno.env.get('MP_GARANTIA_TEST_ACCESS_TOKEN')
      if (!tokenMp) return resposta({ erro: 'Homologação indisponível.' }, 503)
      const { data: reserva, error: erroReserva } = await banco.rpc('aluno_pro_reservar_checkout', { p_usuario: quem.user.id, p_pagamento: pg.id, p_forma: forma })
      if (erroReserva || !['reservado','existente'].includes(String(reserva))) return resposta({ erro: 'Confira o pedido com a equipe antes de repetir.' }, 409)
      if (reserva === 'existente') {
        const { data: atual } = await banco.from('pagamentos').select('pix_copia_cola,pix_qr,link_pagamento,situacao').eq('id',pg.id).eq('pagador_id',quem.user.id).maybeSingle()
        if (!atual || atual.situacao !== 'pendente') return resposta({ erro: 'Confira a situação do pagamento.' }, 409)
        return resposta({ pix_copia_cola: atual.pix_copia_cola, pix_qr: atual.pix_qr, link: atual.link_pagamento })
      }
    }
  }
  const aviso = `${url}/functions/v1/mercado-pago-aviso`
  const valor = Number(pg.valor)
  const cabecalho = { Authorization: `Bearer ${tokenMp}`, 'Content-Type': 'application/json' }

  if (forma === 'pix') {
    const r = await fetch(`${MP}/v1/payments`, {
      method: 'POST',
      // Mesma chave para o mesmo pedido: tocar duas vezes não cria dois Pix.
      headers: { ...cabecalho, 'X-Idempotency-Key': `pix-${pg.id}` },
      body: JSON.stringify({
        transaction_amount: valor,
        description: `FormaCerta: ${pg.descricao}`,
        payment_method_id: 'pix',
        payer: { email: quem.user.email },
        external_reference: pg.id,
        notification_url: aviso,
      }),
    })
    const mp = await r.json().catch(() => null)
    const pix = mp?.point_of_interaction?.transaction_data
    if (!r.ok || !pix?.qr_code) return resposta({ erro: 'O Mercado Pago não gerou o Pix. Tente de novo em instantes.' }, 502)

    let atualizacao = banco
      .from('pagamentos')
      .update({ forma, gateway_id: String(mp.id), pix_copia_cola: pix.qr_code, pix_qr: pix.qr_code_base64 ?? null, link_pagamento: pix.ticket_url ?? null })
      .eq('id', pg.id)
    if (garantia) atualizacao = atualizacao.eq('situacao','pendente')
    const { error: erroAtualizacao } = await atualizacao
    if (garantia && erroAtualizacao) return resposta({ erro: 'Confira o pedido com a equipe antes de repetir.' }, 503)
    return resposta({ pix_copia_cola: pix.qr_code, pix_qr: pix.qr_code_base64 ?? null, link: pix.ticket_url ?? null })
  }

  // Cartão ou boleto: página segura do Mercado Pago (o app nunca vê o número do cartão).
  const fora = garantia ? ['ticket','bank_transfer','atm','debit_card','prepaid_card'] : forma === 'cartao' ? ['ticket', 'bank_transfer', 'atm'] : ['credit_card', 'debit_card', 'prepaid_card', 'bank_transfer']
  const r = await fetch(`${MP}/checkout/preferences`, {
    method: 'POST',
    headers: cabecalho,
    body: JSON.stringify({
      items: [{ id: pg.id, title: `FormaCerta: ${pg.descricao}`, quantity: 1, unit_price: valor, currency_id: 'BRL' }],
      // Sem o e-mail de quem paga: a pessoa entra na própria conta na página do Mercado Pago.
      // Mandar o e-mail do app misturava conta real com conta de teste e travava o pagamento.
      external_reference: pg.id,
      notification_url: aviso,
      payment_methods: { excluded_payment_types: fora.map((id) => ({ id })), installments: garantia ? 1 : forma === 'cartao' ? 12 : 1 },
      // Na volta, o app abre a tela de confirmação deste pagamento.
      back_urls: { success: `${APP}?pagamento=${pg.id}`, pending: `${APP}?pagamento=${pg.id}`, failure: `${APP}?pagamento=${pg.id}&falhou=1` },
      auto_return: 'approved',
      statement_descriptor: 'FORMACERTA',
    }),
  })
  const mp = await r.json().catch(() => null)
  // Com o token de teste o Mercado Pago devolve a página de testes (sandbox).
  const link = garantia && Deno.env.get('MP_GARANTIA_LIVE_MODE') === 'false' ? mp?.sandbox_init_point : tokenMp.startsWith('TEST-') ? (mp?.sandbox_init_point ?? mp?.init_point) : mp?.init_point
  if (!r.ok || !link) return resposta({ erro: 'O Mercado Pago não abriu a página de pagamento. Tente de novo em instantes.' }, 502)

  let atualizacao = banco.from('pagamentos').update({ forma, link_pagamento: link }).eq('id', pg.id)
  if (garantia) atualizacao = atualizacao.eq('situacao','pendente')
  const { error: erroAtualizacao } = await atualizacao
  if (garantia && erroAtualizacao) return resposta({ erro: 'Confira o pedido com a equipe antes de repetir.' }, 503)
  return resposta({ link })
})
