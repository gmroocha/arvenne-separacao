-- Rascunho do cadastro de produtos (/cadastro): "Rascunho" guarda o que a pessoa já preencheu, sem exigir nada, para continuar depois.
-- Fica numa tabela própria, com o formulário inteiro em JSON: não mexe em `cadastro_salvar` nem afrouxa as travas de `cadastro_produtos`
-- (código único, nome e multiplicador obrigatórios), então o produto pronto, a fila da foto de IA e a Olist seguem iguais.
--  * `id` é o mesmo que o formulário gera para as fotos (`cadastro/<id>/` no bucket `referencias`): ao salvar o produto pronto com esse id, o
--    rascunho some sozinho (gatilho abaixo, na mesma transação).
--  * Quem vê e grava: quem fez e o gestor. Sem DELETE: descartar marca `excluido_em` e a RLS esconde.
--  * Rascunho não conta em `cadastro_resumo` (outra tabela) e não reserva o código: `cadastro_codigo_em_rascunho` só avisa de quem é.
create table public.cadastro_rascunhos (
  id            uuid primary key,
  dados         jsonb not null check (jsonb_typeof(dados) = 'object'),
  codigo        text,   -- cópias para a lista e a busca
  nome          text,
  criado_por    uuid references public.equipe(id) default public.membro_atual(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  excluido_em   timestamptz
);
create index cadastro_rascunhos_criado_por on public.cadastro_rascunhos (criado_por); -- índice simples: a chave estrangeira precisa de apoio (V48)
create index cadastro_rascunhos_codigo on public.cadastro_rascunhos (upper(codigo)) where excluido_em is null;

alter table public.cadastro_rascunhos enable row level security;
create policy dono_ou_gestor_le on public.cadastro_rascunhos for select to authenticated
  using (excluido_em is null and (criado_por = (select public.membro_atual()) or (select public.sou_gestor())));
create policy equipe_cria on public.cadastro_rascunhos for insert to authenticated
  with check ((select public.membro_atual()) is not null and criado_por = (select public.membro_atual()));
create policy dono_ou_gestor_edita on public.cadastro_rascunhos for update to authenticated
  using (criado_por = (select public.membro_atual()) or (select public.sou_gestor()))
  with check (criado_por = (select public.membro_atual()) or (select public.sou_gestor()));

revoke all on public.cadastro_rascunhos from public, anon, authenticated;
grant select, insert, update on public.cadastro_rascunhos to authenticated, service_role;
-- Sem DELETE: nada é apagado.

-- Grava (cria ou atualiza) o rascunho. security invoker: a RLS decide quem pode. Não troca o dono de um rascunho que já existe.
create or replace function public.cadastro_rascunho_salvar(p_id uuid, p_dados jsonb) returns void
language plpgsql security invoker set search_path = public, pg_temp as $$
declare
  v_eu uuid := public.membro_atual();
begin
  if v_eu is null then raise exception 'Só a equipe pode salvar rascunhos.'; end if;
  if p_id is null then raise exception 'Rascunho sem identificação.'; end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' then raise exception 'Rascunho em formato inválido.'; end if;
  if octet_length(p_dados::text) > 500000 then raise exception 'Rascunho grande demais.'; end if;
  if exists (select 1 from public.cadastro_produtos where id = p_id) then
    raise exception 'Este produto já foi salvo.';
  end if;
  insert into public.cadastro_rascunhos (id, dados, codigo, nome, criado_por)
  values (p_id, p_dados, nullif(upper(btrim(coalesce(p_dados ->> 'codigo', ''))), ''), nullif(btrim(coalesce(p_dados ->> 'nome', '')), ''), v_eu)
  on conflict (id) do update
    set dados = excluded.dados, codigo = excluded.codigo, nome = excluded.nome, atualizado_em = now();
end $$;
revoke all on function public.cadastro_rascunho_salvar(uuid, jsonb) from public, anon;
grant execute on function public.cadastro_rascunho_salvar(uuid, jsonb) to authenticated, service_role;

-- Descarta (só esconde). Quem fez ou o gestor. security definer: o UPDATE que marca `excluido_em` deixaria a linha fora da política de leitura
-- (que esconde as descartadas), e o Postgres recusa isso em security invoker; por isso a conferência de quem pode é feita aqui.
create or replace function public.cadastro_rascunho_descartar(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_eu uuid := public.membro_atual();
  v_n  int;
begin
  if v_eu is null then raise exception 'Só a equipe pode descartar rascunhos.'; end if;
  update public.cadastro_rascunhos set excluido_em = now(), atualizado_em = now()
   where id = p_id and excluido_em is null and (criado_por = v_eu or public.sou_gestor());
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'Rascunho não encontrado.'; end if;
end $$;
revoke all on function public.cadastro_rascunho_descartar(uuid) from public, anon;
grant execute on function public.cadastro_rascunho_descartar(uuid) to authenticated, service_role;

-- O produto pronto foi salvo com o id do rascunho: o rascunho some (security definer: quem salva o produto pode não ser o dono do rascunho).
create or replace function public.tg_cadastro_rascunho_some() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.cadastro_rascunhos set excluido_em = now(), atualizado_em = now() where id = new.id and excluido_em is null;
  return null;
end $$;
revoke all on function public.tg_cadastro_rascunho_some() from public, anon, authenticated;
create trigger cadastro_rascunho_some after insert on public.cadastro_produtos
  for each row execute function public.tg_cadastro_rascunho_some();

-- Aviso "Este código está no rascunho de Fulana": devolve só o nome de quem tem um rascunho com esse código (outro que não `p_ignorar`).
-- security definer porque a funcionária não vê o rascunho dos outros; não devolve mais nada.
create or replace function public.cadastro_codigo_em_rascunho(p_codigo text, p_ignorar uuid default null) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select e.nome
    from public.cadastro_rascunhos r
    join public.equipe e on e.id = r.criado_por
   where public.membro_atual() is not null
     and r.excluido_em is null
     and upper(r.codigo) = upper(btrim(coalesce(p_codigo, '')))
     and btrim(coalesce(p_codigo, '')) <> ''
     and r.id is distinct from p_ignorar
   order by r.atualizado_em desc
   limit 1
$$;
revoke all on function public.cadastro_codigo_em_rascunho(text, uuid) from public, anon;
grant execute on function public.cadastro_codigo_em_rascunho(text, uuid) to authenticated, service_role;
