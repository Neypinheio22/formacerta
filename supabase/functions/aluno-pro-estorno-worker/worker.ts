import { estornarIntegralMercadoPago } from '../mercado-pago/estornoIntegral.ts'
type Rpc = (name:string,args:Record<string,unknown>)=>PromiseLike<{data:unknown,error:unknown}>
type Lease = {protocolo:string;pagamento:string;gateway:string;valor:number;chave:string;lease:string}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// Sandbox worker only. Real provider requests are forbidden unless GET proves live_mode false.
export async function processarEstorno(protocolo:string, tokenTeste:string, rpc:Rpc, request:typeof fetch):Promise<'confirmado'|'revisao'|'indisponivel'> {
  if (!uuid.test(protocolo)||!tokenTeste) return 'indisponivel'
  const r=await rpc('aluno_pro_reservar_estorno',{p_protocolo:protocolo})
  const l=(Array.isArray(r.data)?r.data[0]:null) as Lease|null
  if(r.error||!l||l.protocolo!==protocolo) return 'indisponivel'
  async function revisar() {
    await rpc('aluno_pro_estorno_revisao',{p_protocolo:protocolo,p_lease:l!.lease})
    return 'revisao' as const
  }
  const base='https://api.mercadopago.com/v1/payments/'+l.gateway
  let sandboxVerificado=false
  const seguro:typeof fetch=async(input,init)=>{
    const url=String(input)
    if(url!==base && url!==base+'/refunds') throw new Error('URL fora do pedido')
    if(init?.method==='POST' && !sandboxVerificado) throw new Error('Sem confirmação de teste')
    const res=await request(input,init)
    if(url===base && res.ok) {
      const mp=await res.clone().json()
      if(mp.live_mode!==false) throw new Error('Ambiente não é de teste')
      sandboxVerificado=true
    }
    return res
  }
  try {
    const resultado=await estornarIntegralMercadoPago({pagamentoId:l.pagamento,gatewayId:l.gateway,valor:Number(l.valor),chaveIdempotencia:l.chave},tokenTeste,seguro)
    if(resultado.situacao!=='confirmado') return await revisar()
    const resp=await seguro(base,{headers:{Authorization:'Bearer '+tokenTeste}})
    if(!resp.ok) return await revisar()
    const mp=await resp.json()
    const forma=mp.payment_method_id==='pix'&&mp.payment_type_id==='bank_transfer'?'pix':mp.payment_type_id==='credit_card'?'cartao':null
    if(String(mp.id)!==l.gateway||mp.external_reference!==l.pagamento||mp.status!=='refunded'||mp.live_mode!==false||!forma) return await revisar()
    const final=await rpc('aluno_pro_reconciliar_pagamento',{
      p_pagamento:l.pagamento,p_gateway:l.gateway,p_moeda:mp.currency_id,p_valor:mp.transaction_amount,p_forma:forma,p_status:mp.status,
      p_estornado:mp.transaction_amount_refunded,p_aprovado_em:mp.date_approved,p_protocolo:protocolo,p_lease:l.lease
    })
    if(final.error||final.data!=='estorno_confirmado') return await revisar()
    return 'confirmado'
  } catch { return await revisar() }
}
