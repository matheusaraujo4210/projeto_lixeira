# Configuração do Supabase para a simulação

1. Configure `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` em `.env.local`.
2. No SQL Editor do projeto Supabase, execute uma vez `supabase/migrations/202612070001_simulacao_computador.sql`.
3. Crie ou use uma conta em Supabase Auth.
4. Reinicie o Expo depois de alterar variáveis de ambiente.

A migração cria tabelas separadas para a simulação (`lixeiras_simuladas` e `solicitacoes_coleta_simuladas`) e ativa RLS para cada conta. Ela preserva a estrutura antiga do protótipo de hardware. A chave `service_role` não deve ser usada no navegador.
