import { useState } from "react"
import ListaHoje from "@/components/cadastro/ListaHoje"
import FormularioCadastro from "@/components/cadastro/FormularioCadastro"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useProdutoAberto } from "@/lib/cadastro"

// Cadastro de produtos pelo celular: uma peça por vez (fotos, código, nome, grade, cores, preço). Ao salvar o formulário
// limpa e o cursor volta ao código. Toda a equipe usa; quem cadastrou edita até aprovar, e o gestor sempre.
export default function Cadastro() {
  const [aberto, setAberto] = useState<string | null>(null)
  // Muda a cada peça nova: o formulário é montado do zero (campos vazios e cursor no código).
  const [rodada, setRodada] = useState(0)
  const produto = useProdutoAberto(aberto)
  const terminar = () => {
    setAberto(null)
    setRodada((r) => r + 1)
  }
  const abrir = (id: string) => {
    setAberto(id)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-8 p-3 pb-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start lg:p-4">
      <div className="min-w-0">
        {aberto && produto.isLoading ? (
          <div className="flex justify-center py-10"><Spinner className="size-6" /></div>
        ) : aberto && (produto.isError || !produto.data) ? (
          <Alert variant="destructive">
            <AlertDescription className="flex flex-col items-start gap-2">
              <p>Não consegui abrir esta peça: {produto.error?.message ?? "tente de novo"}.</p>
              <Button variant="outline" size="toque" onClick={terminar}>Voltar para uma peça nova</Button>
            </AlertDescription>
          </Alert>
        ) : (
          <FormularioCadastro key={`${rodada}-${aberto ?? "novo"}`} inicial={aberto ? produto.data : undefined} aoTerminar={terminar} aoCancelar={terminar} />
        )}
      </div>
      <div className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100svh-6rem)] lg:overflow-y-auto">
        <ListaHoje aberto={aberto} aoAbrir={abrir} />
      </div>
    </div>
  )
}
