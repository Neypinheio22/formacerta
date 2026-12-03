import { describe, expect, it } from 'vitest'
import { gerarPdf, type DadosRelatorio } from './pdf'
import { PERFIL_VAZIO } from './profissional'

const dados: DadosRelatorio = {
  modo: 'preliminar', profissional: PERFIL_VAZIO, avaliado: 'Aluna de teste',
  data: '2026-12-03T18:00:00Z', conclusao: '', secoes: [],
}

// O jsPDF grava o texto em WinAnsi sem compressão: confere o documento real emitido.
async function textoDoPdf(d: DadosRelatorio) {
  const pdf = await gerarPdf(d)
  expect(pdf.type).toBe('application/pdf')
  return String.fromCharCode(...new Uint8Array(await pdf.arrayBuffer()))
}

describe('identificação no PDF', () => {
  it('emite a avaliação preliminar sem perfil, registro ou conclusão obrigatórios', async () => {
    const texto = await textoDoPdf(dados)
    expect(texto).toContain('Relatório preliminar de postura')
    expect(texto).toContain('Aluna de teste')
    expect(texto).toContain('sem assinatura profissional')
    expect(texto).not.toContain('Profissional responsável e registro')
    expect(texto).not.toContain('Análise do profissional')
    expect(texto).not.toContain('Relatório do aluno')
  })
  it('não inclui identidade profissional nem atribui observações ao aluno na versão preliminar', async () => {
    const texto = await textoDoPdf({ ...dados, profissional: { ...PERFIL_VAZIO, nome: 'Nome privado', registro: '123456' }, conclusao: 'Conferir foto posterior.' })
    expect(texto).toContain('Observações da avaliação')
    expect(texto).toContain('Conferir foto posterior.')
    expect(texto).not.toContain('Nome privado')
    expect(texto).not.toContain('123456')
    expect(texto).not.toContain('Observações do aluno')
  })
  it('preserva a identificação e a assinatura do relatório profissional', async () => {
    const texto = await textoDoPdf({ ...dados, modo: 'personal', profissional: { ...PERFIL_VAZIO, nome: 'Personal de teste', registro: '123456' }, conclusao: 'Conclusão revisada.' })
    expect(texto).toContain('Relatório de avaliação')
    expect(texto).toContain('Personal de teste')
    expect(texto).toContain('CREF 123456')
    expect(texto).toContain('Conclusão e conduta')
    expect(texto).not.toContain('sem assinatura profissional')
  })
  it('preserva o espaço de análise no relatório emitido pelo aluno', async () => {
    const texto = await textoDoPdf({ ...dados, modo: 'aluno' })
    expect(texto).toContain('Relatório do aluno')
    expect(texto).toContain('Análise do profissional')
    expect(texto).toContain('Profissional responsável e registro')
  })
})
