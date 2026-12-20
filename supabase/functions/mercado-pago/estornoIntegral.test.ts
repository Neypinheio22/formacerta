import { describe, expect, it, vi } from 'vitest'
import { estornarIntegralMercadoPago } from './estornoIntegral'

const p = { pagamentoId: '05e60871-15dd-4ce3-ba96-2607a3e68ac8', gatewayId: '123', valor: 24.9, chaveIdempotencia: '149a5746-5dd7-443d-b7b7-3ae27238718e' }
const aprovado = { id: 123, external_reference: p.pagamentoId, currency_id: 'BRL', transaction_amount: 24.9, transaction_amount_refunded: 0, status: 'approved' }
const estornado = { ...aprovado, status: 'refunded', transaction_amount_refunded: 24.9 }
const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const mock = (...responses: Response[]) => {
  const fn = vi.fn<typeof fetch>()
  for (const r of responses) fn.mockResolvedValueOnce(r)
  return fn
}
describe('estorno integral (adaptador sem acesso real)', () => {
  it('confirma apenas após consultar o pagamento integralmente estornado', async () => {
    const req = mock(res(aprovado), res({ id: 5 }, 201), res(estornado))
    expect(await estornarIntegralMercadoPago(p, 'teste', req)).toEqual({ situacao: 'confirmado' })
    expect(req.mock.calls[1][1]).toMatchObject({ method: 'POST', headers: { 'X-Idempotency-Key': p.chaveIdempotencia }, body: '{}' })
  })
  it('não repete estorno já confirmado', async () => {
    const req = mock(res(estornado))
    expect((await estornarIntegralMercadoPago(p, 'teste', req)).situacao).toBe('confirmado')
    expect(req).toHaveBeenCalledTimes(1)
  })
  it.each([
    { external_reference: 'outro' }, { id: 999 }, { transaction_amount: 10 }, { currency_id: 'USD' },
    { status: 'pending' }, { transaction_amount_refunded: 10 },
  ])('não estorna pagamento divergente ou inelegível: %j', async (alteracao) => {
    const req = mock(res({ ...aprovado, ...alteracao }))
    expect((await estornarIntegralMercadoPago(p, 'teste', req)).situacao).toBe('revisao')
    expect(req).toHaveBeenCalledTimes(1)
  })
  it('não confirma por resposta HTTP de solicitação isolada', async () => {
    const req = mock(res(aprovado), res({ id: 5 }, 201), res(aprovado))
    expect((await estornarIntegralMercadoPago(p, 'teste', req)).situacao).toBe('revisao')
  })
  it('falha ambígua conserva necessidade de revisão', async () => {
    const req = mock(res(aprovado))
    req.mockRejectedValueOnce(new Error('timeout'))
    expect((await estornarIntegralMercadoPago(p, 'teste', req)).situacao).toBe('revisao')
  })
  it('revalida o estado mesmo após resposta não bem sucedida da solicitação', async () => {
    const req = mock(res(aprovado), res({}, 409), res(estornado))
    expect((await estornarIntegralMercadoPago(p, 'teste', req)).situacao).toBe('confirmado')
  })
  it('rejeita dados inválidos sem consulta', async () => {
    const req = mock()
    expect((await estornarIntegralMercadoPago({ ...p, chaveIdempotencia: 'nova-chave' }, 'teste', req)).situacao).toBe('revisao')
    expect(req).not.toHaveBeenCalled()
  })
})
