import { useState } from "react"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

type Props = {
  id: string
  rotulo: string
  valor: string | null
  aoSalvar: (valor: string | null) => void
  mascara?: (t: string) => string
  placeholder?: string
  inputMode?: "text" | "numeric" | "decimal" | "url"
}

// Campo que grava ao sair (blur) ou ao dar Enter, sem botão. Quando o valor salvo muda (esta gravação voltando do banco ou
// outra pessoa), o campo se atualiza, mas nunca por cima do que está sendo digitado (10/12/2026: antes o campo era recriado
// e o que a pessoa digitava logo depois de salvar sumia).
export default function CampoSalvo({ id, rotulo, valor, aoSalvar, mascara, placeholder, inputMode }: Props) {
  const formatar = (v: string | null) => (mascara ? mascara(v ?? "") : (v ?? ""))
  const [texto, setTexto] = useState(() => formatar(valor))
  const [salvo, setSalvo] = useState(valor)
  const [editando, setEditando] = useState(false)
  if (valor !== salvo && !editando) {
    setSalvo(valor)
    setTexto(formatar(valor))
  }
  const salvar = () => {
    setEditando(false)
    const limpo = texto.trim() || null
    // Compara com o valor de quando a edição começou (`salvo`): se o banco mudou no meio e a pessoa não digitou nada,
    // não grava o texto antigo por cima do novo.
    if (limpo !== (salvo ? formatar(salvo) : null)) aoSalvar(limpo)
  }
  return (
    <Field>
      <FieldLabel htmlFor={id}>{rotulo}</FieldLabel>
      <Input
        id={id}
        className="h-11 md:h-9"
        value={texto}
        placeholder={placeholder}
        inputMode={inputMode}
        onFocus={() => setEditando(true)}
        onChange={(e) => setTexto(mascara ? mascara(e.target.value) : e.target.value)}
        onBlur={salvar}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      />
    </Field>
  )
}
