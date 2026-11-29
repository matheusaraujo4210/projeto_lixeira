# E5 Resíduos

Aplicativo móvel para acompanhar coletores, leituras do ESP32, alertas, tarefas de coleta e parâmetros de calibração.

## Estrutura

```text
src/
  componentes/       Componentes compartilhados das telas
  navegacao/         Navegação entre login e áreas do aplicativo
  servicos/          Cliente Supabase e consultas usadas pelas telas
  telas/             Login, visão geral, detalhe, alertas, coletas, histórico e configurações
  tema.ts            Cores e estados visuais
  estilos.ts         Estilos compartilhados
supabase/
  functions/         Entrada de leituras e consulta de parâmetros do dispositivo
  migrations/        Estrutura e regras do banco
server/              API Node.js independente para implantação no Railway
docs/
  integracao-hardware.md
```

## Conectar o aplicativo ao Supabase

1. Crie um projeto Supabase e copie o endereço e a chave publicável.
2. Copie `.env.example` para `.env.local` e preencha:
   - `EXPO_PUBLIC_SUPABASE_URL`
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
3. Aplique a migração `supabase/migrations/202611240001_base_monitoramento.sql` no SQL Editor do Supabase.
4. Para receber dados pelo Railway, configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` nas variáveis do serviço `server/`. Se preferir usar funções Supabase Edge em vez do Railway, implante `ingestao-leitura` e `configuracao-dispositivo` e configure nelas `SUPABASE_SERVICE_ROLE_KEY`.
5. Nunca coloque a chave de serviço no app nem no firmware.
6. Crie usuários pela autenticação do Supabase. Um perfil padrão de operador é criado junto com cada usuário. Para elevar alguém a gestor ou administrador, altere o perfil diretamente pelo painel seguro do banco.
7. Cadastre dispositivos no banco e, no app, use Configurações para cadastrar coletores vinculando o código do sensor ao dispositivo. O app não cria registros de exemplo. O segredo do dispositivo é provisionado no banco e nunca é exibido no app.

O aplicativo usa a chave publicável. A proteção dos dados vem das políticas RLS da migração. Se as credenciais locais não estiverem configuradas, o login informa que falta a conexão.

## Executar

```sh
pnpm install
pnpm start
```

## Fluxo de dados

ESP32 → Wi-Fi → API Railway ou função Edge Supabase → tabela `leituras` → alertas e visão atual → aplicativo.

O ESP32 envia apenas as leituras. A API responde com status HTTP e nenhum corpo quando a ingestão é aceita (204). A tela de configuração salva uma nova versão dos parâmetros no banco. Quando o firmware estiver pronto, ele poderá consultar a rota de configuração no seu intervalo de sincronização para obter a altura útil e os limites. O app não envia comandos de atuação nem controla LED ou buzzer.

A altura útil cadastrada é a distância entre o sensor e o fundo interno do coletor. Se o firmware enviar distância em centímetros, o serviço converte a distância sensor-superfície para percentual de preenchimento. Se já enviar percentual, o valor é persistido diretamente.

Veja o contrato de integração em [docs/integracao-hardware.md](docs/integracao-hardware.md).

## API no Railway

O servidor para os ESP32 está na pasta `server/`. No Railway, use `server` como Root Directory, configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` nas variáveis do serviço e use `npm start` como Start Command. Consulte [server/README.md](server/README.md) para rotas e exemplos. O SQL completo para criar tabelas e políticas está em `supabase/migrations/202611240001_base_monitoramento.sql`.

