/**
 * Adaptor isolated for the staged paid-first Aluno Pro proposal.
 * Not connected to any endpoint. Caller MUST authenticate ownership, hold
 * a persisted refund request, and reconcile subscription state transactionally.
 */
type PedidoEstorno = {
  pagamentoId: string
  gatewayId: string
  valor: number
  chaveIdempotencia: string
}
type Resultado = { situacao: 'confirmado' | 'revisao'; motivo?: string }
type MpPagamento = { id?: number | string; external_reference?: string; currency_id?: string; transaction_amount?: number; transaction_amount_refunded?: number; status?: string }

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const cents = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) : NaN
const revisao = (motivo: string): Resultado => ({ situacao: 'revisao', motivo })

export async function estornarIntegralMercadoPago(p: PedidoEstorno, token: string, request: typeof fetch): Promise<Resultado> {
  if (!token || !uuid.test(p.pagamentoId) || !uuid.test(p.chaveIdempotencia) || !/^\d+$/.test(p.gatewayId) || !(cents(p.valor) > 0)) return revisao('Dados do pedido inválidos')
  const url = `https://api.mercadopago.com/v1/payments/${p.gatewayId}`
  const headers = { Authorization: `Bearer ${token}` }
  const matches = (mp: MpPagamento) => String(mp.id) === p.gatewayId && mp.external_reference === p.pagamentoId && mp.currency_id === 'BRL' && cents(mp.transaction_amount) === cents(p.valor)
  const full = (mp: MpPagamento) => matches(mp) && mp.status === 'refunded' && cents(mp.transaction_amount_refunded) === cents(p.valor)
  async function consultar(): Promise<MpPagamento | null> {
    const r = await request(url, { headers })
    return r.ok ? await r.json() as MpPagamento : null
  }
  try {
    const antes = await consultar()
    if (!antes || !matches(antes)) return revisao('Pagamento do provedor não corresponde ao pedido')
    if (full(antes)) return { situacao: 'confirmado' }
    if (antes.status !== 'approved' || cents(antes.transaction_amount_refunded ?? 0) !== 0) return revisao('Situação ou estorno prévio requer conferência')
    // A chave persistida precisa ser a mesma em todas as tentativas.
    // Nunca use o valor informado pelo cliente; valor vem do registro de pagamento.
    await request(`${url}/refunds`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', 'X-Idempotency-Key': p.chaveIdempotencia }, body: '{}' })
    const depois = await consultar()
    return depois && full(depois) ? { situacao: 'confirmado' } : revisao('Estorno integral ainda não confirmado pelo provedor')
  } catch {
    // Sem gerar nova chave ou afirmar que nada aconteceu: a resposta pode ter se perdido.
    return revisao('Falha de comunicação; conferir antes de repetir com a mesma chave')
  }
}
