import { useNavigate, useParams } from "react-router"
import FormularioCadastro from "@/components/cadastro/FormularioCadastro"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useProdutoAberto } from "@/lib/cadastro"

// /cadastro/novo (peça nova) e /cadastro/:id (abrir um produto salvo). O formulário é montado do zero a cada produto.
export default function CadastroProduto() {
  const { id } = useParams()
  const navegar = useNavigate()
  const produto = useProdutoAberto(id ?? null)
  if (!id) return <FormularioCadastro key="novo" />
  if (produto.isLoading) return <div className="flex justify-center py-10"><Spinner className="size-6" /></div>
  if (produto.isError || !produto.data)
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-col items-start gap-2">
          <p>Não consegui abrir este produto: {produto.error?.message ?? "tente de novo"}.</p>
          <Button variant="outline" size="toque" onClick={() => navegar("/cadastro")}>Voltar para a lista</Button>
        </AlertDescription>
      </Alert>
    )
  return <FormularioCadastro key={id} inicial={produto.data} />
}
