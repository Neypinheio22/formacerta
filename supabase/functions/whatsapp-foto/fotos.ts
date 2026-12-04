import { dominioAudioConfiavel } from './audio.ts'

const LIMITE = 5 * 1024 * 1024

/** Baixa apenas fotos JPEG/PNG da Meta, sem seguir redirecionamentos arbitrários. */
export async function baixarFotoMeta(id: string, token: string): Promise<{ dados: Uint8Array; tipo: string; extensao: string }> {
  if (!/^[A-Za-z0-9_-]{3,120}$/.test(id) || !token) throw new Error('Foto ou token indisponível')
  const meta = await fetch('https://graph.facebook.com/v23.0/' + encodeURIComponent(id), { headers: { Authorization: 'Bearer ' + token }, redirect: 'error' })
  if (!meta.ok) throw new Error('Não foi possível localizar a foto: ' + meta.status)
  const info = await meta.json() as { url?: string; mime_type?: string; file_size?: number }
  if (!info.url || !dominioAudioConfiavel(info.url)) throw new Error('Endereço de foto não autorizado')
  if (info.file_size && info.file_size > LIMITE) throw new Error('Foto maior que 5 MB')
  const r = await fetch(info.url, { headers: { Authorization: 'Bearer ' + token }, redirect: 'error' })
  if (!r.ok || !r.body) throw new Error('Não foi possível baixar a foto')
  const tipo = (info.mime_type || r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  if (!['image/jpeg', 'image/png'].includes(tipo)) { await r.body.cancel(); throw new Error('Formato de foto não aceito') }
  if (Number(r.headers.get('content-length') || 0) > LIMITE) { await r.body.cancel(); throw new Error('Foto maior que 5 MB') }
  const leitor = r.body.getReader()
  const partes: Uint8Array[] = []
  let tamanho = 0
  while (true) {
    const { value, done } = await leitor.read()
    if (done) break
    tamanho += value.byteLength
    if (tamanho > LIMITE) { await leitor.cancel(); throw new Error('Foto maior que 5 MB') }
    partes.push(value)
  }
  const dados = new Uint8Array(tamanho)
  let pos = 0
  for (const parte of partes) { dados.set(parte, pos); pos += parte.byteLength }
  const assinaturaValida = tipo === 'image/jpeg'
    ? dados[0] === 255 && dados[1] === 216 && dados[2] === 255
    : [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => dados[i] === n)
  if (!assinaturaValida) throw new Error('Conteúdo não corresponde ao formato da foto')
  return { dados, tipo, extensao: tipo === 'image/jpeg' ? 'jpg' : 'png' }
}
