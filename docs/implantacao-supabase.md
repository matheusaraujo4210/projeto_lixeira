# Configuração do Supabase para lixeiras simuladas

1. No Supabase Dashboard, abra **SQL Editor**, cole e execute o conteúdo de `supabase/migrations/202612060001_lixeiras_simuladas.sql`.
2. Em **Authentication → URL Configuration → Redirect URLs**, permita `e5residuos://redefinir-senha`.
3. Confirme o envio de emails em **Authentication → Providers → Email**. O usuário deve confirmar o email quando a confirmação estiver habilitada.
4. Crie/edite o `.env.local` na raiz com a URL do projeto e a chave publicável (publishable/anon):

```env
EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-key>
```

Use somente a chave publicável no aplicativo. Nunca coloque `service_role` no app ou em variáveis `EXPO_PUBLIC_*`.

Após alterar a configuração nativa `scheme`, gere um novo development build ou reinstale o app para registrar o deep link. No Expo Go, a recuperação via esquema próprio pode exigir um build de desenvolvimento.

As tabelas novas são `profiles`, `lixeiras` e `solicitacoes_coleta`. O perfil sincroniza o email do Supabase Auth; cada lixeira pertence à conta autenticada e as políticas RLS limitam acesso à própria conta. Os dados de nível são simulados e atualizados manualmente pela ação de +25%.
