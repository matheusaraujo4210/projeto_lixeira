-- Fluxo de comandos de sinalização do painel para os dispositivos.
-- Pode ser executado no SQL Editor depois da migração base.

create table if not exists public.comandos (
  id uuid primary key default gen_random_uuid(),
  coletor_id uuid not null references public.coletores(id) on delete restrict,
  dispositivo_id uuid not null references public.dispositivos(id) on delete restrict,
  comando text not null check (comando in ('acionar', 'silenciar')),
  parametros jsonb not null default '{}'::jsonb check (jsonb_typeof(parametros) = 'object'),
  status text not null default 'pendente'
    check (status in ('pendente', 'executado', 'falhou', 'expirado', 'cancelado')),
  retorno text check (retorno is null or length(retorno) <= 240),
  criada_por uuid references public.perfis(id) on delete set null,
  criado_em timestamptz not null default now(),
  expira_em timestamptz not null default (now() + interval '2 minutes'),
  respondido_em timestamptz,
  constraint comandos_expiracao_posterior check (expira_em > criado_em)
);

create index if not exists comandos_dispositivo_pendentes_idx
  on public.comandos (dispositivo_id, criado_em)
  where status = 'pendente';
create index if not exists comandos_coletor_data_idx
  on public.comandos (coletor_id, criado_em desc);

create table if not exists public.eventos (
  id uuid primary key default gen_random_uuid(),
  dispositivo_id uuid not null references public.dispositivos(id) on delete restrict,
  coletor_id uuid references public.coletores(id) on delete set null,
  tipo text not null check (tipo in (
    'sensor_obstruido', 'sensor_normal', 'botao_coleta', 'wifi_reconectado',
    'reinicio', 'atuador_acionado', 'atuador_falhou'
  )),
  sequencia bigint not null check (sequencia >= 0),
  dados jsonb not null default '{}'::jsonb check (jsonb_typeof(dados) = 'object'),
  recebido_em timestamptz not null default now(),
  constraint eventos_dispositivo_tipo_sequencia_unicos unique (dispositivo_id, tipo, sequencia)
);
create index if not exists eventos_dispositivo_data_idx on public.eventos (dispositivo_id, recebido_em desc);
create index if not exists eventos_coletor_data_idx on public.eventos (coletor_id, recebido_em desc);

alter table public.tarefas_coleta
  add column if not exists percentual_inicio numeric(5,2)
  check (percentual_inicio is null or percentual_inicio between 0 and 100);

create or replace function public.marcar_etapa_tarefa()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_percentual_inicio numeric(5,2);
  v_percentual_atual numeric(5,2);
  v_recebido_em timestamptz;
begin
  if new.status = old.status then
    return new;
  end if;

  if old.status = 'pendente' and new.status = 'em_andamento' then
    select l.percentual, l.recebido_em into v_percentual_atual, v_recebido_em
    from public.leituras l
    where l.coletor_id = new.coletor_id and l.qualidade = 'valida' and l.percentual is not null
    order by l.recebido_em desc
    limit 1;
    if v_percentual_atual is null then
      raise exception 'Não é possível iniciar a coleta sem uma leitura válida do nível.';
    end if;
    new.percentual_inicio := v_percentual_atual;
    new.iniciada_em := now();
    new.iniciada_por := (select auth.uid());
  elsif old.status = 'em_andamento' and new.status = 'concluida' then
    v_percentual_inicio := old.percentual_inicio;
    if v_percentual_inicio is null then
      select l.percentual into v_percentual_inicio
      from public.leituras l
      where l.coletor_id = new.coletor_id
        and l.qualidade = 'valida'
        and l.percentual is not null
        and l.recebido_em <= coalesce(old.iniciada_em, old.criada_em)
      order by l.recebido_em desc
      limit 1;
    end if;
    select l.percentual, l.recebido_em into v_percentual_atual, v_recebido_em
    from public.leituras l
    where l.coletor_id = new.coletor_id
      and l.qualidade = 'valida'
      and l.percentual is not null
      and l.recebido_em > old.iniciada_em
    order by l.recebido_em desc
    limit 1;
    if v_percentual_inicio is null or v_percentual_atual is null then
      raise exception 'Envie uma nova leitura válida depois de iniciar a coleta antes de concluí-la.';
    end if;
    if v_percentual_atual >= v_percentual_inicio then
      raise exception 'O nível ainda não caiu desde o início da coleta.';
    end if;
    new.concluida_em := now();
    new.concluida_por := (select auth.uid());
  else
    raise exception 'Transição de coleta inválida.';
  end if;
  return new;
end;
$$;

create or replace function public.solicitar_comando_sinalizacao(
  p_coletor_id uuid,
  p_comando text,
  p_duracao_s integer default 5
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dispositivo_id uuid;
  v_comando_id uuid;
  v_parametros jsonb;
begin
  if not public.usuario_ativo() then
    raise exception 'Usuário inativo ou sem sessão.';
  end if;

  if p_comando not in ('acionar', 'silenciar') then
    raise exception 'Comando de sinalização inválido.';
  end if;

  if p_comando = 'acionar' and (p_duracao_s is null or p_duracao_s < 1 or p_duracao_s > 30) then
    raise exception 'A duração do sinal deve ser entre 1 e 30 segundos.';
  end if;

  select c.dispositivo_id into v_dispositivo_id
  from public.coletores c
  join public.dispositivos d on d.id = c.dispositivo_id and d.ativo
  where c.id = p_coletor_id and c.ativo;

  if v_dispositivo_id is null then
    raise exception 'Coletor sem dispositivo ativo associado.';
  end if;

  v_parametros := case
    when p_comando = 'acionar' then jsonb_build_object('duracao_s', p_duracao_s)
    else '{}'::jsonb
  end;

  insert into public.comandos (coletor_id, dispositivo_id, comando, parametros, criada_por)
  values (p_coletor_id, v_dispositivo_id, p_comando, v_parametros, (select auth.uid()))
  returning id into v_comando_id;

  return v_comando_id;
end;
$$;

revoke all on function public.solicitar_comando_sinalizacao(uuid, text, integer) from public;
grant execute on function public.solicitar_comando_sinalizacao(uuid, text, integer) to authenticated;

create or replace function public.cancelar_comando_sinalizacao(p_comando_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.usuario_ativo() then
    raise exception 'Usuário inativo ou sem sessão.';
  end if;

  update public.comandos
  set status = 'cancelado', retorno = 'Cancelado pelo usuário.', respondido_em = now()
  where id = p_comando_id and status = 'pendente' and expira_em > now();

  if not found then
    raise exception 'Comando não está pendente ou já expirou.';
  end if;
end;
$$;

revoke all on function public.cancelar_comando_sinalizacao(uuid) from public;
grant execute on function public.cancelar_comando_sinalizacao(uuid) to authenticated;

create or replace function public.expirar_comandos_sinalizacao(p_coletor_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quantidade integer;
begin
  if not public.usuario_ativo() then
    raise exception 'Usuário inativo ou sem sessão.';
  end if;

  update public.comandos
  set status = 'expirado', retorno = 'Prazo de execução expirou.', respondido_em = now()
  where status = 'pendente'
    and expira_em <= now()
    and (p_coletor_id is null or coletor_id = p_coletor_id);
  get diagnostics v_quantidade = row_count;
  return v_quantidade;
end;
$$;

revoke all on function public.expirar_comandos_sinalizacao(uuid) from public;
grant execute on function public.expirar_comandos_sinalizacao(uuid) to authenticated;

alter table public.comandos enable row level security;
alter table public.eventos enable row level security;
drop policy if exists "usuarios ativos consultam comandos" on public.comandos;
create policy "usuarios ativos consultam comandos"
on public.comandos for select to authenticated
using (public.usuario_ativo());

grant select on public.comandos to authenticated;
grant all on public.comandos to service_role;
drop policy if exists "usuarios ativos consultam eventos" on public.eventos;
create policy "usuarios ativos consultam eventos"
on public.eventos for select to authenticated
using (public.usuario_ativo());
grant select on public.eventos to authenticated;
grant all on public.eventos to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comandos'
  ) then
    alter publication supabase_realtime add table public.comandos;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'eventos'
  ) then
    alter publication supabase_realtime add table public.eventos;
  end if;
exception when undefined_object then
  -- Realtime pode não estar habilitado neste projeto; o app também atualiza por consulta.
  null;
end;
$$;
