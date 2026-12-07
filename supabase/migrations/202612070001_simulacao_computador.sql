-- Tabelas separadas da estrutura antiga de hardware; nenhuma tabela existente é alterada.
create table if not exists public.lixeiras_simuladas (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) > 0),
  endereco text not null check (length(trim(endereco)) > 0),
  ponto_referencia text,
  capacidade_litros integer not null check (capacidade_litros > 0),
  tipo_residuo text not null check (length(trim(tipo_residuo)) > 0),
  responsavel_id uuid not null references auth.users(id) on delete cascade,
  responsavel_email text not null,
  nivel_preenchimento integer not null default 0 check (nivel_preenchimento between 0 and 100),
  ultima_atualizacao timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists lixeiras_simuladas_responsavel_idx
  on public.lixeiras_simuladas(responsavel_id);

create table if not exists public.solicitacoes_coleta_simuladas (
  id uuid primary key default gen_random_uuid(),
  lixeira_id uuid not null references public.lixeiras_simuladas(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'solicitada'
    check (status in ('solicitada', 'em_andamento', 'concluida', 'cancelada')),
  data_solicitacao timestamptz not null default now(),
  data_conclusao timestamptz
);

create index if not exists solicitacoes_coleta_simuladas_usuario_data_idx
  on public.solicitacoes_coleta_simuladas(usuario_id, data_solicitacao desc);

alter table public.lixeiras_simuladas enable row level security;
alter table public.solicitacoes_coleta_simuladas enable row level security;

create policy "simulation owners manage bins"
  on public.lixeiras_simuladas for all to authenticated
  using (responsavel_id = (select auth.uid()))
  with check (responsavel_id = (select auth.uid()));

create policy "simulation users read requests"
  on public.solicitacoes_coleta_simuladas for select to authenticated
  using (usuario_id = (select auth.uid()));

create policy "simulation users create requests for own bins"
  on public.solicitacoes_coleta_simuladas for insert to authenticated
  with check (
    usuario_id = (select auth.uid())
    and exists (
      select 1 from public.lixeiras_simuladas l
      where l.id = lixeira_id and l.responsavel_id = (select auth.uid())
    )
  );

create policy "simulation users update own requests"
  on public.solicitacoes_coleta_simuladas for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (
    usuario_id = (select auth.uid())
    and exists (
      select 1 from public.lixeiras_simuladas l
      where l.id = lixeira_id and l.responsavel_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.lixeiras_simuladas to authenticated;
grant select, insert, update on public.solicitacoes_coleta_simuladas to authenticated;
