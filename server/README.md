# API Railway - E5 Resíduos

API HTTP independente para receber medições dos dispositivos e consultar a configuração dos sensores. Ela usa o Supabase como banco e pode ser implantada como serviço próprio no Railway.

## Variáveis de ambiente

Copie `.env.example` para `.env` dentro desta pasta e preencha:

- `SUPABASE_URL`: Project URL do Supabase.
- `SUPABASE_SERVICE_ROLE_KEY`: chave secreta de serviço do Supabase. No Railway, cadastre-a em Variables; nunca a coloque no app nem no firmware.
- `PORT`: opcional localmente; Railway fornece essa variável automaticamente.

## Banco Supabase

Execute uma vez no SQL Editor a migração base [202611240001_base_monitoramento.sql](../supabase/migrations/202611240001_base_monitoramento.sql). Depois, execute a migração incremental [202611290001_comandos_sinalizacao.sql](../supabase/migrations/202611290001_comandos_sinalizacao.sql), que adiciona eventos, comandos e validação da conclusão de coleta. Se a migração base já foi aplicada, não a execute novamente: aplique somente a incremental.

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
- `POST /api/eventos` - persiste eventos autenticados da placa, como obstrução, reconexão e confirmação local de coleta.
- `GET /api/dispositivos/configuracao?device_id=CODIGO&sensor=SENSOR` - retorna os parâmetros do sensor; requer `x-device-token`.
- `GET /api/comandos/pendentes?device_id=CODIGO` - retorna os comandos ativos associados ao dispositivo e marca como expirados os que passaram do prazo.
- `POST /api/comandos/{id}/confirmacao` - recebe `executado` ou `falhou` do dispositivo; uma confirmação repetida idêntica é idempotente.

A autenticação do dispositivo é feita pela chave individual em `x-device-token`; a API conversa com o Supabase usando a chave de serviço guardada no ambiente do Railway.

### Contrato de comandos para o firmware

O aplicativo cria comandos autorizados usando a função `solicitar_comando_sinalizacao`. Cada comando expira após dois minutos. O dispositivo deve consultar a fila periodicamente, validar o coletor/sensor, executar com duração limitada e confirmar o resultado. `acionar` usa `parametros.duracao_s` (1 a 30 segundos); `silenciar` usa parâmetros vazios.

Consulta:

```http
GET /api/comandos/pendentes?device_id=E5-RESIDUOS
x-device-token: CHAVE_ALEATORIA_DA_PLACA
```

Resposta:

```json
{
  "comandos": [
    {
      "id": "UUID_DO_COMANDO",
      "coletor_id": "UUID_DO_COLETOR",
      "coletor_codigo": "C-01",
      "sensor": "sensor_1",
      "comando": "acionar",
      "parametros": { "duracao_s": 5 },
      "criado_em": "2026-11-29T12:00:00Z",
      "expira_em": "2026-11-29T12:02:00Z"
    }
  ]
}
```

Confirmação:

```http
POST /api/comandos/UUID_DO_COMANDO/confirmacao
Content-Type: application/json
x-device-token: CHAVE_ALEATORIA_DA_PLACA
```

```json
{
  "device_id": "E5-RESIDUOS",
  "status": "executado",
  "retorno": "Sinal ativado por 5 segundos."
}
```

Use `status: "falhou"` e explique a falha em `retorno` quando a placa não conseguir executar. HTTP `204` confirma o registro; `409` indica comando cancelado, expirado ou já concluído com outro resultado. O comando enviado pelo app fica pendente até a placa buscar e confirmar; sem firmware compatível, ele não produz saída física.

### Eventos do dispositivo

`POST /api/eventos` aceita `device_id`, um `tipo` documentado na migração, `sequencia` não negativa, `sensor` opcional e `dados` como objeto JSON. A combinação dispositivo, tipo e sequência evita duplicação. Eventos persistidos em `public.eventos` são visíveis para usuários autenticados ativos.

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
