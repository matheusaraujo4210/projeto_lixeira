-- Permite ao servidor seguro promover o perfil do usuário administrador.
grant select, update on public.perfis to service_role;

-- A view estado_atual_coletores usa security_invoker e precisa deste acesso à tabela base.
grant select on public.coletores to authenticated;
