# E5 Resíduos — simulação web

Aplicativo para demonstrar no computador o cadastro e o gerenciamento de lixeiras e solicitações de coleta. Todo o monitoramento é manual e simulado; o projeto não precisa de Arduino, sensores ou serviço de hardware.

## Executar no computador

1. Abra esta pasta no Antigravity.
2. Instale as dependências com `npm install` se necessário.
3. Inicie a versão web com `npx expo start --web`.

O app também pode ser aberto no navegador pela opção web do Expo.

## Supabase

Configure `.env.local` com as credenciais públicas do projeto:

```env
EXPO_PUBLIC_SUPABASE_URL=https://seu-projeto.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sua-chave-publica
```

No Supabase, execute uma vez `supabase/migrations/202612070001_simulacao_computador.sql`. Ela cria `lixeiras_simuladas` e `solicitacoes_coleta_simuladas`, com regras RLS por usuário. As tabelas antigas relacionadas ao protótipo físico não são alteradas.

Crie ou use uma conta do Supabase Auth para entrar. Senhas são gerenciadas pelo Supabase Auth e não são armazenadas nas tabelas da simulação.

## O que pode ser demonstrado

- Criar uma conta, entrar, recuperar senha e sair.
- Cadastrar, consultar, editar e excluir lixeiras.
- Ajustar o nível de preenchimento em passos de 25%; o nível e a data de atualização são salvos.
- Criar solicitações, iniciar, concluir ou cancelar e consultar o histórico.
- Ver no painel a quantidade de lixeiras, níveis próximos da capacidade e solicitações.

As telas identificam os níveis como simulados. Todos os dados são persistidos no Supabase e separados por conta autenticada.
