import { afterEach, describe, expect, it, vi } from 'vitest'
import { ANEXO_LIMITE, baixarAnexoMeta } from './anexos'

afterEach(() => vi.unstubAllGlobals())
const preparar = (mime_type: string, corpo: string | Uint8Array, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ url: 'https://lookaside.fbsbx.com/media', mime_type, ...extra }))
    .mockResolvedValueOnce(new Response(typeof corpo === 'string' ? corpo : corpo.slice().buffer, { headers }))
  vi.stubGlobal('fetch', fetch)
  return fetch
}

describe('download de mídia com limite e validação de origem', () => {
  it('aceita PDF com assinatura compatível', async () => {
    const fetch = preparar('application/pdf', '%PDF-1.7\nexemplo', {}, { 'Content-Type': 'application/octet-stream' })
    await expect(baixarAnexoMeta('123456', 'token-teste', 'document')).resolves.toMatchObject({ extensao: 'pdf', tipo: 'application/pdf' })
    expect(fetch.mock.calls[1][1].redirect).toBe('error')
  })
  it('aceita MP4 com o tipo e cabeçalho esperados', async () => {
    preparar('video/mp4', new Uint8Array([0,0,0,20,102,116,121,112,0,0,0,0]), {}, { 'Content-Type': 'video/mp4' })
    await expect(baixarAnexoMeta('123456', 'token-teste', 'video')).resolves.toMatchObject({ extensao: 'mp4', tipo: 'video/mp4' })
  })
  it.each(['https://example.test/media','https://lookaside.fbsbx.com:777/media'])('não envia token à origem %s', async (url) => {
    const fetch = preparar('application/pdf', '%PDF-1.7', { url })
    await expect(baixarAnexoMeta('123456', 'token-teste', 'document')).rejects.toThrow('Origem')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('rejeita HTML que se apresenta como PDF', async () => {
    preparar('application/pdf', '<html>não é PDF</html>', {}, { 'Content-Type': 'application/octet-stream' })
    await expect(baixarAnexoMeta('123456', 'token-teste', 'document')).rejects.toThrow('Conteúdo inválido')
  })
  it('rejeita anexos maiores do que o limite antes do download', async () => {
    const fetch = preparar('application/pdf', '%PDF-1.7', { file_size: ANEXO_LIMITE + 1 })
    await expect(baixarAnexoMeta('123456', 'token-teste', 'document')).rejects.toThrow('Formato ou tamanho')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
