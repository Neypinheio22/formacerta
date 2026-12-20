// Runs only in the disposable CI fixture; never set real credentials.
function assert(x:unknown):asserts x {if(!x)throw new Error('Assertion failed')}
function assertEquals(a:unknown,b:unknown){if(JSON.stringify(a)!==JSON.stringify(b))throw new Error('Fixture assertion failed: '+JSON.stringify(a)+' != '+JSON.stringify(b))}
const users = { pix:'00000000-0000-4000-8000-000000000053', card:'00000000-0000-4000-8000-000000000054', legacy:'00000000-0000-4000-8000-000000000055' }
const env:Record<string,string> = {
  SUPABASE_URL:'http://127.0.0.1:3000', SUPABASE_SERVICE_ROLE_KEY:'fixture-service',
  MP_ACCESS_TOKEN:'fixture-only-legacy', MP_GARANTIA_TEST_ACCESS_TOKEN:'fixture-only-sandbox',
  GARANTIA_SCHEMA_READY:'true', GARANTIA_OFFER_READY:'true', GARANTIA_CHECKOUT_READY:'true',
  GARANTIA_REFUND_SANDBOX_READY:'true', MP_GARANTIA_LIVE_MODE:'false',APP_URL:'https://fixture.invalid/',
}
for(const [k,v] of Object.entries(env)) Deno.env.set(k,v)
const originalFetch=globalThis.fetch
const originalServe=Deno.serve
const handlers:((r:Request)=>Promise<Response>)[]=[]
const payments = new Map<string,Record<string,unknown>>()
let next=8800
let pixPosts=0, cardPosts=0, refundPosts=0
const json=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status,headers:{'Content-Type':'application/json'}})
function approved(id:string, order:string, card=false) {
  const mp={id:Number(id),external_reference:order,currency_id:'BRL',transaction_amount:24.9,
    transaction_amount_refunded:0, status:'approved',live_mode:false,date_approved:new Date().toISOString(),
    payment_type_id:card?'credit_card':'bank_transfer',payment_method_id:card?'visa':'pix'}
  payments.set(id,mp)
}
Deno.test('actual Edge handlers + real PostgREST/SQL with synthetic auth and gateway',async()=>{
  // Supabase auth is simulated; all database queries execute against
  // disposable Postgres via PostgREST. All provider traffic is in-memory.
  Object.defineProperty(Deno,'serve',{value:(fn:(r:Request)=>Promise<Response>)=>{handlers.push(fn);return {}},configurable:true,writable:true})
  globalThis.fetch=async(input,init)=>{
    const req=new Request(input,init)
    const url=new URL(req.url)
    if(url.origin==='http://127.0.0.1:3000' && url.pathname==='/auth/v1/user') {
      const token=req.headers.get('Authorization')?.replace(/^Bearer\s+/i,'')
      const id=users[token as keyof typeof users]
      return id?json({id,email:token+'@fixture.invalid',aud:'authenticated',role:'authenticated'}):json({msg:'Invalid token'},401)
    }
    if(url.origin==='http://127.0.0.1:3000' && url.pathname.startsWith('/rest/v1/')){
      const headers=new Headers(req.headers);headers.delete('Authorization');headers.delete('apikey')
      return originalFetch(url.origin+url.pathname.slice('/rest/v1'.length)+url.search,{method:req.method,headers,body:req.body?await req.arrayBuffer():undefined})
    }
    if(url.origin==='https://api.mercadopago.com'){
      if(req.headers.get('Authorization')!=='Bearer fixture-only-sandbox') throw Error('wrong environment token')
      if(req.method==='POST' && url.pathname==='/v1/payments'){
        pixPosts++
        const body=await req.json()
        assertEquals(body.transaction_amount,24.9)
        const id=String(++next);payments.set(id,{id:Number(id),external_reference:body.external_reference,status:'pending',live_mode:false})
        return json({id:Number(id),point_of_interaction:{transaction_data:{qr_code:'fixture-pix',qr_code_base64:'fixture',ticket_url:'https://fixture.invalid/pix'}}})
      }
      if(req.method==='POST' && url.pathname==='/checkout/preferences'){
        cardPosts++
        const body=await req.json()
        assertEquals(body.items[0].unit_price,24.9)
        assertEquals(body.payment_methods.installments,1)
        return json({sandbox_init_point:'https://fixture.invalid/card'})
      }
      const match=url.pathname.match(/^\/v1\/payments\/(\d+)(\/refunds)?$/)
      if(match){
        const mp=payments.get(match[1]);if(!mp)return json({},404)
        if(req.method==='POST'&&match[2]){
          refundPosts++;assert(req.headers.get('X-Idempotency-Key'))
          assertEquals(mp.status,'approved');assertEquals(mp.live_mode,false)
          payments.set(match[1],{...mp,status:'refunded',transaction_amount_refunded:24.9})
          return json({status:'approved'})
        }
        if(req.method==='GET'&&!match[2])return json(mp)
      }
    }
    throw Error('Network denied for non-fixture origin/path')
  }
  try {
    await import('../../supabase/functions/mercado-pago/index.ts')
    await import('../../supabase/functions/mercado-pago-aviso/index.ts')
    await import('../../supabase/functions/aluno-pro-estorno-worker/index.ts')
    assertEquals(handlers.length,3)
    const [checkout,webhook,worker]=handlers
    const call=async(fn:typeof checkout,token:string,body:Record<string,unknown>)=>{
      const r=await fn(new Request('http://fixture.invalid/',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)}))
      return {status:r.status,body:await r.json()}
    }
    // Default gate blocks everything without issuing quote.
    Deno.env.set('GARANTIA_OFFER_READY','false')
    assertEquals((await call(checkout,'pix',{acao:'oferta_garantia'})).status,503)
    Deno.env.set('GARANTIA_OFFER_READY','true')
    const offer=await call(checkout,'pix',{acao:'oferta_garantia'})
    assertEquals(offer.status,200); assertEquals(Number(offer.body.resultado.preco),24.9)
    const terms={acao:'aceitar_garantia',oferta:offer.body.resultado.oferta,termos:'aluno-pro-garantia-7d-v1',valor:24.9,ciclo:'mensal',forma:'pix',consentiu:true}
    assertEquals((await call(checkout,'card',terms)).status,409)
    assertEquals((await call(checkout,'pix',{...terms,consentiu:false})).status,400)
    const accepted=await call(checkout,'pix',terms)
    assertEquals(accepted.status,200)
    const p=accepted.body.resultado.pagamento
    assertEquals((await call(checkout,'card',{pagamento:p,forma:'pix'})).status,404)
    const first=await call(checkout,'pix',{pagamento:p,forma:'pix'})
    assertEquals(first.status,200);assertEquals(first.body.pix_copia_cola,'fixture-pix')
    assertEquals((await call(checkout,'pix',{pagamento:p,forma:'pix'})).status,200)
    assertEquals(pixPosts,1)
    assertEquals((await call(checkout,'pix',{pagamento:p,forma:'cartao'})).status,409)
    const pending=await call(checkout,'pix',{acao:'status_garantia'})
    assertEquals(pending.body.resultado.contrato,null)
    approved('8801',p)
    const notify=()=>call(webhook,'fixture-notification',{type:'payment',data:{id:8801}})
    assertEquals((await notify()).body.situacao,'confirmado')
    const active=await call(checkout,'pix',{acao:'status_garantia'})
    assert(active.body.resultado.contrato.garantia_ate)
    assertEquals((await notify()).body.situacao,'confirmado')
    assertEquals((await call(checkout,'card',{acao:'solicitar_estorno',pagamento:p})).status,409)
    assertEquals((await call(checkout,'pix',{acao:'solicitar_estorno',pagamento:p})).body.resultado.situacao,'solicitado')
    assertEquals((await call(worker,'pix',{})).status,403)
    assertEquals((await call(worker,'fixture-service',{})).body.resultados,['confirmado'])
    assertEquals(refundPosts,1)
    assertEquals((await call(worker,'fixture-service',{})).body.resultados,[])
    assertEquals((await notify()).body.situacao,'estorno_confirmado')
    const refunded=await call(checkout,'pix',{acao:'status_garantia'})
    assertEquals(Number(refunded.body.resultado.confirmado.valor),24.9)
    // Card preference reused once; no real purchase.
    const q=await call(checkout,'card',{acao:'oferta_garantia'})
    const card=await call(checkout,'card',{...terms,oferta:q.body.resultado.oferta,forma:'cartao'})
    assertEquals(card.status,200)
    const cardOrder=card.body.resultado.pagamento
    assertEquals((await call(checkout,'card',{pagamento:cardOrder,forma:'cartao'})).body.link,'https://fixture.invalid/card')
    assertEquals((await call(checkout,'card',{pagamento:cardOrder,forma:'cartao'})).body.link,'https://fixture.invalid/card')
    assertEquals(cardPosts,1)
    approved('8802',cardOrder,true)
    assertEquals((await call(webhook,'fixture-notification',{type:'payment',data:{id:8802}})).body.situacao,'confirmado')
    assertEquals((await call(checkout,'legacy',{acao:'oferta_garantia'})).status,409)
  } finally {
    globalThis.fetch=originalFetch
    Object.defineProperty(Deno,'serve',{value:originalServe,configurable:true,writable:true})
  }
})
