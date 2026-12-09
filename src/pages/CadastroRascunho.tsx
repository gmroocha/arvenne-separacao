import { useNavigate, useParams } from "react-router"
import FormularioCadastro from "@/components/cadastro/FormularioCadastro"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useRascunhoAberto } from "@/lib/cadastro"

// /cadastro/rascunho/:id: continua um rascunho do cadastro de onde parou (o formulário abre com o que estava preenchido, fotos incluídas).
export default function CadastroRascunho() {
  const { id } = useParams()
  const navegar = useNavigate()
  const rascunho = useRascunhoAberto(id ?? null)
  if (rascunho.isLoading) return <div className="flex justify-center py-10"><Spinner className="size-6" /></div>
  if (rascunho.isError || !rascunho.data)
    return (
      <Alert variant="destructive">
        <AlertDescription className="flex flex-col items-start gap-2">
          <p>Não consegui abrir este rascunho: {rascunho.error?.message ?? "tente de novo"}</p>
          <Button variant="outline" size="toque" onClick={() => navegar("/cadastro")}>Voltar para a lista</Button>
        </AlertDescription>
      </Alert>
    )
  return <FormularioCadastro key={id} rascunho={rascunho.data} />
}
