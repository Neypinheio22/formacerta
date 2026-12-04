// Fotos recebidas: endpoint autenticado, somente administrador.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { criarHandlerFoto } from './handler.ts'
const banco = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
Deno.serve(criarHandlerFoto(banco, Deno.env.get('WHATSAPP_TOKEN') ?? ''))
