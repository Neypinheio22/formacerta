import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const RAIZ = 'https://formacerta.app.br/'
const ler = (arquivo: string) => readFileSync(new URL(`../${arquivo}`, import.meta.url), 'utf8')

const paginas: [string, string][] = [
  ['', 'index.html'],
  ['avaliacao-gratis/', 'public/avaliacao-gratis/index.html'],
  ['captacao/aluno/', 'public/captacao/aluno/index.html'],
  ['captacao/personal/', 'public/captacao/personal/index.html'],
  ['guias/avaliacao-postural/', 'public/guias/avaliacao-postural/index.html'],
  ['guias/anteriorizacao-da-cabeca/', 'public/guias/anteriorizacao-da-cabeca/index.html'],
  ['guias/exercicios-para-postura/', 'public/guias/exercicios-para-postura/index.html'],
  ['guias/como-fazer-agachamento/', 'public/guias/como-fazer-agachamento/index.html'],
  ['guias/banco-de-wells/', 'public/guias/banco-de-wells/index.html'],
]

// As páginas públicas já ficaram fora do Google por causa de um "noindex" esquecido.
describe('páginas públicas no Google', () => {
  it.each(paginas)('/%s pode aparecer na busca', (caminho, arquivo) => {
    const html = ler(arquivo)
    expect(html).not.toMatch(/noindex/i)
    expect(html).toContain(`<link rel="canonical" href="${RAIZ}${caminho}"`)
    expect(ler('public/sitemap.xml')).toContain(`<loc>${RAIZ}${caminho}</loc>`)
  })

  it('o convite individual do WhatsApp continua fora da busca', () => {
    expect(ler('avaliacao-whatsapp/index.html')).toMatch(/noindex/)
  })

  it('robots.txt aponta para o mapa do site', () => {
    expect(ler('public/robots.txt')).toContain(`Sitemap: ${RAIZ}sitemap.xml`)
  })
})
