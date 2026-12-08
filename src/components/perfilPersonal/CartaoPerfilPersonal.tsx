import { ArrowRight, ClipboardList } from 'lucide-react'
import { useEffect, useState } from 'react'
import { minhasRodadas } from '../../nuvem/perfilPersonal'
import { percentual } from '../../perfilPersonal/perguntas'

const CHAVE = 'formacerta:perfil-personal-depois'

/** Início do personal: convite para responder o Perfil do Personal, até concluir pela primeira vez. */
export function CartaoPerfilPersonal({ meuId, onAbrir }: { meuId: string; onAbrir: () => void }) {
  const [pct, setPct] = useState<number | null>(null)
  const [escondido, setEscondido] = useState(() => {
    try {
      return sessionStorage.getItem(CHAVE) === '1'
    } catch {
      return false
    }
  })

  useEffect(() => {
    minhasRodadas(meuId).then((r) => {
      // Sem a tabela no banco ou já concluído: o cartão não aparece.
      if (!r || r.some((x) => x.concluido_em)) return setPct(null)
      setPct(r[0] ? percentual(r[0].respostas) : 0)
    })
  }, [meuId])

  if (pct === null || escondido) return null

  function depois() {
    try {
      sessionStorage.setItem(CHAVE, '1')
    } catch {
      // Sem acesso ao aparelho: só esconde agora.
    }
    setEscondido(true)
  }

  return (
    <section className="cartao destaque">
      <span className="etiqueta">
        <ClipboardList size={14} /> Perfil do Personal
      </span>
      <h2>{pct > 0 ? `Falta pouco: ${pct}% respondido` : 'Conte como é a sua rotina'}</h2>
      <p className="dica-sec">16 perguntas rápidas de múltipla escolha, uns 3 minutos. Assim o FormaCerta entende o que mais ajuda no seu trabalho.</p>
      <div className="acoes-linha">
        <button className="botao" onClick={onAbrir}>
          {pct > 0 ? 'Continuar' : 'Responder agora'} <ArrowRight size={16} />
        </button>
        <button className="botao-sec" onClick={depois}>
          Agora não
        </button>
      </div>
    </section>
  )
}
