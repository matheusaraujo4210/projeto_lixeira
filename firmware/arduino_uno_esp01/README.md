# Arduino Uno + ESP-01/ESP8266 (ESP-AT) + HC-SR04

Sketch inicial para enviar distância em centímetros ao servidor Railway em `POST /api/leituras`. O exemplo assume sensor ultrassônico HC-SR04. Se seu sensor for outro, altere `measureDistance()` no arquivo `.ino`.

## 1. Antes de ligar

- O ESP-01 trabalha em **3,3 V** e os pinos não são tolerantes a 5 V. Não alimente o ESP-01 pelo pino 3,3 V do Uno: ele não fornece corrente suficiente. Use uma fonte/regulador 3,3 V estável capaz de fornecer pelo menos 500 mA, com GND comum.
- Uno D3 (TX) para ESP RX precisa de conversor de nível ou divisor resistivo. ESP TX para Uno D2 (RX) pode ser ligado diretamente.
- ESP-01: VCC e CH_PD/EN em 3,3 V; GND em GND. Deixe GPIO0 e GPIO2 em nível alto para inicialização normal. Não conecte o HC-SR04 ao ESP-01.
- HC-SR04: VCC em 5 V, GND comum, TRIG em Uno D9, ECHO em Uno D10.
- Este sketch requer firmware **ESP-AT** instalado no ESP-01 e UART configurada para **9600 baud**. Se o seu módulo estiver com firmware diferente, comandos AT poderão não funcionar.

## 2. Configurar o sketch

Abra `monitoramento_uno_esp01.ino` no Arduino IDE e preencha:

- `WIFI_SSID` e `WIFI_PASSWORD` com sua rede Wi-Fi de 2,4 GHz;
- `API_HOST` somente com o domínio Railway, sem `https://` e sem barra final;
- `DEVICE_ID` com o `codigo` cadastrado em `public.dispositivos`;
- `DEVICE_TOKEN` com a chave aleatória cuja SHA-256 foi gravada em `dispositivos.chave_hash`;
- `SENSOR_CODE` com o mesmo `sensor_codigo` associado ao coletor no banco.

O token é uma credencial secreta própria da placa. Não use `SUPABASE_SERVICE_ROLE_KEY` nem a chave pública do Supabase aqui. Como o token é compilado no firmware, mantenha o arquivo privado.

No Arduino IDE selecione **Arduino Uno**, a porta correta e carregue o sketch. Abra o Monitor Serial em **115200 baud**.

## 3. Preparar a UART do ESP-01

`SoftwareSerial` do Uno usa 9600 baud para receber as respostas AT. Muitos ESP-AT iniciam em 115200. Configure o módulo para 9600 usando um adaptador USB-TTL de **3,3 V** (ou use o Uno como ponte serial com divisor de nível no sentido Uno→ESP). No terminal serial, envie `AT+UART_DEF=9600,8,1,0,0` terminando em CRLF; depois teste `AT` e confirme resposta `OK` a 9600 baud. Não conecte sinal TX de 5 V diretamente ao ESP-01.

## 4. Executar e conferir

Ao reiniciar, o Uno conecta ao Wi-Fi e tenta enviar imediatamente uma leitura. Depois repete a cada 30 segundos. Saída esperada no Monitor Serial:

```text
E5 - Uno + ESP-01 iniciando
Wi-Fi conectado.
Distancia: 69.0 cm
Leitura aceita pelo servidor (HTTP 204).
```

O sketch persiste a sequência em um pequeno anel da EEPROM; uma leitura sem eco é enviada como `qualidade: invalida`. Verifique no app se a leitura apareceu e se o coletor está associado ao mesmo dispositivo e sensor.

## Estado do código de firmware

O sketch que está no repositório ainda é de teste local: usa TCP/HTTP para um endereço local na porta 3000. Ele não está pronto para enviar credenciais ao domínio público do Railway e não implementa leitura de dois sensores, filtragem de várias amostras, atuadores, polling de comandos ou confirmações. Não troque apenas o endereço local pelo domínio Railway: isso não converte HTTP em HTTPS.

O servidor e o app já têm o contrato de comandos preparado. Depois que o ESP‑AT e o TLS estiverem configurados, o firmware deverá consultar `GET /api/comandos/pendentes?device_id=...`, validar se o comando corresponde ao coletor/sensor e se ainda não expirou, executar a ação com duração segura e confirmar em `POST /api/comandos/{id}/confirmacao`. A resposta autenticada é limitada ao dispositivo pelo token.

O app considera um comando válido por dois minutos. `acionar` recebe `parametros.duracao_s` entre 1 e 30; `silenciar` vem sem parâmetros. As confirmações válidas são `executado` e `falhou`, com texto curto em `retorno`.

Para a conexão pública, o ESP‑01 precisa usar SSL e validar uma CA confiável. A instalação do certificado depende do firmware ESP‑AT presente no módulo; descubra a versão com `AT+GMR` antes de preparar esse passo. Não envie `x-device-token` por HTTP simples na internet.

## TLS e segurança

O ESP-AT pode oferecer TLS, mas a versão e a validação de certificado ainda precisam ser configuradas para este módulo antes da conexão Railway. O sketch local atual usa TCP sem TLS; limite esse uso à rede local de teste e não use nele uma chave real de dispositivo.

## Diagnóstico rápido

- `ESP sem resposta`: confira GND comum, alimentação, TX/RX cruzados, baud e firmware ESP-AT.
- Não conecta ao Wi-Fi: use rede 2,4 GHz e confira SSID/senha.
- HTTP 401: `DEVICE_TOKEN` não corresponde ao hash cadastrado ou dispositivo inativo.
- HTTP 404: `DEVICE_ID` ou `SENSOR_CODE` não está cadastrado/associado.
- HTTP 400/422: confira payload, sequência e faixa/distância do sensor.
- Sem eco: confira pinos e posicionamento do HC-SR04; teste longe de superfícies inclinadas ou absorventes.
