import { describe,it,expect,vi } from 'vitest'
import { processarEstorno } from './worker'
const protocolo='11111111-1111-4111-8111-111111111111',pagamento='22222222-2222-4222-8222-222222222222'
const l={protocolo,pagamento,gateway:'999',valor:24.90,chave:'33333333-3333-4333-8333-333333333333',lease:'44444444-4444-4444-8444-444444444444'}
const mp={id:999,external_reference:pagamento,currency_id:'BRL',transaction_amount:24.9,transaction_amount_refunded:0,status:'approved',live_mode:false,payment_method_id:'pix',payment_type_id:'bank_transfer',date_approved:'2026-12-20T12:00:00Z'}
const json=(v:unknown)=>new Response(JSON.stringify(v),{status:200})
describe('worker sandbox',()=>{
 it('only confirms after GET-confirmed full refund and atomic RPC',async()=>{
  let refunded=false
  const http=vi.fn(async(_url:RequestInfo|URL,opts?:RequestInit)=>{
    if(opts?.method==='POST'){refunded=true;return json({})}
    return json(refunded?{...mp,status:'refunded',transaction_amount_refunded:24.90}:mp)
  })
  const rpc=vi.fn(async(name:string)=>({data:name==='aluno_pro_reservar_estorno'?[l]:'estorno_confirmado',error:null}))
  expect(await processarEstorno(protocolo,'token-fixture',rpc,http)).toBe('confirmado')
  expect(http.mock.calls.filter(c=>c[1]?.method==='POST')).toHaveLength(1)
  expect(http.mock.calls.find(c=>c[1]?.method==='POST')?.[1]?.headers).toMatchObject({'X-Idempotency-Key':l.chave})
  expect(rpc).toHaveBeenCalledWith('aluno_pro_reconciliar_pagamento',expect.objectContaining({p_protocolo:protocolo,p_lease:l.lease,p_estornado:24.9}))
 })
 it('cannot POST on production or unverified environment',async()=>{
  const http=vi.fn(async()=>json({...mp,live_mode:true}))
  const rpc=vi.fn(async(name:string)=>({data:name==='aluno_pro_reservar_estorno'?[l]:true,error:null}))
  expect(await processarEstorno(protocolo,'token-fixture',rpc,http)).toBe('revisao')
  expect(http).toHaveBeenCalledTimes(1)
  expect(rpc).toHaveBeenCalledWith('aluno_pro_estorno_revisao',{p_protocolo:protocolo,p_lease:l.lease})
 })
 it('does not call provider if lease not acquired',async()=>{
  const http=vi.fn(async()=>json(mp)),rpc=vi.fn(async()=>({data:[],error:null}))
  expect(await processarEstorno(protocolo,'token-fixture',rpc,http)).toBe('indisponivel')
  expect(http).not.toHaveBeenCalled()
 })
 it('no second POST after provider timeout, routes to review',async()=>{
  const http=vi.fn(async(_url:RequestInfo|URL,opts?:RequestInit)=>{if(opts?.method==='POST')throw new Error('timeout');return json(mp)})
  const rpc=vi.fn(async(name:string)=>({data:name==='aluno_pro_reservar_estorno'?[l]:true,error:null}))
  expect(await processarEstorno(protocolo,'token-fixture',rpc,http)).toBe('revisao')
  expect(http.mock.calls.filter(c=>c[1]?.method==='POST')).toHaveLength(1)
 })
})
