create extension if not exists pgcrypto with schema extensions;

create type public.perfil_acesso as enum ('operador', 'gestor', 'administrador');
create type public.qualidade_leitura as enum ('valida', 'invalida', 'obstruida');
create type public.estado_alerta as enum ('aberto', 'resolvido');
create type public.estado_tarefa as enum ('pendente', 'em_andamento', 'concluida');

create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '',
  perfil public.perfil_acesso not null default 'operador',
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

create or replace function public.criar_perfil_novo_usuario()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.perfis (id, nome)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''));
  return new;
end;
$$;

create trigger criar_perfil_apos_cadastro
after insert on auth.users
for each row execute function public.criar_perfil_novo_usuario();

insert into public.perfis (id, nome)
select u.id, coalesce(u.raw_user_meta_data ->> 'nome', '')
from auth.users u
on conflict (id) do nothing;

create table public.dispositivos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  chave_hash text not null,
  ativo boolean not null default true,
  ultima_comunicacao_em timestamptz,
  criado_em timestamptz not null default now()
);

create table public.coletores (
  id uuid primary key default gen_random_uuid(),
  codigo text not null unique,
  nome text not null,
  unidade text not null default '',
  setor text not null default '',
  referencia text not null default '',
  dispositivo_id uuid references public.dispositivos(id) on delete set null,
  sensor_codigo text not null,
  altura_util_cm numeric(7,2) not null default 120,
  limite_atencao_pct numeric(5,2) not null default 75,
  limite_coleta_pct numeric(5,2) not null default 90,
  prazo_offline_segundos integer not null default 900,
  versao_configuracao integer not null default 1,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint coletores_altura_positiva check (altura_util_cm > 0),
  constraint coletores_limites_validos check (
    limite_atencao_pct >= 0 and limite_atencao_pct < limite_coleta_pct and limite_coleta_pct <= 100
  ),
  constraint coletores_prazo_valido check (prazo_offline_segundos > 0),
  constraint coletores_identificacao_obrigatoria check (
    length(trim(codigo)) > 0 and length(trim(nome)) > 0 and length(trim(sensor_codigo)) > 0
  ),
  constraint coletores_sensor_unico unique (dispositivo_id, sensor_codigo)
);

create table public.leituras (
  id uuid primary key default gen_random_uuid(),
  coletor_id uuid not null references public.coletores(id) on delete restrict,
  dispositivo_id uuid not null references public.dispositivos(id) on delete restrict,
  sequencia bigint not null,
  distancia_cm numeric(7,2),
  percentual numeric(5,2),
  qualidade public.qualidade_leitura not null default 'valida',
  detalhes_falha text,
  recebido_em timestamptz not null default now(),
  constraint leituras_percentual_valido check (percentual is null or percentual between 0 and 100),
  constraint leituras_distancia_valida check (distancia_cm is null or distancia_cm >= 0),
  constraint leituras_identificador_unico unique (dispositivo_id, coletor_id, sequencia)
);

create index leituras_coletor_data_idx on public.leituras (coletor_id, recebido_em desc);

create table public.alertas (
  id uuid primary key default gen_random_uuid(),
  coletor_id uuid not null references public.coletores(id) on delete restrict,
  tipo text not null check (tipo in ('nivel_atencao', 'nivel_coleta', 'sensor')),
  status public.estado_alerta not null default 'aberto',
  aberto_em timestamptz not null default now(),
  resolvido_em timestamptz,
  ultima_leitura_id uuid references public.leituras(id) on delete set null
);

create unique index alertas_abertos_unicos_idx
  on public.alertas (coletor_id, tipo) where status = 'aberto';
create index alertas_data_idx on public.alertas (aberto_em desc);

create table public.tarefas_coleta (
  id uuid primary key default gen_random_uuid(),
  coletor_id uuid not null references public.coletores(id) on delete restrict,
  status public.estado_tarefa not null default 'pendente',
  responsavel text,
  criada_por uuid references public.perfis(id) on delete set null,
  iniciada_por uuid references public.perfis(id) on delete set null,
  concluida_por uuid references public.perfis(id) on delete set null,
  criada_em timestamptz not null default now(),
  iniciada_em timestamptz,
  concluida_em timestamptz,
  observacao text
);

create unique index tarefa_ativa_por_coletor_idx
  on public.tarefas_coleta (coletor_id)
  where status in ('pendente', 'em_andamento');

create or replace function public.marcar_etapa_tarefa()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = old.status then
    return new;
  end if;

  if old.status = 'pendente' and new.status = 'em_andamento' then
    new.iniciada_em := now();
    new.iniciada_por := (select auth.uid());
  elsif old.status = 'em_andamento' and new.status = 'concluida' then
    new.concluida_em := now();
    new.concluida_por := (select auth.uid());
  else
    raise exception 'Transição de coleta inválida.';
  end if;
  return new;
end;
$$;

create trigger tarefa_registra_etapa
before update on public.tarefas_coleta
for each row execute function public.marcar_etapa_tarefa();

create or replace function public.atualizar_configuracao_coletor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.atualizado_em := now();
  if row(new.altura_util_cm, new.limite_atencao_pct, new.limite_coleta_pct)
     is distinct from row(old.altura_util_cm, old.limite_atencao_pct, old.limite_coleta_pct) then
    new.versao_configuracao := old.versao_configuracao + 1;
  end if;
  return new;
end;
$$;

create trigger coletores_configuracao_versao
before update on public.coletores
for each row execute function public.atualizar_configuracao_coletor();

create or replace function public.registrar_alerta_de_leitura()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_coletor public.coletores%rowtype;
  v_tipo text;
begin
  update public.dispositivos
  set ultima_comunicacao_em = new.recebido_em
  where id = new.dispositivo_id;

  select * into v_coletor from public.coletores where id = new.coletor_id;
  if new.qualidade <> 'valida' then
    v_tipo := 'sensor';
  elsif new.percentual >= v_coletor.limite_coleta_pct then
    v_tipo := 'nivel_coleta';
  elsif new.percentual >= v_coletor.limite_atencao_pct then
    v_tipo := 'nivel_atencao';
  else
    v_tipo := null;
  end if;

  update public.alertas
  set status = 'resolvido', resolvido_em = new.recebido_em
  where coletor_id = new.coletor_id
    and status = 'aberto'
    and (v_tipo is null or tipo <> v_tipo);

  if v_tipo is not null then
    insert into public.alertas (coletor_id, tipo, ultima_leitura_id)
    values (new.coletor_id, v_tipo, new.id)
    on conflict (coletor_id, tipo) where status = 'aberto'
    do update set ultima_leitura_id = excluded.ultima_leitura_id;
  end if;
  return new;
end;
$$;

create trigger leitura_atualiza_estado_e_alerta
after insert on public.leituras
for each row execute function public.registrar_alerta_de_leitura();

create or replace view public.estado_atual_coletores
with (security_invoker = true)
as
select
  c.id,
  c.codigo,
  c.nome,
  c.unidade,
  c.setor,
  c.referencia,
  c.altura_util_cm,
  c.limite_atencao_pct,
  c.limite_coleta_pct,
  c.versao_configuracao,
  c.prazo_offline_segundos,
  l.percentual as percentual_atual,
  l.distancia_cm,
  l.qualidade,
  l.recebido_em as atualizado_em,
  case
    when l.recebido_em is null or l.recebido_em < now() - make_interval(secs => c.prazo_offline_segundos) then 'offline'
    when l.qualidade = 'invalida' then 'falha'
    when l.qualidade = 'obstruida' then 'obstruido'
    when l.percentual >= c.limite_coleta_pct then 'cheio'
    when l.percentual >= c.limite_atencao_pct then 'atencao'
    else 'normal'
  end as estado
from public.coletores c
left join lateral (
  select le.percentual, le.distancia_cm, le.qualidade, le.recebido_em
  from public.leituras le
  where le.coletor_id = c.id
  order by le.recebido_em desc
  limit 1
) l on true
where c.ativo;

create or replace function public.usuario_ativo()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis p where p.id = (select auth.uid()) and p.ativo
  );
$$;

create or replace function public.usuario_gestor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.perfis p
    where p.id = (select auth.uid()) and p.ativo and p.perfil in ('gestor', 'administrador')
  );
$$;

create or replace function public.cadastrar_coletor(
  p_codigo text,
  p_nome text,
  p_codigo_dispositivo text,
  p_sensor_codigo text,
  p_unidade text,
  p_setor text,
  p_referencia text,
  p_altura_util_cm numeric,
  p_limite_atencao_pct numeric,
  p_limite_coleta_pct numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dispositivo_id uuid;
  v_coletor_id uuid;
begin
  if not public.usuario_gestor() then
    raise exception 'Apenas gestores podem cadastrar coletores.';
  end if;

  if p_codigo_dispositivo is not null then
    select d.id into v_dispositivo_id
    from public.dispositivos d
    where d.codigo = p_codigo_dispositivo and d.ativo;
    if v_dispositivo_id is null then
      raise exception 'O dispositivo informado não está cadastrado.';
    end if;
  end if;

  insert into public.coletores (
    codigo, nome, dispositivo_id, sensor_codigo, unidade, setor, referencia,
    altura_util_cm, limite_atencao_pct, limite_coleta_pct
  ) values (
    p_codigo, p_nome, v_dispositivo_id, p_sensor_codigo, coalesce(p_unidade, ''),
    coalesce(p_setor, ''), coalesce(p_referencia, ''), p_altura_util_cm,
    p_limite_atencao_pct, p_limite_coleta_pct
  ) returning id into v_coletor_id;

  return v_coletor_id;
end;
$$;

revoke all on function public.cadastrar_coletor(text, text, text, text, text, text, text, numeric, numeric, numeric) from public;
grant execute on function public.cadastrar_coletor(text, text, text, text, text, text, text, numeric, numeric, numeric) to authenticated;

alter table public.perfis enable row level security;
alter table public.dispositivos enable row level security;
alter table public.coletores enable row level security;
alter table public.leituras enable row level security;
alter table public.alertas enable row level security;
alter table public.tarefas_coleta enable row level security;

create policy "usuarios ativos consultam o proprio perfil"
on public.perfis for select to authenticated
using (id = (select auth.uid()) and ativo);

create policy "usuarios ativos consultam nomes da equipe"
on public.perfis for select to authenticated
using (public.usuario_ativo() and ativo);

create policy "usuarios ativos consultam coletores"
on public.coletores for select to authenticated
using (public.usuario_ativo());

create policy "gestores ajustam coletores"
on public.coletores for update to authenticated
using (public.usuario_gestor()) with check (public.usuario_gestor());

create policy "usuarios ativos consultam leituras"
on public.leituras for select to authenticated
using (public.usuario_ativo());

create policy "usuarios ativos consultam alertas"
on public.alertas for select to authenticated
using (public.usuario_ativo());

create policy "usuarios ativos consultam tarefas"
on public.tarefas_coleta for select to authenticated
using (public.usuario_ativo());

create policy "usuarios ativos abrem tarefas"
on public.tarefas_coleta for insert to authenticated
with check (public.usuario_ativo() and (criada_por is null or criada_por = (select auth.uid())));

create policy "usuarios ativos atualizam tarefas"
on public.tarefas_coleta for update to authenticated
using (public.usuario_ativo()) with check (public.usuario_ativo());

grant usage on schema public to authenticated;
grant select on public.perfis, public.estado_atual_coletores, public.leituras, public.alertas, public.tarefas_coleta to authenticated;
grant select, update on public.perfis to service_role;
grant select on public.coletores to authenticated;
grant update (altura_util_cm, limite_atencao_pct, limite_coleta_pct) on public.coletores to authenticated;
grant insert (coletor_id, responsavel, criada_por) on public.tarefas_coleta to authenticated;
grant update (status) on public.tarefas_coleta to authenticated;
grant all on public.dispositivos, public.coletores to service_role;
grant all on public.leituras, public.alertas to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'leituras'
  ) then
    alter publication supabase_realtime add table public.leituras;
  end if;
end;
$$;
