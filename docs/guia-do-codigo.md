# Guia simples do projeto

## Abrir no computador

No terminal do Antigravity, entre na pasta do projeto e rode:

```bash
npx expo start --web
```

O Expo abre a versão web no navegador. Também é possível rodar `npx expo start` e apertar `w` no terminal. O servidor precisa ficar aberto enquanto você usa o app. Não é necessário que outra pessoa abra o aplicativo por você.

## Onde ficam as partes principais

- `entrada.ts`: ponto inicial. Registra o aplicativo no Expo.
- `Aplicativo.ts`: carrega a aplicação principal.
- `src/Aplicativo.tsx`: decide se mostra o login ou as telas após entrar na conta.
- `src/navegacao/NavegadorAplicativo.tsx`: organiza as abas Painel, Lixeiras, Coletas e Perfil.
- `src/telas/TelasLixeiras.tsx`: conteúdo e botões dessas quatro telas.
- `src/componentes/ComponentesComuns.tsx`: elementos visuais reutilizados, como botões, cartões e campos.
- `src/servicos/dadosLixeiras.ts`: lê e grava lixeiras e solicitações no Supabase.
- `src/servicos/supabase.ts`: conecta o aplicativo ao projeto Supabase usando as variáveis de ambiente.
- `supabase/migrations/`: instruções SQL que criam e configuram as tabelas e permissões do banco.
- `src/tema.ts` e `src/estilos.ts`: cores e estilos compartilhados.

## Como os dados percorrem o aplicativo

1. A tela chama uma função em `src/servicos/dadosLixeiras.ts`.
2. Essa função usa a conexão criada em `src/servicos/supabase.ts`.
3. O Supabase aplica as permissões de `supabase/migrations/` e lê ou grava os dados.
4. A tela recebe o resultado e mostra os cartões atualizados.

As tabelas da simulação são `lixeiras_simuladas` e `solicitacoes_coleta_simuladas`. As políticas deixam todas as contas autenticadas verem as lixeiras e solicitações. Cada conta só pode editar o nível, alterar os dados ou excluir lixeiras que cadastrou. Qualquer conta pode solicitar uma coleta para uma lixeira compartilhada. O Perfil filtra e mostra somente as lixeiras daquela conta e as solicitações feitas por ela.

## Comandos úteis

```bash
npx expo start --web  # iniciar no navegador
npx expo lint         # procurar problemas de estilo e código
npx tsc --noEmit      # verificar os tipos do TypeScript
```

Na tela, `useState` guarda valores temporários, como o formulário aberto. `carregar` busca os dados atuais. `salvarLixeira`, `solicitarColeta` e `atualizarStatusSolicitacao` são nomes diretos das ações que gravam no banco. `await` espera uma operação terminar; `try/catch` mostra um erro quando ela falha. Os tipos `Lixeira` e `SolicitacaoColeta` descrevem os campos guardados.
