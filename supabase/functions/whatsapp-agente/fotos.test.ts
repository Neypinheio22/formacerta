import { afterEach, describe, expect, it, vi } from 'vitest'
import { baixarFotoMeta } from './fotos'

afterEach(() => vi.unstubAllGlobals())
const meta = (extra = {}) => new Response(JSON.stringify({ url: 'https://lookaside.fbsbx.com/foto', mime_type: 'image/jpeg', ...extra }))
describe('download privado de fotos recebidas', () => {
  it('baixa JPEG da Meta preservando tipo e dados', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(meta()).mockResolvedValueOnce(new Response(new Uint8Array([255, 216, 255, 1])))
    vi.stubGlobal('fetch', f)
    const foto = await baixarFotoMeta('123456', 'token-demo')
    expect(foto).toMatchObject({ tipo: 'image/jpeg', extensao: 'jpg' })
    expect(foto.dados).toEqual(new Uint8Array([255, 216, 255, 1]))
    expect(f.mock.calls[1][1]?.redirect).toBe('error')
  })
  it('recusa URL arbitrária antes de encaminhar o token', async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(meta({ url: 'https://evil.test/foto' }))
    vi.stubGlobal('fetch', f)
    await expect(baixarFotoMeta('123456', 'token-demo')).rejects.toThrow('não autorizado')
    expect(f).toHaveBeenCalledTimes(1)
  })
  it('não armazena HTML disfarçado de foto', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValueOnce(meta()).mockResolvedValueOnce(new Response('<html>erro</html>')))
    await expect(baixarFotoMeta('123456', 'token-demo')).rejects.toThrow('não corresponde')
  })
  it('interrompe o fluxo acima do limite mesmo sem Content-Length', async () => {
    const stream = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(5 * 1024 * 1024)); c.enqueue(new Uint8Array(1)); c.close() } })
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValueOnce(meta()).mockResolvedValueOnce(new Response(stream)))
    await expect(baixarFotoMeta('123456', 'token-demo')).rejects.toThrow('maior que 5 MB')
  })
})
