import { useState } from 'react'
import { cadastrar, entrar, esqueciSenha, senhaFraca } from '../../nuvem/conta'
import { Logo } from '../Logo'
import { VERSAO_TERMOS } from '../../nuvem/privacidade'
import { AceiteLgpd } from './AceiteLgpd'
import { Privacidade } from './Privacidade'
import { Suporte } from './Suporte'
import { Termos } from './Termos'
import { CamposEmail } from './CamposEmail'
import { ConfiraEmail } from './ConfiraEmail'
import { dominioRecebeEmail, emailValidoParaCadastro } from '../../nuvem/email'
import { reenviarConfirmacao } from '../../nuvem/alunosNovos'

type Modo = 'entrar' | 'cadastrar' | 'esqueci'

export function Entrar() {
  // Quando vem de uma campanha de avaliação, direciona ao cadastro de aluno.
  // Acesso normal ao app segue abrindo em Entrar, sem mudar a experiência dos usuários existentes.
  const perfilCampanha = new URLSearchParams(window.location.search).get('cadastro')
  const cadastroDireto = perfilCampanha === 'aluno' || perfilCampanha === 'profissional'
  const [modo, setModo] = useState<Modo>(cadastroDireto ? 'cadastrar' : 'entrar')
  const [papel, setPapel] = useState<'profissional' | 'aluno'>(perfilCampanha === 'aluno' ? 'aluno' : 'profissional')
  const [nome, setNome] = useState('')
  const [registro, setRegistro] = useState('')
  const [email, setEmail] = useState('')
  const [confirma, setConfirma] = useState('')
  const [confirmando, setConfirmando] = useState<string | null>(null)
  const [senha, setSenha] = useState('')
  const [aceito, setAceito] = useState(false)
  const [saude, setSaude] = useState(false)
  const [ver, setVer] = useState<'termos' | 'privacidade' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  const trocar = (m: Modo) => {
    setModo(m)
    setErro(null)
    setAviso(null)
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setAviso(null)
    setEnviando(true)
    if (modo === 'entrar') {
      setErro(await entrar(email, senha))
    } else if (modo === 'esqueci') {
      const erro = await esqueciSenha(email)
      if (erro) setErro(erro)
      else setAviso('Se este e-mail tiver cadastro, chega um link para você criar uma senha nova.')
    } else {
      if (!(await dominioRecebeEmail(email))) {
        setErro(`O endereço "${email.trim().split('@')[1]}" não recebe e-mails. Confira o que vem depois do @.`)
        setEnviando(false)
        return
      }
      const r = await cadastrar({ email, senha, nome, papel, registro, termosVersao: VERSAO_TERMOS })
      if (r.erro) setErro(r.erro)
      else if (r.confirmar) {
        setConfirmando(email.trim())
        setModo('entrar')
      }
    }
    setEnviando(false)
  }

  if (ver === 'termos') return <Termos onVoltar={() => setVer(null)} />
  if (ver === 'privacidade') return <Privacidade onVoltar={() => setVer(null)} />

  async function reenviarDoEntrar() {
    setEnviando(true)
    const e = await reenviarConfirmacao(email)
    setEnviando(false)
    if (e) setErro(e)
    else {
      setErro(null)
      setAviso('Enviamos o link de novo. Confira a caixa de entrada e o spam.')
    }
  }
  const naoConfirmado = modo === 'entrar' && !!erro && erro.startsWith('Confirme o seu e-mail')

  const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())
  const pronto =
    emailOk &&
    (modo === 'esqueci' ||
      (modo === 'entrar' && senha.length > 0) ||
      (modo === 'cadastrar' && emailValidoParaCadastro(email, confirma) && nome.trim() !== '' && !senhaFraca(senha) && aceito && saude))

  if (confirmando)
    return (
      <div className="tela">
        <header className="marca">
          <Logo size={30} />
        </header>
        <ConfiraEmail
          email={confirmando}
          aguardaLiberacao={papel === 'profissional'}
          onErreiEmail={() => {
            setConfirmando(null)
            setConfirma('')
            trocar('cadastrar')
          }}
          onEntrar={() => {
            setConfirmando(null)
            setSenha('')
            trocar('entrar')
          }}
        />
      </div>
    )

  return (
    <div className="tela">
      <header className="marca">
        <Logo size={30} />
        <p className="slogan">
          Treine certo. <span className="verde">Evolua sempre.</span>
        </p>
      </header>

      <form className="cartao destaque formulario" onSubmit={enviar}>
        <h1>{modo === 'entrar' ? 'Entrar' : modo === 'cadastrar' ? 'Criar conta' : 'Esqueci a senha'}</h1>

        {modo === 'cadastrar' && (
          <>
            <div className="campo">
              Eu sou
              <div className="escolha">
                <button type="button" className={papel === 'profissional' ? 'ativo' : ''} onClick={() => setPapel('profissional')}>
                  Profissional
                </button>
                <button type="button" className={papel === 'aluno' ? 'ativo' : ''} onClick={() => setPapel('aluno')}>
                  Aluno
                </button>
              </div>
            </div>
            <label className="campo">
              Nome completo
              <input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" maxLength={120} />
            </label>
            {papel === 'profissional' && (
              <label className="campo">
                Número de registro (CREF, CREFITO ou outro)
                <input value={registro} onChange={(e) => setRegistro(e.target.value)} maxLength={40} placeholder="Ex.: 012345-G/CE" />
              </label>
            )}
          </>
        )}

        {modo === 'cadastrar' ? (
          <CamposEmail email={email} confirma={confirma} onEmail={setEmail} onConfirma={setConfirma} />
        ) : (
          <label className="campo">
            E-mail
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" autoCapitalize="none" />
          </label>
        )}

        {modo !== 'esqueci' && (
          <label className="campo">
            Senha
            <input
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'}
            />
            {modo === 'cadastrar' && <span className="dica-sec">Pelo menos 8 caracteres, com letras e números.</span>}
          </label>
        )}

        {modo === 'cadastrar' && (
          <AceiteLgpd
            termos={aceito}
            saude={saude}
            onTermos={setAceito}
            onSaude={setSaude}
            onVerTermos={() => setVer('termos')}
            onVerPrivacidade={() => setVer('privacidade')}
          />
        )}

        {erro && <p className="mensagem erro">{erro}</p>}
        {naoConfirmado && (
          <button type="button" className="botao-sec" disabled={enviando} onClick={reenviarDoEntrar}>
            Reenviar e-mail de confirmação
          </button>
        )}
        {aviso && <p className="mensagem ok">{aviso}</p>}

        <button className="botao grande" type="submit" disabled={!pronto || enviando}>
          {enviando ? 'Aguarde…' : modo === 'entrar' ? 'Entrar' : modo === 'cadastrar' ? 'Criar conta' : 'Enviar link'}
        </button>

        {modo === 'cadastrar' && (
          <p className="dica-sec">
            {papel === 'profissional'
              ? 'Depois do cadastro, o administrador confere os seus dados e libera o acesso.'
              : 'Se o seu personal já usa o FormaCerta, peça para ele cadastrar você: assim o acesso sai na hora.'}
          </p>
        )}
      </form>

      <div className="opcoes">
        {modo !== 'entrar' && (
          <button className="botao-sec" onClick={() => trocar('entrar')}>
            Já tenho conta
          </button>
        )}
        {modo !== 'cadastrar' && (
          <button className="botao-sec" onClick={() => trocar('cadastrar')}>
            Criar conta
          </button>
        )}
        {modo === 'entrar' && (
          <button className="link" onClick={() => trocar('esqueci')}>
            Esqueci a senha
          </button>
        )}
      </div>

      {/* Links de verdade (com href): é por aqui que o Google chega às páginas públicas a partir da raiz. */}
      <nav className="links-legais" aria-label="Conheça o FormaCerta">
        <a className="link" href="/avaliacao-gratis/">
          Avaliação postural grátis
        </a>
        <a className="link" href="/captacao/aluno/">
          Para quem treina
        </a>
        <a className="link" href="/captacao/personal/">
          Para personal trainer
        </a>
      </nav>

      <p className="links-legais">
        <button className="link" onClick={() => setVer('termos')}>
          Termos de uso
        </button>
        <button className="link" onClick={() => setVer('privacidade')}>
          Política de privacidade
        </button>
      </p>

      <Suporte />

      <p className="rodape">
        Seu corpo em movimento <span className="verde">certo.</span>
      </p>
    </div>
  )
}
