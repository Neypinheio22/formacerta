import { describe, expect, it } from 'vitest'
import { lerAviso } from './whatsapp'

const ler = (payload: Record<string, unknown>) => lerAviso({
  entry: [{ changes: [{ field: 'messages', value: {
    metadata: { phone_number_id: '123' },
    messages: [{ id: 'test-msg', from: 'test-remetente', ...payload }],
  } }] }],
}).recebidas[0]

describe('tipos de mensagem recebida', () => {
  it.each(['video', 'document', 'image'])('preserva legenda e identificador de %s', (tipo) => {
    expect(ler({ type: tipo, [tipo]: { id: '123455', caption: 'Legenda de exemplo' } }))
      .toMatchObject({ tipo, texto: 'Legenda de exemplo', midiaId: '123455' })
  })
  it.each(['audio', 'sticker'])('preserva ID de %s sem inventar texto', (tipo) => {
    expect(ler({ type: tipo, [tipo]: { id: '123455' } }))
      .toMatchObject({ tipo, texto: '', midiaId: '123455' })
  })
  it('distingue reações e remoções sem convertê-las em comandos', () => {
    expect(ler({ type: 'reaction', reaction: { emoji: '👍' } }).texto).toBe('[Reação: 👍]')
    expect(ler({ type: 'reaction', reaction: { emoji: '' } }).texto).toBe('[Reação removida]')
  })
  it('não interpreta localização ou cartão de contato como texto', () => {
    expect(ler({ type: 'location', location: { latitude: 10, longitude: 11 } }).texto).toBe('')
    expect(ler({ type: 'contacts', contacts: [{ phones: [{ phone: '0000' }] }] }).texto).toBe('')
  })
  it('mantém as respostas de botão/lista', () => {
    expect(ler({ type: 'button', button: { text: 'Personal' } }).texto).toBe('Personal')
    expect(ler({ type: 'interactive', interactive: { list_reply: { title: 'Aluno' } } }).texto).toBe('Aluno')
  })
})
