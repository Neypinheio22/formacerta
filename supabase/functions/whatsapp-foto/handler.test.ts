import { describe, expect, it, vi } from 'vitest'
import { criarHandlerFoto } from './handler'

function preparar(papel = 'admin', mensagem: unknown = { id: 12, conversa_id: 'conversa-demo', autor: 'entrada', midia_tipo: 'image', midia_id: '123456', midia_caminho: 'conversa-demo/12.jpg' }) {
  const assinatura = vi.fn().mockResolvedValue({ data: { signedUrl: 'https://storage.example.test/temporaria' }, error: null })
  const storage = vi.fn().mockReturnValue({ createSignedUrl: assinatura })
  const from = vi.fn((tabela: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: tabela === 'perfis' ? { papel } : mensagem, error: null }) }) }) }))
  const banco = { auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'admin-demo' } }, error: null }) }, from, storage: { from: storage } }
  const handler = criarHandlerFoto(banco as unknown as Parameters<typeof criarHandlerFoto>[0], 'token-demo')
  const pedir = (auth = true, body = { mensagem_id: 12 }) => handler(new Request('https://app.example.test/foto', { method: 'POST', headers: auth ? { Authorization: 'Bearer sessao-demo', 'Content-Type': 'application/json' } : {}, body: JSON.stringify(body) }))
  return { banco, assinatura, storage, pedir }
}

describe('acesso privado à foto no CRM', () => {
  it('não consulta mensagens nem gera URL sem autenticação', async () => {
    const t = preparar()
    expect((await t.pedir(false)).status).toBe(401)
    expect(t.banco.from).not.toHaveBeenCalled()
    expect(t.storage).not.toHaveBeenCalled()
  })
  it.each(['aluno', 'profissional'])('não entrega fotos para %s', async (papel) => {
    const t = preparar(papel)
    expect((await t.pedir()).status).toBe(403)
    expect(t.banco.from.mock.calls.map(x => x[0])).toEqual(['perfis'])
    expect(t.storage).not.toHaveBeenCalled()
  })
  it('entrega somente a foto da mensagem pedida, com URL de 120 segundos', async () => {
    const t = preparar()
    const r = await t.pedir()
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ url: 'https://storage.example.test/temporaria' })
    expect(t.storage).toHaveBeenCalledWith('whatsapp-fotos')
    expect(t.assinatura).toHaveBeenCalledWith('conversa-demo/12.jpg', 120)
    expect(r.headers.get('Cache-Control')).toBe('no-store')
  })
  it('recusa identificador inválido, áudio e arquivo de outra conversa', async () => {
    expect((await preparar().pedir(true, { mensagem_id: -1 })).status).toBe(400)
    for (const extra of [{ midia_tipo: 'audio' }, { midia_caminho: 'outra-conversa/12.jpg' }, { autor: 'humano' }]) {
      const t = preparar('admin', { id: 12, conversa_id: 'conversa-demo', autor: 'entrada', midia_tipo: 'image', midia_caminho: 'conversa-demo/12.jpg', ...extra })
      expect((await t.pedir()).status).toBe(404)
      expect(t.storage).not.toHaveBeenCalled()
    }
  })
})
