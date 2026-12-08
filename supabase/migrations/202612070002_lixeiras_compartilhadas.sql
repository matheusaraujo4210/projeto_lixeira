-- Todas as contas autenticadas podem consultar as lixeiras e solicitações.
-- Cada conta continua podendo editar ou excluir apenas as próprias lixeiras.
create policy "simulation authenticated users read all bins"
  on public.lixeiras_simuladas for select to authenticated
  using (true);

create policy "simulation authenticated users read all requests"
  on public.solicitacoes_coleta_simuladas for select to authenticated
  using (true);

-- Qualquer conta pode pedir coleta para uma lixeira compartilhada.
create policy "simulation users request any bin"
  on public.solicitacoes_coleta_simuladas for insert to authenticated
  with check (
    usuario_id = (select auth.uid())
    and exists (
      select 1 from public.lixeiras_simuladas l
      where l.id = lixeira_id
    )
  );

-- Todas as contas podem atualizar o estado da coleta compartilhada.
-- As permissões de coluna abaixo impedem alterar quem pediu ou qual lixeira.
create policy "simulation users update shared request status"
  on public.solicitacoes_coleta_simuladas for update to authenticated
  using (true)
  with check (true);

revoke update on public.solicitacoes_coleta_simuladas from authenticated;
grant update (status, data_conclusao)
  on public.solicitacoes_coleta_simuladas to authenticated;
