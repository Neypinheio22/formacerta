import { createClient } from 'npm:@supabase/supabase-js@2'
import { processarEstorno } from './worker.ts'

// No user can invoke this worker. The service-role bearer is checked before
// database or provider calls. It is intentionally sandbox-only and default off.
Deno.serve(async(req)=>{
 const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}})
 if(req.method!=='POST') return json({erro:'Método inválido'},405)
 const service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
 if(!service||req.headers.get('Authorization')!=='Bearer '+service) return json({erro:'Acesso negado'},403)
 if(Deno.env.get('GARANTIA_REFUND_SANDBOX_READY')!=='true'||Deno.env.get('MP_GARANTIA_LIVE_MODE')!=='false'||Deno.env.get('GARANTIA_SCHEMA_READY')!=='true') return json({erro:'Worker desativado'},503)
 const token=Deno.env.get('MP_GARANTIA_TEST_ACCESS_TOKEN')
 if(!token) return json({erro:'Credencial de homologação não configurada'},503)
 const banco=createClient(Deno.env.get('SUPABASE_URL')!,service,{auth:{persistSession:false}})
 const {data,error}=await banco.from('aluno_pro_garantia_estornos').select('id').eq('estado','solicitado').order('solicitado_em').limit(10)
 if(error) return json({erro:'Fila indisponível'},503)
 const resultados=[]
 for(const row of data??[]) resultados.push(await processarEstorno(row.id,token,(nome,args)=>banco.rpc(nome,args),fetch))
 return json({resultados})
})
