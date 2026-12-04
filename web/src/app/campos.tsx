import { useEffect, useState } from 'react'

const paraTexto = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','))

/** Campo numérico com vírgula decimal; grava ao digitar um número válido ou vazio. */
export function CampoNum({
  valor,
  aoMudar,
  min,
  inteiro,
  placeholder,
  rotulo,
}: {
  valor: number | null | undefined
  aoMudar: (v: number | null) => void
  min?: number
  inteiro?: boolean
  placeholder?: string
  rotulo?: string
}) {
  const [texto, setTexto] = useState(paraTexto(valor))
  useEffect(() => {
    const atual = texto.trim() === '' ? null : Number(texto.replace(',', '.'))
    if (atual !== valor) setTexto(paraTexto(valor))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor])
  const ler = (s: string) => {
    if (s.trim() === '') return null
    const n = Number(s.replace(/\./g, '').replace(',', '.'))
    const m = Number(s.replace(',', '.'))
    const v = Number.isFinite(m) ? m : n
    if (!Number.isFinite(v) || (min != null && v < min)) return undefined
    return inteiro ? Math.round(v) : v
  }
  const invalido = ler(texto) === undefined
  return (
    <input
      className={`num${invalido ? ' invalido' : ''}`}
      inputMode="decimal"
      value={texto}
      placeholder={placeholder}
      aria-label={rotulo}
      onChange={(e) => {
        setTexto(e.target.value)
        const v = ler(e.target.value)
        if (v !== undefined) aoMudar(v)
      }}
    />
  )
}
