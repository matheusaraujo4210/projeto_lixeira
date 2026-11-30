# Integração do hardware

O contrato HTTP abaixo é independente do modelo da placa. O protótipo atual está planejado como Arduino Uno + ESP-01 (chip ESP8266) com firmware ESP-AT. O sketch ainda não implementa o polling de comandos nem a confirmação física; este documento define o contrato que deverá seguir.

## Limite desta etapa

A placa publica medições pela rede Wi-Fi. A função de ingestão não devolve conteúdo de aplicação: uma leitura aceita recebe HTTP 204 sem corpo. As telas do app não enviam acionamentos de LEDs, buzzer ou outros atuadores.

A edição da altura útil e dos limites fica no banco com uma versão crescente. O dispositivo deve consultar os parâmetros ao iniciar, ao reconectar e periodicamente, guardando a última versão aplicada. Até o firmware consultar e interpretar essa rota, salvar o valor no app não altera fisicamente o sensor.

## Credencial por dispositivo

Gere uma chave aleatória própria para cada placa. Guarde a chave sem hash apenas no firmware durante a etapa de protótipo. O banco armazena o SHA-256 da chave e a função compara o hash recebido. Nunca use a chave publicável do Supabase como chave do dispositivo e nunca distribua a chave de serviço do Supabase.

Cadastre a placa no SQL Editor substituindo os dois valores:

```sql
insert into public.dispositivos (codigo, chave_hash)
values (
  'CODIGO_DA_PLACA',
  encode(extensions.digest(convert_to('CHAVE_ALEATORIA_DA_PLACA', 'UTF8'), 'sha256'), 'hex')
);
```

Cadastre um coletor por sensor, usando o mesmo código de dispositivo e um código de sensor estável, por exemplo `sensor_1`. A altura é medida em centímetros entre o sensor e o fundo interno:

```sql
insert into public.coletores (
  codigo, nome, dispositivo_id, sensor_codigo, altura_util_cm
)
select
  'CODIGO_DO_COLETOR',
  'NOME_DO_COLETOR',
  id,
  'sensor_1',
  120
from public.dispositivos
where codigo = 'CODIGO_DA_PLACA';
```

Os nomes acima são campos para substituir, não registros de exemplo para inserir no sistema.

## Enviar uma leitura

Rota:

```text
POST https://<dominio-railway>/api/leituras
x-device-token: <chave aleatória da placa>
content-type: application/json
```

Payload com percentual calculado no firmware:

```json
{
  "device_id": "CODIGO_DA_PLACA",
  "tipo": "leitura",
  "sensor": "sensor_1",
  "valor": 42.5,
  "unidade": "%",
  "sequencia": 101,
  "qualidade": "valida"
}
```

Ou envie a distância do sensor até a superfície do material, em centímetros, e o servidor calculará o percentual usando a altura cadastrada:

```json
{
  "device_id": "CODIGO_DA_PLACA",
  "tipo": "leitura",
  "sensor": "sensor_1",
  "valor": 69,
  "unidade": "cm",
  "sequencia": 102,
  "qualidade": "valida"
}
```

A sequência deve avançar por sensor e continuar após reconexão ou reinicialização. A combinação dispositivo, coletor e sequência é única; uma repetição é ignorada para evitar inserir a mesma leitura duas vezes. A hora oficial é atribuída pelo banco no recebimento.

Para uma leitura sem medida válida, envie `qualidade` como `invalida` ou `obstruida`, mantendo `device_id`, `tipo`, `sensor`, `unidade` e `sequencia`. `valor` pode ser `null`. A leitura fica registrada sem percentual e pode abrir alerta de falha.

Respostas HTTP da ingestão:

| Código | Significado |
| --- | --- |
| 204 | Leitura aceita ou sequência já recebida; corpo vazio |
| 400 | Mensagem fora do contrato |
| 401 | Chave ausente ou não reconhecida |
| 404 | Dispositivo ou sensor ainda não cadastrado |
| 422 | Medida fora da faixa possível |
| 500 | Falha ao persistir |

## Consultar configuração do coletor

Rota consultada pela própria placa:

```text
GET https://<dominio-railway>/api/dispositivos/configuracao?device_id=<codigo>&sensor=<sensor>
x-device-token: <chave aleatória da placa>
```

A resposta contém o código do coletor, código do sensor, versão, altura útil e limites. O firmware deverá aplicar somente uma versão mais nova e usar os valores locais seguros se a consulta falhar.

## Eventos do dispositivo

```text
POST https://<dominio-railway>/api/eventos
x-device-token: <chave aleatória da placa>
content-type: application/json
```

Payload:

```json
{
  "device_id": "E5-RESIDUOS",
  "sensor": "sensor_1",
  "tipo": "sensor_obstruido",
  "sequencia": 103,
  "dados": { "detalhe": "Sem eco válido" }
}
```

Tipos aceitos: `sensor_obstruido`, `sensor_normal`, `botao_coleta`, `wifi_reconectado`, `reinicio`, `atuador_acionado` e `atuador_falhou`. `sensor` é opcional para eventos gerais da placa. Envie sequência monotônica por tipo para que reenvios sejam idempotentes.

## Receber comandos de sinalização

O app grava o comando na tabela `comandos`. O dispositivo deve consultar a fila por HTTPS, usando o token próprio da placa:

```text
GET https://<dominio-railway>/api/comandos/pendentes?device_id=<codigo>
x-device-token: <chave aleatória da placa>
```

A resposta é `{ "comandos": [...] }`. Cada item identifica `id`, `coletor_codigo`, `sensor`, `comando` e `parametros`. Os comandos disponíveis são `acionar` (com `duracao_s` de 1 a 30 segundos) e `silenciar`. A validade é de dois minutos; comandos expirados deixam de ser entregues.

Após executar ou falhar, a placa envia:

```text
POST https://<dominio-railway>/api/comandos/<id>/confirmacao
x-device-token: <chave aleatória da placa>
content-type: application/json
```

```json
{
  "device_id": "E5-RESIDUOS",
  "status": "executado",
  "retorno": "Sinal ativado por 5 segundos."
}
```

Use `status` `falhou` quando não conseguir executar e descreva o motivo em `retorno`. O app exibe o status e o retorno. A API garante que a placa só consulte comandos do dispositivo autenticado.

## Estados e alertas

O app consulta a visão `estado_atual_coletores`. Um coletor sem leituras ou sem atualização dentro do prazo configurado aparece como offline, nunca como vazio. As leituras inválidas e obstruídas ficam sem percentual. O gatilho do banco mantém no máximo um alerta aberto do mesmo tipo por coletor e o resolve quando uma nova leitura indica que a condição deixou de existir.

O ciclo de calibração, filtragem de ruído e segurança elétrica continua no firmware e precisa acompanhar o circuito real. A leitura enviada deve ser filtrada a partir de várias amostras. O app recebe o valor enviado; não substitui a calibração física nem valida o protótipo.

