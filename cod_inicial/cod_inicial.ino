#include <LiquidCrystal.h>

// Ordem: (RS, E, D4, D5, D6, D7)
const int PIN_RS = 19;
const int PIN_E  = 23;
const int PIN_D4 = 18;
const int PIN_D5 = 5;
const int PIN_D6 = 27;
const int PIN_D7 = 26;

LiquidCrystal lcd(PIN_RS, PIN_E, PIN_D4, PIN_D5, PIN_D6, PIN_D7);

unsigned long ultimoLog = 0;
int contador = 0;

void setup() {
  Serial.begin(115200);
  delay(500);

  Serial.println("=== DEBUG ESP32 + LCD ===");
  Serial.printf("Pinos configurados -> RS:%d E:%d D4:%d D5:%d D6:%d D7:%d\n",
                PIN_RS, PIN_E, PIN_D4, PIN_D5, PIN_D6, PIN_D7);

  lcd.begin(16, 2);
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print("OLA");

  Serial.println("lcd.begin(16,2) e lcd.print(\"OLA\") executados.");
}

void loop() {
  if (millis() - ultimoLog >= 1000) {
    ultimoLog = millis();
    contador++;

    lcd.setCursor(0, 1);
    lcd.print("T:");
    lcd.print(contador);
    lcd.print("s   ");

    Serial.printf("Loop ativo | contador=%d | uptime=%lu ms\n", contador, millis());
  }
}