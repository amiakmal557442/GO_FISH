// ====================================================
// SMART FISH TANK - TAHAP 7 (SINKRON WEB DASHBOARD)
// INTEGRASI SELURUH SENSOR, AKTUATOR & FIREBASE / WEB
// ====================================================
// ESP32 + OLED + DS18B20 + HC-SR04 + TURBIDITY + SERVO
// + WiFi + Firebase Realtime Database + Local WebServer
//
// Serial Monitor : 115200 baud
//
// PERINTAH SERIAL MONITOR:
// K = Kalibrasi wadah pakan kosong
// P = Kalibrasi wadah pakan penuh
// T = Tes pemberian pakan
// X = Tutup servo
// R = Reset seluruh kalibrasi
// M = Tampilkan menu
//
// ECHO dan Turbidity menggunakan pembagi tegangan.
// Servo menggunakan sumber 5V eksternal dan GND bersama.
// Uji mekanisme servo tanpa pakan terlebih dahulu.
// ====================================================

#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <OneWire.h>
#include <DallasTemperature.h>
#include <ESP32Servo.h>
#include <Preferences.h>

// ====================================================
// KONFIGURASI WIFI & FIREBASE (SINKRON WEB DASHBOARD)
// ====================================================

const char* WIFI_SSID     = "Bang Bentar";
const char* WIFI_PASSWORD = "12345678";

const char* FIREBASE_URL        = "https://connect-esp32-to-database-default-rtdb.asia-southeast1.firebasedatabase.app";
const char* FIREBASE_AUTH_TOKEN = "AIzaSyBJ56CgfhMKdp9HY9V6o1YbYz7Qb8Q374E";

// Interval sinkronisasi ke Web Dashboard (ms)
const unsigned long INTERVAL_FIREBASE_UPLOAD  = 4000;
const unsigned long INTERVAL_FIREBASE_CONTROL = 2000;
const unsigned long INTERVAL_WIFI_RECONNECT   = 15000;

// Kapasitas penuh wadah pakan (gram) sesuai default Web Dashboard
const float KAPASITAS_WADAH_GRAM = 360.0f;

// ====================================================
// KONFIGURASI PIN
// ====================================================

#define SDA_PIN 21
#define SCL_PIN 22

#define TEMP_PIN 4

#define TRIG_PIN 18
#define ECHO_PIN 19

#define TURBIDITY_PIN 34

#define SERVO_PIN 13

// ====================================================
// KONFIGURASI OLED
// ====================================================

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 64

Adafruit_SSD1306 display(
  SCREEN_WIDTH,
  SCREEN_HEIGHT,
  &Wire,
  -1
);

// ====================================================
// INISIALISASI KOMPONEN
// ====================================================

OneWire oneWire(TEMP_PIN);
DallasTemperature sensors(&oneWire);

Servo servoPakan;
Preferences preferences;
WebServer localServer(80);

// ====================================================
// KONFIGURASI SERVO
// ====================================================

// Sesuaikan setelah menguji mekanisme wadah pakan
const int POSISI_TUTUP = 90;
const int POSISI_BUKA  = 120;

const unsigned long DURASI_PAKAN = 400;
const unsigned long JEDA_PAKAN   = 10000;

bool servoTerbuka       = false;
bool pernahMemberiPakan = false;

unsigned long waktuBukaServo  = 0;
unsigned long durasiBukaAktif = DURASI_PAKAN;

// ====================================================
// VARIABEL SUHU
// ====================================================

float suhu = -127;

bool suhuValid    = false;
bool menungguSuhu = false;

// ====================================================
// VARIABEL ULTRASONIK
// ====================================================

float jarak = -1;

float jarakKosong = 0;
float jarakPenuh  = 0;

int persenPakan = -1;

bool jarakValid     = false;
bool kalibrasiPakan = false;

float sampelJarak[5];

int indexJarak  = 0;
int jumlahJarak = 0;

// ====================================================
// VARIABEL TURBIDITY
// ====================================================

int nilaiADC = -1;

unsigned long totalADC = 0;

int jumlahADC = 0;

bool turbidityValid = false;

// Ambang referensi penelitian akuarium air tawar:
// 25 NTU.
//
// Nilai ADC harus dikalibrasi dengan standar NTU.
// Jangan memasukkan nilai ADC dari sensor lain.

const bool IZIN_KALIBRASI_NTU = false;

int adcJernih     = -1;
int adcBatas25NTU = -1;

// ====================================================
// VARIABEL SISTEM
// ====================================================

bool oledAktif   = false;
bool memoriAktif = false;

unsigned long lastTemp        = 0;
unsigned long lastUltra       = 0;
unsigned long lastTurbidity   = 0;
unsigned long lastOLED        = 0;
unsigned long lastSerial      = 0;
unsigned long lastFbUpload    = 0;
unsigned long lastFbControl   = 0;
unsigned long lastWifiCheck   = 0;

// ====================================================
// VARIABEL ANIMASI
// ====================================================

int fishX     = 25;
int direction = 1;

int bubbleX[] = {15, 38, 65, 90, 115};
int bubbleY[] = {40, 30, 35, 45, 32};

// ====================================================
// STATUS SUHU
// ====================================================

const char* statusSuhu() {

  if (!suhuValid) {
    return "ERROR";
  }

  if (suhu < 24.0) {
    return "DINGIN";
  }

  if (suhu <= 28.0) {
    return "NORMAL";
  }

  return "PANAS";
}

// ====================================================
// STATUS PAKAN
// ====================================================

const char* statusPakan() {

  if (!jarakValid) {
    return "ERROR";
  }

  if (!kalibrasiPakan) {
    return "BELUM KALIBRASI";
  }

  if (persenPakan <= 0) {
    return "KOSONG";
  }

  if (persenPakan <= 20) {
    return "HAMPIR HABIS";
  }

  if (persenPakan <= 50) {
    return "BERKURANG";
  }

  return "CUKUP";
}

// ====================================================
// STATUS TURBIDITY
// ====================================================

const char* statusAir() {

  if (!turbidityValid) {
    return "ERROR";
  }

  if (!IZIN_KALIBRASI_NTU ||
      adcJernih <= 0 ||
      adcBatas25NTU <= 0 ||
      adcJernih == adcBatas25NTU) {

    return "BELUM KALIBRASI";
  }

  bool airKeruh;

  if (adcBatas25NTU > adcJernih) {

    airKeruh = nilaiADC >= adcBatas25NTU;

  } else {

    airKeruh = nilaiADC <= adcBatas25NTU;
  }

  if (airKeruh) {
    return "CEK AIR";
  }

  return "DI BAWAH AMBANG";
}

// ====================================================
// KONVERSI TURBIDITY KE PERSEN UNTUK WEB DASHBOARD
// ====================================================

int persenKekeruhanWeb() {

  if (!turbidityValid || nilaiADC < 0) {
    return 0;
  }

  // Jika sudah dikalibrasi 2 titik (jernih & batas 25 NTU)
  if (IZIN_KALIBRASI_NTU &&
      adcJernih > 0 &&
      adcBatas25NTU > 0 &&
      adcJernih != adcBatas25NTU) {

    long pct = map(nilaiADC, adcJernih, adcBatas25NTU, 0, 25);
    return constrain((int)pct, 0, 100);
  }

  // Estimasi standar ADC 12-bit ESP32 (2950 = jernih 0%, 900 = sangat keruh 100%)
  long pct = map(constrain(nilaiADC, 900, 2950), 2950, 900, 0, 100);
  return constrain((int)pct, 0, 100);
}

// ====================================================
// MEMBACA SENSOR SUHU DS18B20
// ====================================================

void bacaSuhu() {

  unsigned long sekarang = millis();

  if (!menungguSuhu &&
      sekarang - lastTemp >= 2000) {

    sensors.requestTemperatures();

    lastTemp     = sekarang;
    menungguSuhu = true;
  }

  if (menungguSuhu &&
      sekarang - lastTemp >= 800) {

    suhu = sensors.getTempCByIndex(0);

    suhuValid = (
      suhu != DEVICE_DISCONNECTED_C &&
      suhu >= -55 &&
      suhu <= 125 &&
      suhu != 85.0 &&
      !isnan(suhu)
    );

    menungguSuhu = false;
  }
}

// ====================================================
// MEDIAN FILTER ULTRASONIK
// ====================================================

float medianJarak() {

  float data[5];

  for (int i = 0; i < 5; i++) {
    data[i] = sampelJarak[i];
  }

  for (int i = 0; i < 4; i++) {

    for (int j = i + 1; j < 5; j++) {

      if (data[i] > data[j]) {

        float temp = data[i];

        data[i] = data[j];
        data[j] = temp;
      }
    }
  }

  return data[2];
}

// ====================================================
// MEMBACA SENSOR ULTRASONIK
// ====================================================

void bacaUltrasonik() {

  if (millis() - lastUltra < 300) {
    return;
  }

  if (servoTerbuka) {
    return;
  }

  lastUltra = millis();

  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);

  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);

  digitalWrite(TRIG_PIN, LOW);

  unsigned long durasi = pulseIn(
    ECHO_PIN,
    HIGH,
    25000UL
  );

  float hasil = durasi * 0.0343 / 2.0;

  if (durasi == 0 ||
      hasil < 2 ||
      hasil > 400) {

    jarakValid  = false;
    jarak       = -1;
    persenPakan = -1;

    jumlahJarak = 0;
    indexJarak  = 0;

    return;
  }

  sampelJarak[indexJarak] = hasil;

  indexJarak = (indexJarak + 1) % 5;

  if (jumlahJarak < 5) {
    jumlahJarak++;
  }

  if (jumlahJarak < 5) {
    return;
  }

  jarak = medianJarak();

  jarakValid = true;

  kalibrasiPakan = (
    jarakPenuh >= 2 &&
    jarakKosong - jarakPenuh >= 1.0
  );

  if (kalibrasiPakan) {

    float persentase =
      ((jarakKosong - jarak) /
      (jarakKosong - jarakPenuh)) * 100.0;

    persenPakan = constrain(
      (int)roundf(persentase),
      0,
      100
    );

  } else {

    persenPakan = -1;
  }
}

// ====================================================
// MEMBACA SENSOR TURBIDITY
// ====================================================

void bacaTurbidity() {

  if (millis() - lastTurbidity < 20) {
    return;
  }

  lastTurbidity = millis();

  totalADC += analogRead(TURBIDITY_PIN);

  jumlahADC++;

  // Rata-rata 25 sampel
  if (jumlahADC >= 25) {

    nilaiADC = totalADC / jumlahADC;

    turbidityValid = (
      nilaiADC > 0 &&
      nilaiADC < 4095
    );

    totalADC  = 0;
    jumlahADC = 0;
  }
}

// ====================================================
// FUNGSI SERVO
// ====================================================

void tutupPakan() {

  if (servoPakan.attached()) {

    servoPakan.write(POSISI_TUTUP);
  }

  servoTerbuka = false;

  Serial.println("Perintah servo: TUTUP");
}

// ====================================================
// PEMBERIAN PAKAN (MANUAL SERIAL / WEB)
// ====================================================

void bukaServo(unsigned long durasiMs, const char* sumber) {

  if (!servoPakan.attached()) {

    Serial.println("Servo gagal diinisialisasi");

    return;
  }

  if (servoTerbuka) {

    Serial.println("Servo sedang terbuka");

    return;
  }

  durasiBukaAktif = constrain(durasiMs, 150UL, 10000UL);

  servoPakan.write(POSISI_BUKA);

  servoTerbuka       = true;
  pernahMemberiPakan = true;

  waktuBukaServo = millis();

  Serial.println("==========================");
  Serial.print("PEMBERIAN PAKAN: ");
  Serial.println(sumber);
  Serial.print("Perintah servo: BUKA (");
  Serial.print(durasiBukaAktif);
  Serial.println(" ms)");
  Serial.println("==========================");
}

void beriPakan() {

  if (pernahMemberiPakan &&
      millis() - waktuBukaServo < JEDA_PAKAN) {

    Serial.println("Tunggu 10 detik antartes");

    return;
  }

  bukaServo(DURASI_PAKAN, "TES SERIAL");
}

// ====================================================
// KONTROL SERVO TANPA DELAY PANJANG
// ====================================================

void kontrolServo() {

  if (servoTerbuka &&
      millis() - waktuBukaServo >= durasiBukaAktif) {

    tutupPakan();

    Serial.println("Siklus pemberian pakan selesai");
  }
}

// ====================================================
// CEK KESTABILAN ULTRASONIK
// ====================================================

bool jarakStabil() {

  if (!jarakValid || jumlahJarak < 5) {
    return false;
  }

  for (int i = 0; i < 5; i++) {

    if (fabsf(sampelJarak[i] - jarak) > 0.7) {
      return false;
    }
  }

  return true;
}

// ====================================================
// KALIBRASI WADAH KOSONG
// ====================================================

void kalibrasiKosong() {

  if (!jarakStabil()) {

    Serial.println("Jarak belum stabil");

    return;
  }

  if (!memoriAktif ||
      !preferences.putFloat("kosong", jarak)) {

    Serial.println("Gagal menyimpan kalibrasi");

    return;
  }

  jarakKosong = jarak;
  jarakPenuh  = 0;

  preferences.remove("penuh");

  kalibrasiPakan = false;
  persenPakan    = -1;

  Serial.println("Kalibrasi wadah kosong berhasil");

  Serial.print("Jarak kosong: ");
  Serial.print(jarakKosong, 2);
  Serial.println(" cm");

  Serial.println("Isi wadah lalu kirim P");
}

// ====================================================
// KALIBRASI WADAH PENUH
// ====================================================

void kalibrasiPenuh() {

  if (!jarakStabil()) {

    Serial.println("Jarak belum stabil");

    return;
  }

  if (jarakKosong - jarak < 1.0) {

    Serial.println("Kalibrasi tidak valid");
    Serial.println("Lakukan K terlebih dahulu");

    return;
  }

  if (!memoriAktif ||
      !preferences.putFloat("penuh", jarak)) {

    Serial.println("Gagal menyimpan kalibrasi");

    return;
  }

  jarakPenuh = jarak;

  kalibrasiPakan = true;

  Serial.println("Kalibrasi wadah penuh berhasil");

  Serial.print("Jarak penuh: ");
  Serial.print(jarakPenuh, 2);
  Serial.println(" cm");
}

// ====================================================
// KALIBRASI TURBIDITY
// ====================================================

void kalibrasiTurbidity(char perintah) {

  if (!IZIN_KALIBRASI_NTU) {

    Serial.println("Kalibrasi NTU belum diaktifkan");
    Serial.println("Gunakan sampel standar terukur");

    return;
  }

  if (!turbidityValid || !memoriAktif) {

    Serial.println("ADC atau memori tidak valid");

    return;
  }

  if (perintah == 'J') {

    if (preferences.putInt("jernih", nilaiADC)) {

      adcJernih     = nilaiADC;
      adcBatas25NTU = -1;

      preferences.remove("batas");

      Serial.print("ADC acuan jernih: ");
      Serial.println(adcJernih);
    }
  }

  if (perintah == 'B') {

    if (adcJernih <= 0 ||
        nilaiADC == adcJernih) {

      Serial.println("Acuan tidak valid");

      return;
    }

    if (preferences.putInt("batas", nilaiADC)) {

      adcBatas25NTU = nilaiADC;

      Serial.print("ADC acuan 25 NTU: ");
      Serial.println(adcBatas25NTU);
    }
  }
}

// ====================================================
// RESET KALIBRASI
// ====================================================

void resetKalibrasi() {

  if (memoriAktif && preferences.clear()) {

    jarakKosong = 0;
    jarakPenuh  = 0;

    persenPakan = -1;

    adcJernih     = -1;
    adcBatas25NTU = -1;

    kalibrasiPakan = false;

    Serial.println("Seluruh kalibrasi dihapus");

  } else {

    Serial.println("Gagal menghapus kalibrasi");
  }
}

// ====================================================
// MENU SERIAL MONITOR
// ====================================================

void tampilMenu() {

  Serial.println();
  Serial.println("================================");
  Serial.println("       SMART FISH TANK");
  Serial.println("================================");
  Serial.println("K = Kalibrasi wadah kosong");
  Serial.println("P = Kalibrasi wadah penuh");
  Serial.println("T = Tes pemberian pakan");
  Serial.println("X = Tutup servo");
  Serial.println("R = Reset kalibrasi");
  Serial.println("M = Tampilkan menu");
  Serial.println("================================");
}

// ====================================================
// MEMBACA PERINTAH SERIAL
// ====================================================

void bacaSerial() {

  if (!Serial.available()) {
    return;
  }

  char perintah = Serial.read();

  if (perintah >= 'a' && perintah <= 'z') {
    perintah -= 32;
  }

  if (perintah == '\n' ||
      perintah == '\r' ||
      perintah == ' ') {

    return;
  }

  if (servoTerbuka && perintah != 'X') {

    Serial.println("Tunggu servo menutup");

    return;
  }

  switch (perintah) {

    case 'K':
      kalibrasiKosong();
      break;

    case 'P':
      kalibrasiPenuh();
      break;

    case 'T':
      beriPakan();
      break;

    case 'X':
      tutupPakan();
      break;

    case 'J':
    case 'B':
      kalibrasiTurbidity(perintah);
      break;

    case 'R':
      resetKalibrasi();
      break;

    case 'M':
      tampilMenu();
      break;

    default:
      Serial.println("Perintah tidak tersedia");
      break;
  }
}

// ====================================================
// SERIAL MONITORING
// ====================================================

void tampilSerial() {

  if (millis() - lastSerial < 2000) {
    return;
  }

  lastSerial = millis();

  Serial.println();
  Serial.println("================================");
  Serial.println("       SMART FISH TANK");
  Serial.println("================================");

  Serial.print("WiFi           : ");
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println(WiFi.localIP());
  } else {
    Serial.println("Terputus");
  }

  Serial.print("Suhu Air       : ");

  if (suhuValid) {

    Serial.print(suhu, 2);
    Serial.println(" C");

  } else {

    Serial.println("Tidak terbaca");
  }

  Serial.print("Status Suhu    : ");
  Serial.println(statusSuhu());

  Serial.print("Jarak Pakan    : ");

  if (jarakValid) {

    Serial.print(jarak, 2);
    Serial.println(" cm");

  } else {

    Serial.println("Tidak terbaca");
  }

  Serial.print("Sisa Pakan     : ");

  if (kalibrasiPakan && jarakValid) {

    Serial.print(persenPakan);
    Serial.println("%");

  } else {

    Serial.println("--");
  }

  Serial.print("Status Pakan   : ");
  Serial.println(statusPakan());

  Serial.print("Turbidity ADC  : ");

  if (turbidityValid) {

    Serial.println(nilaiADC);

  } else {

    Serial.println("Tidak valid");
  }

  Serial.print("Status Air     : ");
  Serial.println(statusAir());

  Serial.print("Perintah Servo : ");

  if (!servoPakan.attached()) {

    Serial.println("ERROR");

  } else if (servoTerbuka) {

    Serial.println("TERBUKA");

  } else {

    Serial.println("TERTUTUP");
  }

  Serial.println("================================");
}

// ====================================================
// HELPER JSON & SINKRONISASI FIREBASE / WEB
// ====================================================

String buatJsonSensor() {

  float sisaGram = KAPASITAS_WADAH_GRAM;
  if (kalibrasiPakan && jarakValid && persenPakan >= 0) {
    sisaGram = (persenPakan / 100.0f) * KAPASITAS_WADAH_GRAM;
  }

  String json = "{";

  if (suhuValid) {
    json += "\"suhu\":" + String(suhu, 2) + ",";
    json += "\"temperatureC\":" + String(suhu, 2) + ",";
    json += "\"sensor_suhu_ok\":true,";
  } else {
    json += "\"suhu\":null,";
    json += "\"temperatureC\":null,";
    json += "\"sensor_suhu_ok\":false,";
  }

  json += "\"kekeruhan\":" + String(persenKekeruhanWeb()) + ",";
  json += "\"turbidityAdc\":" + String(turbidityValid ? nilaiADC : -1) + ",";
  json += "\"sisa_pakan\":" + String(sisaGram, 1) + ",";
  json += "\"stockGrams\":" + String(sisaGram, 1) + ",";
  json += "\"food_distance_cm\":" + String(jarakValid ? jarak : -1.0f, 2) + ",";
  json += "\"food_level_percent\":" + String((kalibrasiPakan && jarakValid) ? persenPakan : 0) + ",";
  json += "\"feedActive\":" + String(servoTerbuka ? "true" : "false") + ",";
  json += "\"uptime_sec\":" + String(millis() / 1000UL) + ",";
  json += "\"updated_at\":\"ESP32 Live (" + String(millis() / 1000UL) + "s)\"";
  json += "}";

  return json;
}

long parseJsonInt(const String& json, const String& key) {

  int keyPos = json.indexOf("\"" + key + "\"");
  if (keyPos < 0) return -1;

  int colonPos = json.indexOf(':', keyPos);
  if (colonPos < 0) return -1;

  int startPos = colonPos + 1;
  while (startPos < (int)json.length() && (json[startPos] == ' ' || json[startPos] == '"')) {
    startPos++;
  }

  int endPos = startPos;
  while (endPos < (int)json.length() && (isDigit(json[endPos]) || json[endPos] == '-' || json[endPos] == '.')) {
    endPos++;
  }

  if (endPos > startPos) {
    return json.substring(startPos, endPos).toInt();
  }
  return -1;
}

float parseJsonFloat(const String& json, const String& key) {

  int keyPos = json.indexOf("\"" + key + "\"");
  if (keyPos < 0) return -1.0f;

  int colonPos = json.indexOf(':', keyPos);
  if (colonPos < 0) return -1.0f;

  int startPos = colonPos + 1;
  while (startPos < (int)json.length() && (json[startPos] == ' ' || json[startPos] == '"')) {
    startPos++;
  }

  int endPos = startPos;
  while (endPos < (int)json.length() && (isDigit(json[endPos]) || json[endPos] == '-' || json[endPos] == '.')) {
    endPos++;
  }

  if (endPos > startPos) {
    return json.substring(startPos, endPos).toFloat();
  }
  return -1.0f;
}

void bersihkanTriggerLama() {

  if (WiFi.status() != WL_CONNECTED || FIREBASE_URL[0] == '\0') {
    return;
  }

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  String url = String(FIREBASE_URL) + "/pond/control.json";
  if (FIREBASE_AUTH_TOKEN[0] != '\0') {
    url += "?auth=" + String(FIREBASE_AUTH_TOKEN);
  }

  http.setTimeout(4000);
  if (http.begin(client, url)) {
    int code = http.GET();
    if (code == HTTP_CODE_OK) {
      String payload = http.getString();
      if (payload.indexOf("\"trigger_feed\":true") >= 0 ||
          payload.indexOf("\"trigger_feed\": true") >= 0) {
        http.end();
        client.stop();

        WiFiClientSecure patchClient;
        patchClient.setInsecure();
        HTTPClient patchHttp;
        patchHttp.setTimeout(4000);
        if (patchHttp.begin(patchClient, url)) {
          patchHttp.addHeader("Content-Type", "application/json");
          patchHttp.PATCH("{\"trigger_feed\":false,\"dispense_gram\":0,\"duration_sec\":0,\"duration_ms\":0,\"servo_cycles\":0}");
          patchHttp.end();
          patchClient.stop();
          Serial.println("[Firebase] Sisa trigger_feed lama dibersihkan saat boot");
        }
        return;
      }
    }
    http.end();
  }
}

void uploadFirebase() {

  if (WiFi.status() != WL_CONNECTED || FIREBASE_URL[0] == '\0') {
    return;
  }

  if (millis() - lastFbUpload < INTERVAL_FIREBASE_UPLOAD) {
    return;
  }

  lastFbUpload = millis();

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  String url = String(FIREBASE_URL) + "/pond/sensors.json";
  if (FIREBASE_AUTH_TOKEN[0] != '\0') {
    url += "?auth=" + String(FIREBASE_AUTH_TOKEN);
  }

  http.setTimeout(4000);
  if (http.begin(client, url)) {
    http.addHeader("Content-Type", "application/json");
    int httpCode = http.PATCH(buatJsonSensor());
    if (httpCode > 0) {
      Serial.print("[Firebase] Telemetri terkirim (HTTP ");
      Serial.print(httpCode);
      Serial.println(")");
    } else {
      Serial.print("[Firebase] Gagal upload: ");
      Serial.println(http.errorToString(httpCode));
    }
    http.end();
  }
}

void cekPerintahFirebase() {

  if (WiFi.status() != WL_CONNECTED || FIREBASE_URL[0] == '\0' || servoTerbuka) {
    return;
  }

  if (millis() - lastFbControl < INTERVAL_FIREBASE_CONTROL) {
    return;
  }

  lastFbControl = millis();

  WiFiClientSecure client;
  client.setInsecure();

  HTTPClient http;
  String url = String(FIREBASE_URL) + "/pond/control.json";
  if (FIREBASE_AUTH_TOKEN[0] != '\0') {
    url += "?auth=" + String(FIREBASE_AUTH_TOKEN);
  }

  http.setTimeout(4000);
  if (http.begin(client, url)) {
    int httpCode = http.GET();
    if (httpCode == HTTP_CODE_OK) {
      String payload = http.getString();

      if (payload.indexOf("\"trigger_feed\":true") >= 0 ||
          payload.indexOf("\"trigger_feed\": true") >= 0) {

        unsigned long targetDurasi = DURASI_PAKAN;
        long durMs = parseJsonInt(payload, "duration_ms");
        if (durMs > 0) {
          targetDurasi = (unsigned long)durMs;
        } else {
          float durSec = parseJsonFloat(payload, "duration_sec");
          if (durSec > 0.0f) {
            targetDurasi = (unsigned long)(durSec * 1000.0f);
          }
        }

        http.end();
        client.stop();

        // Reset trigger di Firebase sebelum membuka servo
        WiFiClientSecure patchClient;
        patchClient.setInsecure();
        HTTPClient patchHttp;
        patchHttp.setTimeout(4000);
        if (patchHttp.begin(patchClient, url)) {
          patchHttp.addHeader("Content-Type", "application/json");
          patchHttp.PATCH("{\"trigger_feed\":false,\"dispense_gram\":0,\"duration_sec\":0,\"duration_ms\":0,\"servo_cycles\":0}");
          patchHttp.end();
          patchClient.stop();
        }

        bukaServo(targetDurasi, "WEB DASHBOARD (FIREBASE)");
        return;
      }
    }
    http.end();
  }
}

void setupWebServerLokal() {

  localServer.on("/data", HTTP_GET, []() {
    localServer.sendHeader("Access-Control-Allow-Origin", "*");
    localServer.send(200, "application/json", buatJsonSensor());
  });

  localServer.on("/feed", HTTP_GET, []() {
    localServer.sendHeader("Access-Control-Allow-Origin", "*");
    unsigned long dur = DURASI_PAKAN;
    if (localServer.hasArg("duration_ms")) {
      long d = localServer.arg("duration_ms").toInt();
      if (d > 0) dur = (unsigned long)d;
    }
    bukaServo(dur, "WEB LOKAL (IP)");
    localServer.send(200, "application/json", "{\"success\":true}");
  });

  localServer.onNotFound([]() {
    localServer.sendHeader("Access-Control-Allow-Origin", "*");
    localServer.send(404, "application/json", "{\"error\":\"Not found\"}");
  });

  localServer.begin();
}

void inisialisasiWiFi() {

  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);

  Serial.print("Menghubungkan ke WiFi: ");
  Serial.println(WIFI_SSID);

  unsigned long mulai = millis();
  while (WiFi.status() != WL_CONNECTED && millis() - mulai < 10000) {
    delay(250);
    Serial.print(".");
  }
  Serial.println();

  if (WiFi.status() == WL_CONNECTED) {
    Serial.print("WiFi terhubung! IP: ");
    Serial.println(WiFi.localIP());
    bersihkanTriggerLama();
  } else {
    Serial.println("WiFi belum terhubung (sistem tetap berjalan lokal)");
  }

  setupWebServerLokal();
}

void kelolaWiFi() {

  if (WiFi.status() == WL_CONNECTED) {
    localServer.handleClient();
    return;
  }

  if (millis() - lastWifiCheck >= INTERVAL_WIFI_RECONNECT) {
    lastWifiCheck = millis();
    Serial.println("[WiFi] Mencoba menghubungkan ulang...");
    WiFi.disconnect();
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  }
}

// ====================================================
// ANIMASI IKAN
// ====================================================

void drawFish(int x, int y, int dir) {

  display.fillCircle(
    x, y, 4, SSD1306_WHITE
  );

  display.fillCircle(
    x + (dir * 4),
    y,
    3,
    SSD1306_WHITE
  );

  // Ekor
  display.fillTriangle(
    x - (dir * 3), y,
    x - (dir * 10), y - 4,
    x - (dir * 10), y + 4,
    SSD1306_WHITE
  );

  // Sirip
  display.fillTriangle(
    x - 3, y - 2,
    x + 2, y - 6,
    x + 3, y - 2,
    SSD1306_WHITE
  );

  // Mata
  display.fillCircle(
    x + (dir * 4),
    y - 1,
    1,
    SSD1306_BLACK
  );
}

// ====================================================
// ANIMASI GELEMBUNG
// ====================================================

void drawBubbles() {

  for (int i = 0; i < 5; i++) {

    display.drawCircle(
      bubbleX[i],
      bubbleY[i],
      1,
      SSD1306_WHITE
    );

    bubbleY[i]--;

    if (bubbleY[i] < 26) {

      bubbleY[i] = 47;

      bubbleX[i] = random(5, 123);
    }
  }
}

// ====================================================
// ANIMASI RUMPUT LAUT
// ====================================================

void drawSeaweed(int x) {

  int gerak = (millis() / 500) % 2;

  display.drawLine(
    x, 48,
    x - 2, 42,
    SSD1306_WHITE
  );

  display.drawLine(
    x - 2, 42,
    x + gerak, 37,
    SSD1306_WHITE
  );

  display.drawLine(
    x, 48,
    x + 3, 43,
    SSD1306_WHITE
  );

  display.drawLine(
    x + 3, 43,
    x + 4 + gerak, 39,
    SSD1306_WHITE
  );
}

// ====================================================
// LOADING SCREEN
// ====================================================

void splashScreen() {

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);

  display.setTextSize(2);

  display.setCursor(34, 3);
  display.print("SMART");

  display.setCursor(10, 22);
  display.print("FISH TANK");

  display.setTextSize(1);

  display.setCursor(31, 43);
  display.print("Starting...");

  display.drawRoundRect(
    10, 54, 108, 8, 3,
    SSD1306_WHITE
  );

  for (int i = 0; i <= 104; i += 2) {

    display.fillRect(
      12, 56, i, 4,
      SSD1306_WHITE
    );

    display.display();

    delay(10);
  }

  delay(300);
}

// ====================================================
// HALAMAN 1 - DASHBOARD UTAMA
// ====================================================

void halamanUtama() {

  display.setTextSize(1);

  display.setCursor(19, 1);
  display.print("SMART FISH TANK");

  display.drawLine(
    0, 11, 127, 11,
    SSD1306_WHITE
  );

  // Suhu
  display.setCursor(0, 15);
  display.print("S:");

  if (suhuValid) {

    display.print(suhu, 1);
    display.print("C");

  } else {

    display.print("--");
  }

  // Pakan
  display.setCursor(75, 15);
  display.print("P:");

  if (kalibrasiPakan && jarakValid) {

    display.print(persenPakan);
    display.print("%");

  } else {

    display.print("--%");
  }

  drawBubbles();

  drawSeaweed(7);
  drawSeaweed(16);
  drawSeaweed(108);
  drawSeaweed(118);

  int fishY = 36 +
    (int)(3 * sin(millis() / 500.0));

  drawFish(fishX, fishY, direction);

  fishX += direction;

  if (fishX >= 115) {
    direction = -1;
  }

  if (fishX <= 12) {
    direction = 1;
  }

  display.drawLine(
    0, 49, 127, 49,
    SSD1306_WHITE
  );

  display.setCursor(5, 54);

  if (!suhuValid) {

    display.print("Cek sensor suhu");

  } else if (!jarakValid) {

    display.print("Cek ultrasonik");

  } else if (!turbidityValid) {

    display.print("Cek turbidity");

  } else {

    display.print("ADC Air: ");
    display.print(nilaiADC);
  }
}

// ====================================================
// HALAMAN 2 - SUHU AIR
// ====================================================

void halamanSuhu() {

  display.setTextSize(1);

  display.setCursor(40, 2);
  display.print("SUHU AIR");

  display.drawLine(
    0, 13, 127, 13,
    SSD1306_WHITE
  );

  display.setTextSize(2);
  display.setCursor(22, 23);

  if (suhuValid) {

    display.print(suhu, 1);
    display.print(" C");

  } else {

    display.print("--.- C");
  }

  display.setTextSize(1);

  display.drawLine(
    0, 46, 127, 46,
    SSD1306_WHITE
  );

  display.setCursor(15, 53);
  display.print("Status: ");
  display.print(statusSuhu());
}

// ====================================================
// HALAMAN 3 - KEKERUHAN AIR
// ====================================================

void halamanTurbidity() {

  display.setTextSize(1);

  display.setCursor(25, 2);
  display.print("KEKERUHAN AIR");

  display.drawLine(
    0, 13, 127, 13,
    SSD1306_WHITE
  );

  display.setTextSize(2);
  display.setCursor(12, 20);

  if (turbidityValid) {

    display.print("ADC ");
    display.print(nilaiADC);

  } else {

    display.print("ERROR");
  }

  display.drawRect(
    4, 40, 120, 7,
    SSD1306_WHITE
  );

  // Bar menunjukkan besarnya sinyal ADC,
  // bukan persentase kekeruhan air.

  if (turbidityValid) {

    int panjang = map(
      nilaiADC,
      0, 4095,
      0, 116
    );

    display.fillRect(
      6, 42,
      panjang, 3,
      SSD1306_WHITE
    );
  }

  display.setTextSize(1);

  display.setCursor(8, 53);
  display.print(statusAir());
}

// ====================================================
// HALAMAN 4 - PERSEDIAAN PAKAN
// ====================================================

void halamanPakan() {

  display.setTextSize(1);

  display.setCursor(13, 2);
  display.print("PERSEDIAAN PAKAN");

  display.drawLine(
    0, 13, 127, 13,
    SSD1306_WHITE
  );

  if (jarakValid && kalibrasiPakan) {

    display.setTextSize(2);

    display.setCursor(40, 19);
    display.print(persenPakan);
    display.print("%");

    display.drawRect(
      4, 39, 120, 8,
      SSD1306_WHITE
    );

    int panjang = map(
      persenPakan,
      0, 100,
      0, 116
    );

    display.fillRect(
      6, 41,
      panjang, 4,
      SSD1306_WHITE
    );

    display.setTextSize(1);

    display.setCursor(20, 53);
    display.print(statusPakan());

  } else if (jarakValid) {

    display.setTextSize(2);

    display.setCursor(10, 22);
    display.print(jarak, 1);
    display.print("cm");

    display.setTextSize(1);

    display.setCursor(10, 50);
    display.print("Kalibrasi K dan P");

  } else {

    display.setTextSize(1);

    display.setCursor(12, 28);
    display.print("Sensor ultrasonik");

    display.setCursor(17, 43);
    display.print("tidak terbaca");
  }
}

// ====================================================
// HALAMAN 5 - STATUS SERVO
// ====================================================

void halamanServo() {

  display.setTextSize(1);

  display.setCursor(13, 2);
  display.print("AUTO FISH FEEDER");

  display.drawLine(
    0, 13, 127, 13,
    SSD1306_WHITE
  );

  display.setTextSize(2);

  if (!servoPakan.attached()) {

    display.setCursor(34, 25);
    display.print("ERROR");

  } else if (servoTerbuka) {

    display.setCursor(22, 25);
    display.print("FEEDING");

  } else {

    display.setCursor(34, 25);
    display.print("READY");
  }

  display.setTextSize(1);

  display.drawLine(
    0, 46, 127, 46,
    SSD1306_WHITE
  );

  display.setCursor(16, 53);
  display.print(WiFi.status() == WL_CONNECTED ? "Mode: WEB + MANUAL" : "Mode: MANUAL");
}

// ====================================================
// MANAJEMEN HALAMAN OLED
// ====================================================

void tampilOLED() {

  if (!oledAktif) {
    return;
  }

  if (millis() - lastOLED < 80) {
    return;
  }

  lastOLED = millis();

  display.clearDisplay();

  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(1);

  // Berganti halaman setiap 5 detik
  int halaman = (millis() / 5000UL) % 5;

  if (servoTerbuka) {

    halamanServo();

  } else {

    switch (halaman) {

      case 0:
        halamanUtama();
        break;

      case 1:
        halamanSuhu();
        break;

      case 2:
        halamanTurbidity();
        break;

      case 3:
        halamanPakan();
        break;

      case 4:
        halamanServo();
        break;
    }
  }

  display.display();
}

// ====================================================
// INISIALISASI OLED
// ====================================================

void inisialisasiOLED() {

  Wire.begin(SDA_PIN, SCL_PIN);

  for (uint8_t alamat = 0x3C;
       alamat <= 0x3D;
       alamat++) {

    Wire.beginTransmission(alamat);

    if (Wire.endTransmission() == 0) {

      oledAktif = display.begin(
        SSD1306_SWITCHCAPVCC,
        alamat,
        false,
        false
      );

      break;
    }
  }

  if (oledAktif) {

    display.clearDisplay();

    display.setTextColor(SSD1306_WHITE);
    display.setTextWrap(false);

    Serial.println("OLED berhasil diinisialisasi");

    splashScreen();

  } else {

    Serial.println("OLED tidak terdeteksi");
  }
}

// ====================================================
// MEMBACA KALIBRASI TERSIMPAN
// ====================================================

void bacaKalibrasi() {

  memoriAktif = preferences.begin(
    "smarttank07",
    false
  );

  if (!memoriAktif) {

    Serial.println("Memori kalibrasi gagal");

    return;
  }

  jarakKosong = preferences.getFloat(
    "kosong", 0
  );

  jarakPenuh = preferences.getFloat(
    "penuh", 0
  );

  adcJernih = preferences.getInt(
    "jernih", -1
  );

  adcBatas25NTU = preferences.getInt(
    "batas", -1
  );

  kalibrasiPakan = (
    jarakPenuh >= 2 &&
    jarakKosong - jarakPenuh >= 1.0
  );

  Serial.println("Data kalibrasi dimuat");

  Serial.print("Jarak kosong: ");
  Serial.println(jarakKosong);

  Serial.print("Jarak penuh: ");
  Serial.println(jarakPenuh);
}

// ====================================================
// SETUP
// ====================================================

void setup() {

  Serial.begin(115200);

  delay(500);

  Serial.println("================================");
  Serial.println("       SMART FISH TANK");
  Serial.println("        SYSTEM START");
  Serial.println("================================");

  // Inisialisasi ultrasonik
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);

  digitalWrite(TRIG_PIN, LOW);

  // Inisialisasi turbidity
  pinMode(TURBIDITY_PIN, INPUT);

  analogReadResolution(12);

  analogSetPinAttenuation(
    TURBIDITY_PIN,
    ADC_11db
  );

  // Inisialisasi servo
  servoPakan.setPeriodHertz(50);

  servoPakan.attach(
    SERVO_PIN,
    1000,
    2000
  );

  tutupPakan();

  if (servoPakan.attached()) {

    Serial.println("Servo siap");

  } else {

    Serial.println("Servo gagal diinisialisasi");
  }

  // Inisialisasi suhu
  sensors.begin();

  sensors.setResolution(12);

  sensors.setWaitForConversion(false);

  Serial.print("Jumlah sensor suhu: ");
  Serial.println(sensors.getDeviceCount());

  // Membaca kalibrasi
  bacaKalibrasi();

  // Inisialisasi OLED
  inisialisasiOLED();

  // Inisialisasi WiFi & WebServer
  inisialisasiWiFi();

  // Memulai pembacaan suhu pertama
  sensors.requestTemperatures();

  lastTemp = millis();

  menungguSuhu = true;

  // Menampilkan menu
  tampilMenu();

  Serial.println("Sistem siap digunakan");
}

// ====================================================
// PROGRAM UTAMA
// ====================================================

void loop() {

  // Kontrol aktuator
  kontrolServo();

  // Membaca perintah manual
  bacaSerial();

  // Membaca seluruh sensor
  bacaSuhu();

  bacaUltrasonik();

  bacaTurbidity();

  // Sinkronisasi WiFi, Firebase & Web Lokal
  kelolaWiFi();

  uploadFirebase();

  cekPerintahFirebase();

  // Memperbarui tampilan
  tampilOLED();

  // Menampilkan data serial
  tampilSerial();

  delay(1);
}
