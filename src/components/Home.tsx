import type { Perfil } from '../nuvem/conta'
import { avisoDoPlano, type Direitos, type Servico } from '../nuvem/planos'
import type { Assessment } from '../pose/types'
import { Activity, AlertTriangle, ArrowRight, BadgeCheck, Brain, Clapperboard, ClipboardList, Crown, Dumbbell, FileText, Footprints, HeartPulse, PersonStanding, PlayCircle, Ruler, Sparkles, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { CapaAluno } from './CapaAluno'
import { FundoHex } from './FundoHex'
import { Logo } from './Logo'
import { CartaoReavaliacao } from './plano/Reavaliacoes'
import { CartaoMeusDados } from './alunos/CartaoMeusDados'
import { usePlanosLiberados } from './planos/usePlanosLiberados'
import { travadoNoPro } from './planos/useDireitos'
import { CartaoMensalidades } from './planos/CartaoMensalidades'
import { CartaoCreditosVideo } from './video/CartaoCreditosVideo'
import { CartaoInstalar, CartaoNotificacoes } from './CartaoAvisos'
import { CartaoAvisoNovo, CartaoNotificacoesPersonal, SinoNotificacoes } from './notificacoes/Avisos'
import { AguaCartao, ProximoTreinoCartao, SemanaCartao } from './treino/CartoesAluno'
import { useMeuTreino } from './treino/useMeuTreino'
import { VitrineCarrossel } from './vitrine/VitrineCarrossel'
import { CartaoPerfilPersonal } from './perfilPersonal/CartaoPerfilPersonal'

type Props = {
  history: Assessment[]
  onStart: () => void
  onOpen: (a: Assessment) => void
  onEstudio: () => void
  onExercicio: () => void
  onCarga: () => void
  onCorrida: () => void
  onFlexibilidade: () => void
  onAdams: () => void
  onIdoso: () => void
  perfil: Perfil | null
  onAdmin: () => void
  /** Personal: questionário Perfil do Personal. */
  onPerfilPersonal?: () => void
  onAlunos: () => void
  onReavaliacoes: () => void
  onEvolucao: () => void
  onMeusDados: () => void
  onVitrine: () => void
  onPlanos: () => void
  onRelatorio: () => void
  onTreino: (letra?: string) => void
  onPersonais: () => void
  direitos?: Direitos | null
  /** Renovar um serviço mensal do personal. */
  onPagarServico?: (servico: Servico) => void
  /** Abre a aba Chat (para chamar o personal por vídeo). */
  onChat?: () => void
  /** Personal: tela de notificações (criar: já abre o "Criar notificação"). */
  onNotificacoes?: (criar?: boolean) => void
  /** Aluno: avisos que o personal mandou. */
  onAvisos?: () => void
}

/** pro: recurso do Aluno Pro (mostra a coroa para quem está no grátis). */
type Atalho = { titulo: string; texto: string; Icone: LucideIcon; abrir: () => void; soPersonal?: boolean; pro?: boolean }

function Grupo({ titulo, atalhos, personal, semPro = false }: { titulo: string; atalhos: Atalho[]; personal: boolean; semPro?: boolean }) {
  const visiveis = atalhos.filter((a) => personal || !a.soPersonal)
  if (!visiveis.length) return null
  return (
    <section className="grupo-atalhos">
      <h2 className="secao">{titulo}</h2>
      <div className="atalhos">
        {visiveis.map(({ titulo, texto, Icone, abrir, pro }) => (
          <button key={titulo} className="atalho" onClick={abrir}>
            <span className="atalho-icone">
              <Icone size={20} />
            </span>
            {pro && semPro && (
              <span className="atalho-pro" title="Do Aluno Pro">
                <Crown size={12} /> Pro
              </span>
            )}
            <strong>{titulo}</strong>
            <span>{texto}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

export function Home({ history, onStart, onOpen, onEstudio, onExercicio, onCarga, onCorrida, onFlexibilidade, onAdams, onIdoso, perfil, onAdmin, onPerfilPersonal, onAlunos, onReavaliacoes, onEvolucao, onMeusDados, onVitrine, onPlanos, onRelatorio, onTreino, onPersonais, direitos = null, onPagarServico, onChat, onNotificacoes, onAvisos }: Props) {
  const verPlanos = usePlanosLiberados(perfil)
  const [todoHistorico, setTodoHistorico] = useState(false)
  // O aluno só vê o que ele mesmo usa; as ferramentas de avaliar e atender alunos ficam para o personal.
  const personal = !perfil || perfil.papel !== 'aluno'
  const aluno = perfil?.papel === 'aluno'
  const treino = useMeuTreino(perfil)
  const semPro = travadoNoPro(perfil, direitos)
  const aviso = avisoDoPlano(direitos)

  const extras = (
    <>
        {perfil && <CartaoInstalar />}
        {perfil && <CartaoNotificacoes personal={!aluno} />}

        {perfil && perfil.papel === 'profissional' && onPerfilPersonal && <CartaoPerfilPersonal meuId={perfil.id} onAbrir={onPerfilPersonal} />}

        {perfil && !aluno && onNotificacoes && <CartaoNotificacoesPersonal onAbrir={() => onNotificacoes()} onCriar={() => onNotificacoes(true)} />}

        {aluno && perfil && onPagarServico && <CartaoMensalidades meuId={perfil.id} onPagar={onPagarServico} />}

        {aluno && perfil && onChat && <CartaoCreditosVideo meuId={perfil.id} onChat={onChat} />}

        {aluno && perfil && <CartaoMeusDados meuId={perfil.id} onAbrir={onMeusDados} />}

        {aluno && <SemanaCartao feitos={treino.feitosNaSemana} meta={treino.meta} podeMudar={!treino.metaDoPersonal && !treino.treinos.length} onMudar={treino.mudarMetaLocal} />}

        {perfil && <VitrineCarrossel onAbrir={onVitrine} />}

        {perfil && <CartaoReavaliacao perfil={perfil} onAbrir={aluno ? onEvolucao : onReavaliacoes} />}

        {!aluno && (
          <section className="cartao destaque">
            <span className="etiqueta">
              <Sparkles size={14} /> Correção de postura com IA
            </span>
            <h1>Avaliação de postura</h1>
            <p className="dica">4 fotos paradas: frente, costas e as duas laterais. As fotos não saem do seu celular.</p>
            <button className="botao grande" onClick={onStart}>
              Começar avaliação <ArrowRight size={20} strokeWidth={2.5} />
            </button>
          </section>
        )}

        {aluno && <AguaCartao />}

        {/* Com a barra de baixo, o treino tem a aba própria. */}
        {!perfil && (
          <Grupo
            titulo="Treino"
            personal={personal}
            atalhos={[
              { titulo: 'Exercício em vídeo', texto: 'Conta as repetições e corrige', Icone: PlayCircle, abrir: onExercicio },
              { titulo: 'Projeção de carga', texto: 'Quanto colocar no próximo treino', Icone: Dumbbell, abrir: onCarga },
            ]}
          />
        )}

        <Grupo
          titulo="Testes"
          personal={personal}
          semPro={semPro}
          atalhos={[
            { titulo: 'Corrida', texto: 'Pisada, cadência e joelhos', Icone: Footprints, abrir: onCorrida, pro: true },
            { titulo: 'Flexibilidade', texto: 'Até onde as mãos chegam', Icone: Ruler, abrir: onFlexibilidade },
            { titulo: 'Coluna (Adams)', texto: 'Assimetria nas costas', Icone: PersonStanding, abrir: onAdams },
            { titulo: 'Idoso', texto: 'Berg, 6 minutos e mais', Icone: HeartPulse, abrir: onIdoso, soPersonal: true },
          ]}
        />

        <Grupo
          titulo={aluno ? 'Meu acompanhamento' : 'Meus alunos'}
          personal={personal}
          semPro={semPro}
          atalhos={[
            ...(perfil
              ? [{ titulo: 'Central de Inteligência', texto: aluno ? 'Minha análise e exercícios' : '🟢🟡🔴 de cada aluno', Icone: Brain, abrir: aluno ? onEvolucao : onAlunos, pro: aluno }]
              : []),
            ...(aluno ? [{ titulo: 'Encontrar personal', texto: 'Profissional com CREF e chat no app', Icone: BadgeCheck, abrir: onPersonais }] : []),
            { titulo: 'Relatório', texto: 'PDF com sua logo e registro', Icone: FileText, abrir: onRelatorio, soPersonal: true },
            { titulo: 'Modo estúdio', texto: 'Grave com 2 ou 3 celulares', Icone: Clapperboard, abrir: onEstudio, soPersonal: true },
            ...(perfil?.papel === 'profissional' && onPerfilPersonal ? [{ titulo: 'Perfil do Personal', texto: 'Sua rotina e suas respostas', Icone: ClipboardList, abrir: onPerfilPersonal, soPersonal: true }] : []),
          ]}
        />

        {history.length > 0 && (
          <section className="cartao destaque">
            <span className="etiqueta">
              <Activity size={14} /> Seus resultados
            </span>
            <h2>Histórico de postura</h2>
            <ul className="historico">
              {(todoHistorico ? history : history.slice(0, 3)).map((a) => (
                <li key={a.id}>
                  <button onClick={() => onOpen(a)}>
                    <span>{new Date(a.date).toLocaleDateString('pt-BR')}</span>
                    <span className="nota">{a.score} pts</span>
                  </button>
                </li>
              ))}
            </ul>
            {history.length > 3 && (
              <button className="link" onClick={() => setTodoHistorico(!todoHistorico)}>
                {todoHistorico ? 'Mostrar menos' : `Ver todas (${history.length})`}
              </button>
            )}
          </section>
        )}
    </>
  )

  return (
    <div className={aluno ? 'tela tela-inicio inicio-aluno' : 'tela tela-inicio'}>
      {!aluno && <FundoHex brilho />}

      {perfil ? (
        <header className="saudacao">
          <div>
            <Logo size={22} />
            {!aluno && <p>Bem-vindo(a),</p>}
            <h1>{aluno && 'Olá, '}{perfil.nome ? perfil.nome.split(' ')[0] : perfil.email.split('@')[0]}</h1>
          </div>
          <span className="barra-botoes">
            {(aluno ? onAvisos : onNotificacoes) && <SinoNotificacoes perfil={perfil} onAbrir={() => (aluno ? onAvisos!() : onNotificacoes!())} />}
            {verPlanos && !aluno && (
              <button className="botao-sec" onClick={onPlanos}>
                <Crown size={14} /> Planos
              </button>
            )}
            {perfil.papel === 'admin' && (
              <button className="botao-sec" onClick={onAdmin}>
                Administração
              </button>
            )}
          </span>
        </header>
      ) : (
        <header className="marca">
          <Logo size={30} />
          <p className="slogan">
            Treine certo. <span className="verde">Evolua sempre.</span>
          </p>
        </header>
      )}

      {aluno && (
        <>
          <ProximoTreinoCartao treino={treino.proximo} carregando={treino.carregando} sugerida={treino.sugerida} sexo={treino.ficha?.sexo} onAbrir={onTreino} />
          <section className="cartao destaque capa-aluno">
            <CapaAluno tipo="avaliacao" sexo={treino.ficha?.sexo} />
            <h2>Avaliação de postura</h2>
            <button className="botao grande" onClick={onStart}>
              Começar avaliação <ArrowRight size={20} />
            </button>
          </section>
        </>
      )}

      {aviso && (
        <section className={`cartao aviso-plano ${aviso.tipo}`}>
          <span className="etiqueta">
            <AlertTriangle size={14} /> Seu plano
          </span>
          <h2>{aviso.titulo}</h2>
          <p className="dica-sec">{aviso.texto}</p>
          <button className="botao" onClick={onPlanos}>
            {aviso.tipo === 'venceu' || direitos?.situacao !== 'teste' ? 'Renovar agora' : 'Assinar agora'}
          </button>
        </section>
      )}

      {aluno && perfil && onAvisos && <CartaoAvisoNovo meuId={perfil.id} onAbrir={onAvisos} />}

      {aluno ? (
        <details className="inicio-aluno-mais">
          <summary>Mais opções</summary>
          <div className="inicio-aluno-extras">
            {verPlanos && <button className="botao-sec" onClick={onPlanos}><Crown size={14} /> Planos</button>}
            {extras}
          </div>
        </details>
      ) : extras}

      {!aluno && <p className="rodape">Seu corpo em movimento <span className="verde">certo.</span></p>}
    </div>
  )
}
