# E5 Resíduos

Aplicativo para acompanhar coletores, leituras do dispositivo, alertas, tarefas de coleta, parâmetros e comandos de sinalização.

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
3. Aplique a migração base `supabase/migrations/202611240001_base_monitoramento.sql` uma vez no SQL Editor do Supabase.
4. Para comandos físicos, eventos e validação da queda do nível ao concluir uma coleta, aplique também `supabase/migrations/202611290001_comandos_sinalizacao.sql`. Se a migração base já foi aplicada, **não a execute novamente**; execute somente esta migração incremental.
5. Para receber dados pelo Railway, configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` nas variáveis do serviço `server/`. Se preferir usar funções Supabase Edge em vez do Railway, implante `ingestao-leitura` e `configuracao-dispositivo` e configure nelas `SUPABASE_SERVICE_ROLE_KEY`.
6. Nunca coloque a chave de serviço no app nem no firmware.
7. Crie usuários pela autenticação do Supabase. Um perfil padrão de operador é criado junto com cada usuário. Para elevar alguém a gestor ou administrador, altere o perfil diretamente pelo painel seguro do banco.
8. Cadastre dispositivos no banco e, no app, use Configurações para cadastrar coletores vinculando o código do sensor ao dispositivo. O app não cria registros de exemplo. O segredo do dispositivo é provisionado no banco e nunca é exibido no app.

O aplicativo usa a chave publicável. A proteção dos dados vem das políticas RLS da migração. Se as credenciais locais não estiverem configuradas, o login informa que falta a conexão.

## Executar

```sh
pnpm install
pnpm start
```

## Fluxo de dados

Arduino Uno + ESP-01/ESP8266 → Wi-Fi → API Railway → leituras/eventos/comandos no Supabase → aplicativo.

O servidor recebe leituras e eventos, e oferece rotas autenticadas para o dispositivo consultar configurações e comandos pendentes e confirmar a execução. O app enfileira comandos `acionar` e `silenciar`, mostrando seu estado e a resposta. Essas ações só terão efeito físico quando o firmware consultar a fila e acionar os componentes reais.

A altura útil cadastrada é a distância entre o sensor e o fundo interno do coletor. Se o firmware enviar distância em centímetros, o serviço converte a distância sensor-superfície para percentual de preenchimento. Se já enviar percentual, o valor é persistido diretamente.

Veja o contrato de integração em [docs/integracao-hardware.md](docs/integracao-hardware.md) e o estado atual do protótipo Uno + ESP-01 em [firmware/arduino_uno_esp01/README.md](firmware/arduino_uno_esp01/README.md).

## API no Railway

O servidor para os ESP32 está na pasta `server/`. No Railway, use `server` como Root Directory, configure `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` nas variáveis do serviço e use `npm start` como Start Command. Consulte [server/README.md](server/README.md) para rotas e exemplos. O SQL completo para criar tabelas e políticas está em `supabase/migrations/202611240001_base_monitoramento.sql`.

