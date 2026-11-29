const EMAIL_SUPORTE_ACESSO = 'suporte@formacerta.app.br'

/** Linha com o e-mail de suporte, para quem não consegue entrar ou encontra um erro. */
export function Suporte({ assunto = 'Suporte FormaCerta' }: { assunto?: string }) {
  return (
    <p className="dica-sec suporte">
      Problema para entrar ou algum erro? Fale com o suporte:{' '}
      <a className="link" href={`mailto:${EMAIL_SUPORTE_ACESSO}?subject=${encodeURIComponent(assunto)}`}>
        {EMAIL_SUPORTE_ACESSO}
      </a>
    </p>
  )
}
