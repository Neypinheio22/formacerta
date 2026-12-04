import type { SupabaseClient as Banco } from 'npm:@supabase/supabase-js@2'
import { baixarFotoMeta } from './fotos.ts'

const ORIGENS = new Set(['https://formacerta.app.br', 'https://www.formacerta.app.br', 'https://treinar.formacerta.app.br', 'http://localhost:5173', 'http://127.0.0.1:5173'])

export function criarHandlerFoto(banco: Banco, tokenMeta: string) {
return async (req: Request) => {
  const origem = req.headers.get('origin') ?? ''
  const cors: Record<string, string> = { 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' }
  if (ORIGENS.has(origem)) cors['Access-Control-Allow-Origin'] = origem
  const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors })
  if (req.method !== 'POST') return json({ erro: 'Método não permitido' }, 405)
  try {
    const token = req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
    if (!token) return json({ erro: 'Entre na conta para abrir a foto.' }, 401)
    const { data: auth, error: authErro } = await banco.auth.getUser(token)
    if (authErro || !auth.user) return json({ erro: 'Sessão inválida.' }, 401)
    const { data: perfil, error: perfilErro } = await banco.from('perfis').select('papel').eq('id', auth.user.id).maybeSingle()
    if (perfilErro || perfil?.papel !== 'admin') return json({ erro: 'Somente a administração pode abrir estas fotos.' }, 403)
    const body = await req.json().catch(() => ({}))
    const id = Number(body.mensagem_id)
    if (!Number.isSafeInteger(id) || id <= 0) return json({ erro: 'Mensagem inválida.' }, 400)
    const { data: m, error } = await banco.from('whatsapp_mensagens').select('id,conversa_id,autor,midia_tipo,midia_id,midia_caminho').eq('id', id).maybeSingle()
    if (error) throw error
    if (!m || m.autor !== 'entrada' || m.midia_tipo !== 'image') return json({ erro: 'Foto não disponível nesta mensagem.' }, 404)
    let caminho = m.midia_caminho as string | null
    if (!caminho && m.midia_id) {
      try {
        const foto = await baixarFotoMeta(m.midia_id, tokenMeta)
        const local = `${m.conversa_id}/${m.id}.${foto.extensao}`
        const { error: uploadErro } = await banco.storage.from('whatsapp-fotos').upload(local, foto.dados, { contentType: foto.tipo, upsert: false })
        if (uploadErro && !/already exists|duplicate/i.test(uploadErro.message)) throw uploadErro
        const { error: updateErro } = await banco.from('whatsapp_mensagens').update({ midia_caminho: local }).eq('id', id)
        if (updateErro) throw updateErro
        caminho = local
      } catch { console.error('Foto indisponível para recuperação da Meta.') }
    }
    if (!caminho || !caminho.startsWith(`${m.conversa_id}/${m.id}.`)) return json({ erro: 'Esta foto não foi armazenada ou expirou na Meta. Peça o reenvio após atualizar o CRM.' }, 404)
    const { data: assinatura, error: assinaturaErro } = await banco.storage.from('whatsapp-fotos').createSignedUrl(caminho, 120)
    if (assinaturaErro || !assinatura?.signedUrl) return json({ erro: 'Não foi possível abrir a foto.' }, 404)
    return json({ url: assinatura.signedUrl })
  } catch { return json({ erro: 'Não foi possível carregar a foto. Tente novamente.' }, 500) }
}
}
