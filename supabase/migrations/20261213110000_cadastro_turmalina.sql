-- Turmalina na lista de pedras naturais (pedido do Gustavo, 09/12/2026: "temos aqui"). Só entra se ainda não existir ativa.
insert into public.cadastro_cores (nome, sigla, pedra, grupo, hex, ordem)
select 'Turmalina', 'TU', true, 'Pedra natural', '#C76B8A',
       coalesce((select max(x.ordem) from public.cadastro_cores x where x.pedra), 0) + 1
 where not exists (select 1 from public.cadastro_cores x
                    where x.ativo and public.cadastro_sem_acento(x.nome) = public.cadastro_sem_acento('Turmalina'))
   and not exists (select 1 from public.cadastro_cores x where x.ativo and x.sigla = 'TU');
