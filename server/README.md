# API Railway - E5 Resíduos

API HTTP independente para receber medições dos dispositivos e consultar a configuração dos sensores. Ela usa o Supabase como banco e pode ser implantada como serviço próprio no Railway.

## Variáveis de ambiente

Copie `.env.example` para `.env` dentro desta pasta e preencha:

- `SUPABASE_URL`: Project URL do Supabase.
- `SUPABASE_SERVICE_ROLE_KEY`: chave secreta de serviço do Supabase. No Railway, cadastre-a em Variables; nunca a coloque no app nem no firmware.
- `PORT`: opcional localmente; Railway fornece essa variável automaticamente.

## Banco Supabase

Execute no SQL Editor do projeto a migração [../supabase/migrations/202611240001_base_monitoramento.sql](../supabase/migrations/202611240001_base_monitoramento.sql). Ela cria todas as tabelas, relacionamentos, índices, gatilhos e políticas de acesso. Não é necessário criar tabelas manualmente além dessa migração.

Cadastre cada dispositivo e cada coletor seguindo [../docs/integracao-hardware.md](../docs/integracao-hardware.md). A chave de cada placa é armazenada no banco como hash SHA-256. Há um sketch para Arduino Uno + ESP-01 em [../firmware/arduino_uno_esp01/](../firmware/arduino_uno_esp01/).

## Rodar localmente

```sh
cd server
npm start
```

## Rodar testes automatizados

Os testes iniciam a API e um Supabase simulado em portas locais. Eles não precisam de `.env`, internet ou credenciais reais:

```sh
cd server
npm test
```

## Implantar no Railway

Crie um serviço apontando para esta pasta `server/` (Root Directory) e defina `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` nas variáveis do serviço. O comando de inicialização é `npm start`; não há etapa de build nem dependências externas. O Railway injeta `PORT`.

## Rotas

- `GET /health` - verificação de saúde do serviço.
- `POST /api/leituras` - recebe uma leitura da placa; requer `x-device-token` e retorna `204` quando aceita ou duplicada.
- `GET /api/dispositivos/configuracao?device_id=CODIGO&sensor=SENSOR` - retorna os parâmetros do sensor; requer `x-device-token`.

A autenticação do dispositivo é feita pela chave individual em `x-device-token`; a API conversa com o Supabase usando a chave de serviço guardada no ambiente do Railway.

### Exemplo de envio

```http
POST /api/leituras
Content-Type: application/json
x-device-token: CHAVE_ALEATORIA_DA_PLACA
```

```json
{
  "device_id": "CODIGO_DA_PLACA",
  "tipo": "leitura",
  "sensor": "sensor_1",
  "valor": 42.5,
  "unidade": "%",
  "sequencia": 1,
  "qualidade": "valida"
}
```

Para o firmware, use o domínio público atribuído ao serviço Railway e acrescente `/api/leituras` ou `/api/dispositivos/configuracao`. A chave de serviço do Supabase nunca é enviada pelo ESP32.
