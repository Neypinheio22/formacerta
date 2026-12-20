import { describe, expect, it, vi } from 'vitest'
import { reconciliarGarantia } from './garantiaReconciliacao'
const id = '12345678-1234-4123-8123-123456789abc'
const mp = { id: 123, external_reference: id, live_mode: false, currency_id: 'BRL', transaction_amount: 24.9,
  transaction_amount_refunded: 0, payment_method_id: 'pix', payment_type_id: 'bank_transfer', status: 'approved',
  date_approved: '2026-12-20T10:00:00.000Z' }
describe('draft gateway reconciliation', () => {
  it('normalizes authenticated Pix facts and keeps exact provider reference', async () => {
    const rpc = vi.fn(async () => ({ data: 'confirmado', error: null }))
    expect(await reconciliarGarantia(mp, '123', false, rpc)).toBe('confirmado')
    expect(rpc).toHaveBeenCalledWith('aluno_pro_reconciliar_pagamento', {
      p_pagamento: id, p_gateway: '123', p_moeda: 'BRL', p_valor: 24.9, p_forma: 'pix',
      p_status: 'approved', p_estornado: 0, p_aprovado_em: mp.date_approved,
    })
  })
  it('passes refunded card to DB rather than treating as new approval', async () => {
    const rpc = vi.fn(async () => ({ data: 'estorno_confirmado', error: null }))
    expect(await reconciliarGarantia({ ...mp, payment_type_id: 'credit_card', payment_method_id: 'visa',
      status: 'refunded', transaction_amount_refunded: 24.9 }, '123', false, rpc)).toBe('estorno_confirmado')
    expect(rpc).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ p_status: 'refunded', p_forma: 'cartao', p_estornado: 24.9 }))
  })
  it('never falls through when RPC fails or returns unknown', async () => {
    for (const rpc of [vi.fn(async () => ({ data: null, error: 'db' })), vi.fn(async () => ({ data: false, error: null })),
      vi.fn(async () => { throw new Error('offline') })]) {
      expect(await reconciliarGarantia(mp, '123', false, rpc)).toBe('retry')
    }
  })
  it('rejects wrong id, unsafe integer, wrong environment and invalid reference', async () => {
    const rpc = vi.fn(async () => ({ data: 'legado', error: null }))
    for (const input of [{ ...mp, id: 124 }, { ...mp, id: Number.MAX_SAFE_INTEGER+1 }, { ...mp, live_mode: true }, { ...mp, external_reference: 'bad' }])
      expect(await reconciliarGarantia(input, '123', false, rpc)).toBe('revisao')
    expect(rpc).not.toHaveBeenCalled()
  })
  it('does not coerce ambiguous amounts or methods, legacy only on explicit DB outcome', async () => {
    const rpc = vi.fn(async () => ({ data: 'revisao', error: null }))
    expect(await reconciliarGarantia({ ...mp, transaction_amount: '24.90', transaction_amount_refunded: undefined,
      payment_type_id: 'ticket' }, '123', false, rpc)).toBe('revisao')
    expect(rpc).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ p_valor: null, p_estornado: null, p_forma: null }))
    expect(await reconciliarGarantia(mp, '123', false, async () => ({ data: 'legado', error: null }))).toBe('legado')
  })
})
