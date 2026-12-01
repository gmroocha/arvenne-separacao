import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { useDesfazerSoma } from "@/lib/api"
import type { ParteSomada } from "@/lib/tipos"

type Props = { parte: ParteSomada | null; aoFechar: () => void }

// Confirmação de "Desfazer soma": o pedido somado volta a ser um pedido separado, com as peças e o que foi feito nelas.
export default function DesfazerSoma({ parte, aoFechar }: Props) {
  const desfazer = useDesfazerSoma()
  return (
    <Dialog open={parte !== null} onOpenChange={(a) => !a && aoFechar()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{parte ? `Desfazer a soma do pedido ${parte.numero}?` : ""}</DialogTitle>
          <DialogDescription>
            {parte
              ? `O pedido ${parte.numero} volta a ser um pedido separado, com as ${parte.qtd_pecas} ${parte.qtd_pecas === 1 ? "peça" : "peças"} e o que já foi feito nelas. Os dois voltam para a etapa da peça mais atrasada de cada um. A nota fiscal e o frete do principal, se já feitos, são desfeitos: as peças dele mudam.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={aoFechar}>
            Voltar
          </Button>
          <Button
            disabled={desfazer.isPending}
            onClick={() => {
              if (parte) desfazer.mutate({ pedido: parte.id }, { onSuccess: aoFechar })
            }}
          >
            Desfazer soma
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
