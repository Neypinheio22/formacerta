// DRAFT integration seam for mercado-pago-aviso; not imported by deployed handler.
// Input is the JSON of an authenticated direct GET, never the webhook body.
type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>
type Outcome = 'legado' | 'confirmado' | 'estorno_confirmado' | 'revisao' | 'retry'
export async function reconciliarGarantia(
  mp: Record<string, unknown>, requestedGatewayId: string,
  expectedLiveMode: boolean, rpc: Rpc,
): Promise<Outcome> {
  const reference = mp.external_reference
  if (typeof reference !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reference)) return 'revisao'
  // Unsafe numeric ids must not round through JS.
  const gateway = typeof mp.id === 'number' && Number.isSafeInteger(mp.id) ? String(mp.id) :
    typeof mp.id === 'string' ? mp.id : ''
  if (!/^\d+$/.test(gateway) || gateway !== requestedGatewayId || mp.live_mode !== expectedLiveMode) return 'revisao'
  const forma = mp.payment_method_id === 'pix' && mp.payment_type_id === 'bank_transfer' ? 'pix' :
    mp.payment_type_id === 'credit_card' ? 'cartao' : null
  const amount = typeof mp.transaction_amount === 'number' && Number.isFinite(mp.transaction_amount) ? mp.transaction_amount : null
  const refunded = typeof mp.transaction_amount_refunded === 'number' && Number.isFinite(mp.transaction_amount_refunded) ? mp.transaction_amount_refunded : null
  const approved = typeof mp.date_approved === 'string' && Number.isFinite(Date.parse(mp.date_approved)) ? mp.date_approved : null
  // The RPC classifies unknown/invalid facts for guarantee orders as review.
  // Legacy only after the DB affirmatively reports no matching accepted offer.
  try {
    const { data, error } = await rpc('aluno_pro_reconciliar_pagamento', {
      p_pagamento: reference, p_gateway: gateway, p_moeda: typeof mp.currency_id === 'string' ? mp.currency_id : null,
      p_valor: amount, p_forma: forma, p_status: typeof mp.status === 'string' ? mp.status : null,
      p_estornado: refunded, p_aprovado_em: approved,
    })
    if (error) return 'retry'
    return data === 'legado' || data === 'confirmado' || data === 'estorno_confirmado' || data === 'revisao' ? data : 'retry'
  } catch {
    return 'retry'
  }
}
