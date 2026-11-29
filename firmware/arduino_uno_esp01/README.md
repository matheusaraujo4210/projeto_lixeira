# Arduino Uno + ESP-01 (ESP-AT) + HC-SR04

Sketch inicial para enviar distância em centímetros ao servidor Railway em `POST /api/leituras`. O exemplo assume sensor ultrassônico HC-SR04. Se seu sensor for outro, altere `measureDistance()` no arquivo `.ino`.

## 1. Antes de ligar

- O ESP-01 trabalha em **3,3 V** e os pinos não são tolerantes a 5 V. Não alimente o ESP-01 pelo pino 3,3 V do Uno: ele não fornece corrente suficiente. Use uma fonte/regulador 3,3 V estável capaz de fornecer pelo menos 500 mA, com GND comum.
- Uno D3 (TX) para ESP RX precisa de conversor de nível ou divisor resistivo. ESP TX para Uno D2 (RX) pode ser ligado diretamente.
- ESP-01: VCC e CH_PD/EN em 3,3 V; GND em GND. Deixe GPIO0 e GPIO2 em nível alto para inicialização normal. Não conecte o HC-SR04 ao ESP-01.
- HC-SR04: VCC em 5 V, GND comum, TRIG em Uno D7, ECHO em Uno D6.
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

## TLS e segurança

O ESP-AT oferece TLS, mas este sketch usa `AT+CIPSSLCCONF=0,0,0,0`: os dados são cifrados, porém o módulo **não valida o certificado do servidor**. Isso serve apenas para protótipo em rede controlada. Não use a chave do dispositivo nem dados reais até configurar validação de certificado CA compatível com a versão do ESP-AT instalada. A configuração para validação depende do firmware e dos certificados/cadeia do domínio Railway; não há um certificado universal que possa ser embutido sem conhecer esse domínio.

## Diagnóstico rápido

- `ESP sem resposta`: confira GND comum, alimentação, TX/RX cruzados, baud e firmware ESP-AT.
- Não conecta ao Wi-Fi: use rede 2,4 GHz e confira SSID/senha.
- HTTP 401: `DEVICE_TOKEN` não corresponde ao hash cadastrado ou dispositivo inativo.
- HTTP 404: `DEVICE_ID` ou `SENSOR_CODE` não está cadastrado/associado.
- HTTP 400/422: confira payload, sequência e faixa/distância do sensor.
- Sem eco: confira pinos e posicionamento do HC-SR04; teste longe de superfícies inclinadas ou absorventes.
