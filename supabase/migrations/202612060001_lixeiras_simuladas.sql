-- Modelo de lixeiras gerenciadas no aplicativo, sem dependência de hardware.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create or replace function public.sync_profile_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists sync_profile_email_after_auth on auth.users;
create trigger sync_profile_email_after_auth after insert or update on auth.users
for each row execute function public.sync_profile_email();

insert into public.profiles (id, email)
select id, email from auth.users where email is not null
on conflict (id) do update set email = excluded.email;

create table if not exists public.lixeiras (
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
create index if not exists lixeiras_responsavel_idx on public.lixeiras(responsavel_id);
create index if not exists lixeiras_responsavel_email_idx on public.lixeiras(lower(responsavel_email));

create or replace function public.definir_responsavel_lixeira()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.responsavel_id := (select auth.uid());
  select u.email into new.responsavel_email from auth.users u where u.id = (select auth.uid());
  if new.responsavel_email is null then raise exception 'Conta autenticada sem email.'; end if;
  return new;
end;
$$;
drop trigger if exists lixeiras_responsavel_autenticado on public.lixeiras;
create trigger lixeiras_responsavel_autenticado before insert or update on public.lixeiras
for each row execute function public.definir_responsavel_lixeira();

create table if not exists public.solicitacoes_coleta (
  id uuid primary key default gen_random_uuid(),
  lixeira_id uuid not null references public.lixeiras(id) on delete cascade,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'solicitada' check (status in ('solicitada','em_andamento','concluida','cancelada')),
  data_solicitacao timestamptz not null default now(),
  data_conclusao timestamptz
);
create index if not exists solicitacoes_usuario_data_idx on public.solicitacoes_coleta(usuario_id, data_solicitacao desc);

alter table public.profiles enable row level security;
alter table public.lixeiras enable row level security;
alter table public.solicitacoes_coleta enable row level security;
drop policy if exists "profile own read" on public.profiles;
create policy "profile own read" on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists "owner manages bins" on public.lixeiras;
create policy "owner manages bins" on public.lixeiras for all to authenticated
using (responsavel_id = (select auth.uid())) with check (responsavel_id = (select auth.uid()));
drop policy if exists "user reads own requests" on public.solicitacoes_coleta;
create policy "user reads own requests" on public.solicitacoes_coleta for select to authenticated
using (usuario_id = (select auth.uid()));
drop policy if exists "user creates own requests" on public.solicitacoes_coleta;
create policy "user creates own requests" on public.solicitacoes_coleta for insert to authenticated
with check (usuario_id = (select auth.uid()) and exists (
  select 1 from public.lixeiras l where l.id = lixeira_id and l.responsavel_id = (select auth.uid())
));
drop policy if exists "user updates own requests" on public.solicitacoes_coleta;
create policy "user updates own requests" on public.solicitacoes_coleta for update to authenticated
using (usuario_id = (select auth.uid())) with check (
  usuario_id = (select auth.uid()) and exists (
    select 1 from public.lixeiras l where l.id = lixeira_id and l.responsavel_id = (select auth.uid())
  )
);
grant select on public.profiles to authenticated;
grant select, insert, update, delete on public.lixeiras to authenticated;
grant select, insert, update on public.solicitacoes_coleta to authenticated;

create or replace function public.atualizar_lixeira_simulada(p_lixeira_id uuid, p_nivel integer)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_nivel < 0 or p_nivel > 100 then raise exception 'O nível deve estar entre 0 e 100.'; end if;
  update public.lixeiras set nivel_preenchimento = p_nivel, ultima_atualizacao = now(), updated_at = now()
  where id = p_lixeira_id and responsavel_id = (select auth.uid());
  if not found then raise exception 'Lixeira não encontrada ou sem autorização.'; end if;
end;
$$;
grant execute on function public.atualizar_lixeira_simulada(uuid, integer) to authenticated;
