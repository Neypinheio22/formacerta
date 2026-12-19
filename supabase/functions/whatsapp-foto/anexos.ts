import { dominioAudioConfiavel } from './audio.ts'

export const ANEXO_BUCKET = 'whatsapp-anexos-recebidos'
export const ANEXO_LIMITE = 16 * 1024 * 1024
const mime = (v?: string | null) => (v ?? '').split(';')[0].trim().toLowerCase()

export async function baixarAnexoMeta(id: string, token: string, categoria: 'video' | 'document') {
  if (!/^[A-Za-z0-9_-]{3,120}$/.test(id) || !token) throw new Error('Anexo indisponível')
  const options = { headers: { Authorization: 'Bearer ' + token }, redirect: 'error' as const, signal: AbortSignal.timeout(12_000) }
  const meta = await fetch('https://graph.facebook.com/v23.0/' + encodeURIComponent(id), options)
  if (!meta.ok) throw new Error('Metadados indisponíveis')
  const info = await meta.json() as { url?: string; mime_type?: string; file_size?: number }
  const esperado = categoria === 'video' ? 'video/mp4' : 'application/pdf'
  const extensao = categoria === 'video' ? 'mp4' : 'pdf'
  if (!info.url || !dominioAudioConfiavel(info.url)) throw new Error('Origem não autorizada')
  const url = new URL(info.url)
  if (url.username || url.password || url.port) throw new Error('Origem não autorizada')
  if (mime(info.mime_type) !== esperado || Number(info.file_size ?? 0) > ANEXO_LIMITE) throw new Error('Formato ou tamanho indisponível')
  const resposta = await fetch(url, options)
  if (!resposta.ok || !resposta.body) throw new Error('Anexo indisponível')
  const tipoHttp = mime(resposta.headers.get('content-type'))
  if ((tipoHttp && tipoHttp !== esperado && tipoHttp !== 'application/octet-stream') || Number(resposta.headers.get('content-length') || 0) > ANEXO_LIMITE) {
    await resposta.body.cancel()
    throw new Error('Formato ou tamanho indisponível')
  }
  const leitor = resposta.body.getReader()
  const partes: Uint8Array[] = []
  let tamanho = 0
  while (true) {
    const { done, value } = await leitor.read()
    if (done) break
    tamanho += value.byteLength
    if (tamanho > ANEXO_LIMITE) {
      await leitor.cancel()
      throw new Error('Anexo maior que 16 MB')
    }
    partes.push(value)
  }
  const dados = new Uint8Array(tamanho)
  let posicao = 0
  for (const parte of partes) { dados.set(parte, posicao); posicao += parte.byteLength }
  const tipoReal = new TextDecoder().decode(categoria === 'video' ? dados.subarray(4, 8) : dados.subarray(0, 5))
  if (tipoReal !== (categoria === 'video' ? 'ftyp' : '%PDF-')) throw new Error('Conteúdo inválido')
  return { dados, tipo: esperado, extensao }
}
