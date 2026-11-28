import { useState, type ReactNode } from 'react'
import { sair } from '../../nuvem/conta'

export function BotaoSair({ children }: { children: ReactNode }) {
  const [saindo, setSaindo] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function confirmarSaida() {
    setSaindo(true)
    setErro(null)
    try {
      setErro(await sair())
    } catch {
      setErro('Não deu para sair da conta. Confira a conexão e tente novamente.')
    } finally {
      setSaindo(false)
    }
  }

  return (
    <>
      <button className="botao-sec" disabled={saindo} onClick={confirmarSaida}>
        {saindo ? 'Saindo…' : children}
      </button>
      {erro && <p className="mensagem erro" role="alert">{erro}</p>}
    </>
  )
}
