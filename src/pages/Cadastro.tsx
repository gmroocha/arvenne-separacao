import ListaCadastros from "@/components/cadastro/ListaCadastros"

// /cadastro: a lista dos produtos cadastrados. "Cadastrar produto" leva a /cadastro/novo; tocar num produto abre /cadastro/:id.
// Toda a equipe usa; quem cadastrou edita até aprovar, e o gestor sempre (peça de outra pessoa abre só para ver).
export default function Cadastro() {
  return <ListaCadastros />
}
