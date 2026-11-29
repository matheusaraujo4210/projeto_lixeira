#include <EEPROM.h>
#include <SoftwareSerial.h>

// E5 Residuos: Arduino Uno + ESP-01 (firmware ESP-AT) + HC-SR04 -> Servidor Local (HTTP)

// --------------------------- SETTINGS ---------------------------------
const char WIFI_SSID[] = "SEU_WIFI_2_4_GHZ";
const char WIFI_PASSWORD[] = "SENHA_DO_WIFI";
const char API_HOST[] = "192.168.5.18";
const uint16_t API_PORT = 3000;
const char DEVICE_ID[] = "placa-01";
const char DEVICE_TOKEN[] = "minha-chave-placa-01";
const char SENSOR_CODE[] = "sensor_1";

const byte ESP_RX_PIN = 2; // Uno RX <- ESP TX
const byte ESP_TX_PIN = 3; // Uno TX -> divider/level shifter -> ESP RX
const byte TRIG_PIN = 9;
const byte ECHO_PIN = 10;
const unsigned long SAMPLE_INTERVAL_MS = 30000UL;
const unsigned int MAX_DISTANCE_CM = 400;
const unsigned int MIN_DISTANCE_CM = 2;

SoftwareSerial esp(ESP_RX_PIN, ESP_TX_PIN);
unsigned long lastSampleMs = 0;

// --------------------------- SEQUENCE ---------------------------------
// Anel de sequência na EEPROM para manter o contador mesmo após quedas de energia.
const byte EEPROM_SLOTS = 32;
const int EEPROM_SLOT_SIZE = 5;

byte checksumSequence(uint32_t sequence) {
  byte sum = 0xA7;
  for (byte i = 0; i < 4; i++) sum ^= (byte)(sequence >> (i * 8));
  return sum;
}

bool readSequenceRecord(byte slot, uint32_t &sequence) {
  int address = slot * EEPROM_SLOT_SIZE;
  EEPROM.get(address, sequence);
  byte storedChecksum = EEPROM.read(address + 4);
  return storedChecksum == checksumSequence(sequence);
}

uint32_t nextSequence() {
  int newestSlot = -1;
  uint32_t newest = 0;
  for (byte slot = 0; slot < EEPROM_SLOTS; slot++) {
    uint32_t value;
    if (readSequenceRecord(slot, value) && (newestSlot < 0 || value > newest)) {
      newest = value;
      newestSlot = slot;
    }
  }

  uint32_t next = newest + 1;
  byte targetSlot = newestSlot < 0 ? 0 : (byte)((newestSlot + 1) % EEPROM_SLOTS);
  int address = targetSlot * EEPROM_SLOT_SIZE;
  EEPROM.update(address + 4, 0);
  EEPROM.put(address, next);
  EEPROM.update(address + 4, checksumSequence(next));
  return next;
}

// --------------------------- ESP AT -----------------------------------
void clearEspInput() {
  while (esp.available()) esp.read();
}

bool waitFor(const char *expected, unsigned long timeoutMs, char *capture = NULL, size_t captureSize = 0) {
  unsigned long started = millis();
  size_t used = 0;
  if (capture && captureSize) capture[0] = '\0';
  while (millis() - started < timeoutMs) {
    while (esp.available()) {
      char c = (char)esp.read();
      if (capture && used + 1 < captureSize) {
        capture[used++] = c;
        capture[used] = '\0';
      }
      if (capture && strstr(capture, expected)) return true;
      if (!capture && c == expected[0]) {
        static char tail[32];
        size_t n = 0;
        tail[n++] = c;
        tail[n] = '\0';
        while (n + 1 < sizeof(tail) && esp.available()) {
          tail[n++] = (char)esp.read();
          tail[n] = '\0';
          if (strstr(tail, expected)) return true;
          if (tail[n - 1] == '\n') break;
        }
        if (strstr(tail, expected)) return true;
      }
    }
  }
  return false;
}

bool atCommand(const char *command, const char *expected, unsigned long timeoutMs = 5000UL) {
  clearEspInput();
  esp.print(command);
  esp.print("\r\n");
  char response[200];
  bool ok = waitFor(expected, timeoutMs, response, sizeof(response));
  if (!ok) {
    Serial.print(F("ESP sem resposta para: "));
    Serial.println(command);
    if (response[0]) Serial.println(response);
  }
  return ok;
}

bool connectWifi() {
  if (!atCommand("AT", "OK")) return false;
  atCommand("ATE0", "OK");
  if (!atCommand("AT+CWMODE=1", "OK")) return false;
  atCommand("AT+CIPMUX=0", "OK");

  char command[160];
  snprintf(command, sizeof(command), "AT+CWJAP=\"%s\",\"%s\"", WIFI_SSID, WIFI_PASSWORD);
  if (!atCommand(command, "OK", 25000UL)) return false;
  Serial.println(F("Wi-Fi conectado."));
  return true;
}

bool sendHttpPost(const char *body, unsigned int bodyLength) {
  char command[140];
  snprintf(command, sizeof(command), "AT+CIPSTART=\"TCP\",\"%s\",%u", API_HOST, API_PORT);
  if (!atCommand(command, "OK", 15000UL)) return false;

  char request[520];
  int requestLength = snprintf(request, sizeof(request),
    "POST /api/leituras HTTP/1.1\r\n"
    "Host: %s:%u\r\n"
    "Connection: close\r\n"
    "Content-Type: application/json\r\n"
    "x-device-token: %s\r\n"
    "Content-Length: %u\r\n\r\n"
    "%s",
    API_HOST, API_PORT, DEVICE_TOKEN, bodyLength, body);

  if (requestLength <= 0 || requestLength >= (int)sizeof(request)) {
    Serial.println(F("Requisicao excedeu o buffer."));
    atCommand("AT+CIPCLOSE", "OK", 3000UL);
    return false;
  }

  snprintf(command, sizeof(command), "AT+CIPSEND=%d", requestLength);
  clearEspInput();
  esp.print(command);
  esp.print("\r\n");
  char response[200];
  if (!waitFor(">", 10000UL, response, sizeof(response))) {
    Serial.println(F("ESP nao liberou envio TCP."));
    atCommand("AT+CIPCLOSE", "OK", 3000UL);
    return false;
  }

  esp.write((const uint8_t *)request, requestLength);

  unsigned long started = millis();
  char result[420];
  size_t used = 0;
  result[0] = '\0';
  while (millis() - started < 10000UL && used + 1 < sizeof(result)) {
    while (esp.available() && used + 1 < sizeof(result)) {
      result[used++] = (char)esp.read();
      result[used] = '\0';
    }
    if (strstr(result, "CLOSED")) break;
  }
  atCommand("AT+CIPCLOSE", "OK", 2000UL);

  if (strstr(result, "HTTP/1.1 204") || strstr(result, "HTTP/1.0 204") ||
      strstr(result, "HTTP/1.1 200") || strstr(result, "HTTP/1.1 201")) {
    Serial.println(F("Leitura enviada com sucesso ao servidor local."));
    return true;
  }

  Serial.println(F("Falha ou resposta HTTP inesperada:"));
  Serial.println(result);
  return false;
}

// --------------------------- SENSOR -----------------------------------
bool measureDistance(float &distanceCm) {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(3);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);

  unsigned long duration = pulseIn(ECHO_PIN, HIGH, 30000UL);
  if (duration == 0) return false;
  distanceCm = duration / 58.0f;
  return distanceCm >= MIN_DISTANCE_CM && distanceCm <= MAX_DISTANCE_CM;
}

void takeAndSendReading() {
  float distanceCm = 0;
  bool valid = measureDistance(distanceCm);
  uint32_t sequence = nextSequence();

  char body[240];
  int bodyLength;
  if (valid) {
    bodyLength = snprintf(body, sizeof(body),
      "{\"device_id\":\"%s\",\"tipo\":\"leitura\",\"sensor\":\"%s\",\"valor\":%.1f,\"unidade\":\"cm\",\"sequencia\":%lu,\"qualidade\":\"valida\"}",
      DEVICE_ID, SENSOR_CODE, distanceCm, (unsigned long)sequence);
    Serial.print(F("Distancia: "));
    Serial.print(distanceCm, 1);
    Serial.println(F(" cm"));
  } else {
    bodyLength = snprintf(body, sizeof(body),
      "{\"device_id\":\"%s\",\"tipo\":\"leitura\",\"sensor\":\"%s\",\"valor\":null,\"unidade\":\"cm\",\"sequencia\":%lu,\"qualidade\":\"invalida\"}",
      DEVICE_ID, SENSOR_CODE, (unsigned long)sequence);
    Serial.println(F("Leitura invalida/sem eco."));
  }

  if (bodyLength > 0 && bodyLength < (int)sizeof(body)) {
    sendHttpPost(body, (unsigned int)bodyLength);
  }
}

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);
  Serial.begin(115200);
  esp.begin(9600);
  delay(1000);
  Serial.println(F("E5 - Uno + ESP-01 -> Local iniciando"));

  if (!connectWifi()) {
    Serial.println(F("Nao conectou ao Wi-Fi. Confira SSID/senha e baud do ESP."));
    return;
  }

  takeAndSendReading();
  lastSampleMs = millis();
}

void loop() {
  if (millis() - lastSampleMs >= SAMPLE_INTERVAL_MS) {
    lastSampleMs = millis();
    if (!atCommand("AT+CWJAP?", "+CWJAP:", 3000UL)) connectWifi();
    takeAndSendReading();
  }
}