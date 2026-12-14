/**
 * SISTEM PAKAN & MONITORING KOLAM IKAN
 * Logika Aplikasi (JavaScript):
 * - Pemantauan Suhu Air (°C)
 * - Pemantauan Kekeruhan Air (%)
 * - Perhitungan & Kontrol Gram Pakan yang Dikeluarkan
 * - Kalkulator Kebutuhan Pakan Ikan
 * - Manajemen Jadwal Pakan
 * - Integrasi Hardware Arduino / ESP32 / ESP8266 & Mode Simulasi
 */

// ========================================================
// KREDENSIAL FIREBASE RESMI (WEB & DATABASE)
// ========================================================
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBJ56CgfhMKdp9HY9V6o1YbYz7Qb8Q374E",
  authDomain: "connect-esp32-to-database.firebaseapp.com",
  databaseURL: "https://connect-esp32-to-database-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "connect-esp32-to-database",
  storageBucket: "connect-esp32-to-database.firebasestorage.app",
  messagingSenderId: "623633657442",
  appId: "1:623633657442:web:fbf8fbb80f48df125aeb3b"
};

// ========================================================
// 1. STATE & DATA AWAL (Disimpan juga di LocalStorage)
// ========================================================
function getTodayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const DEFAULT_STATE = {
  // Mode default langsung aktif ke Firebase
  mode: 'firebase',
  arduinoIp: 'http://192.168.1.50',
  feedApiUrl: 'http://192.168.1.50/feed?duration_sec=',
  refreshInterval: 3,

  // Endpoint Backend Firebase (PHP Native atau Laravel)
  firebaseApiUrl: 'backend-php/api.php',
  fbRefreshInterval: 3,

  // Skala konversi internal tetap (10 unit = 1 detik bukaan servo, tanpa kalibrasi gram)
  feederGramPerSec: 10,

  // Jeda Pakan Manual (Cooldown 5 Menit) & Pelacak Penundaan Fuzzy
  lastManualFeedTimestamp: 0,
  fuzzyDelayStartedAt: 0,

  // Kapasitas Tabung Pakan (tinggi 15,5 cm, diameter 9 cm, kapasitas penuh 360g)
  storageCapacity: 360, // gram
  storageRemaining: 306, // gram

  // Pakan Hari Ini
  feedDate: getTodayDateKey(),
  feedToday: 0, // gram
  feedTarget: 160, // gram (otomatis mengikuti total jadwal aktif)
  feedCountToday: 0,
  feedManualToday: 0,
  feedManualCountToday: 0,

  // Sensor
  currentTemp: 28.4,
  currentTurbidity: 18,
  foodDistanceCm: 3.3,
  foodLevelPercent: 85,
  sugenoScore: 0.88,
  sugenoDecision: 'Sangat Layak (Porsi Penuh 100%)',

  // Jadwal Pakan Default (mengikuti jadwal pada web)
  schedules: [
    { id: 1, time: '07:30', grams: 50, enabled: true },
    { id: 2, time: '12:30', grams: 50, enabled: true },
    { id: 3, time: '17:00', grams: 50, enabled: true },
    { id: 4, time: '21:00', grams: 10, enabled: true }
  ],

  // Profil & Tipe Ikan yang Dipakai (Koki, Cupang, Ikan Mas)
  selectedFishId: 'koki',
  fishTypes: [
    {
      id: 'koki',
      name: 'Ikan Koki',
      fullName: 'Ikan Mas Koki',
      latinName: 'Carassius auratus',
      icon: '',
      image: 'image/ikan_koki.jpeg',
      tempMin: 20,
      tempMax: 24,
      turbidityMax: 25,
      dailyFeed: '2-3x sehari (50-75 gram/hari, porsi habis dalam 2-3 menit)',
      feedDesc: 'Pelet mudah cerna 2,5 detik (25g), 2-3x sehari (lambat tenggelam)',
      desc: 'Ikan mas koki bertubuh bulat dengan nafsu makan besar dan tidak memiliki lambung sejati. Membutuhkan air sejuk (20-24°C), filtrasi bersih, dan aerasi kaya oksigen.',
      forbiddenFood: 'Roti tawar, nasi, sisa makanan berminyak/berbumbu, daging berlemak, pakan basi/berjamur, serta pelet terlalu besar yang memicu gangguan kantung renang (swim bladder).'
    },
    {
      id: 'cupang',
      name: 'Ikan Cupang',
      fullName: 'Ikan Cupang Hias',
      latinName: 'Betta splendens',
      icon: '',
      image: 'image/ikan_cupang.jpg',
      tempMin: 24,
      tempMax: 28,
      turbidityMax: 30,
      dailyFeed: '2x sehari (porsi kecil 3-5 butir pelet mikro / 10g, habis dalam 1-2 menit)',
      feedDesc: 'Pelet mikro khusus cupang / cacing darah kering, 2x sehari',
      desc: 'Ikan hias tropis bersirip indah yang bersifat karnivora dan teritorial. Menyukai air hangat stabil (24-28°C), jernih (< 30%), serta arus air yang tenang.',
      forbiddenFood: 'Roti/biskuit, nasi, makanan berminyak/berbumbu, pelet ikan kolam berukuran besar (memicu kembung/sembelit), pakan basi, serta pemberian pakan berlebihan.'
    },
    {
      id: 'ikan-mas',
      name: 'Ikan Mas',
      fullName: 'Ikan Mas Biasa / Kolam',
      latinName: 'Cyprinus carpio',
      icon: '',
      image: 'image/ikan_mas.jfif',
      tempMin: 25,
      tempMax: 30,
      turbidityMax: 40,
      dailyFeed: '3x sehari (75-100 gram/hari, dibagi sesi pagi, siang & sore)',
      feedDesc: 'Pelet standar 2,5 - 5 detik (25g-50g), 3x sehari',
      desc: 'Ikan omnivora yang tangguh dan aktif mencari makan di semua lapisan kolam. Mampu beradaptasi dengan rentang suhu 25-30°C dan kekeruhan hingga < 40%.',
      forbiddenFood: 'Makanan basi/berjamur, sisa makanan berlemak/berminyak/berbumbu tajam, roti berlebihan, tulang/benda keras, serta limbah dapur berbahan kimia.'
    }
  ],

  // Riwayat Pembacaan Sensor Air Berbasis Teks
  waterReadings: [
    { time: '17:00:00', temp: 28.5, turb: 18, statusText: 'Ideal & Normal', statusClass: 'status-safe' },
    { time: '16:30:00', temp: 28.4, turb: 17, statusText: 'Ideal & Normal', statusClass: 'status-safe' },
    { time: '16:00:00', temp: 28.6, turb: 18, statusText: 'Ideal & Normal', statusClass: 'status-safe' },
    { time: '15:30:00', temp: 28.7, turb: 19, statusText: 'Ideal & Normal', statusClass: 'status-safe' },
    { time: '15:00:00', temp: 28.5, turb: 17, statusText: 'Ideal & Normal', statusClass: 'status-safe' },
    { time: '14:30:00', temp: 28.1, turb: 16, statusText: 'Ideal & Normal', statusClass: 'status-safe' },
    { time: '14:00:00', temp: 27.8, turb: 15, statusText: 'Ideal & Normal', statusClass: 'status-safe' }
  ]
};

function sanitizeSchedulesList(rawSchedules) {
  const list = Array.isArray(rawSchedules)
    ? rawSchedules
    : (rawSchedules && typeof rawSchedules === 'object' ? Object.values(rawSchedules) : []);
  return list
    .filter(s => s && typeof s === 'object' && typeof s.time === 'string' && /^\d{2}:\d{2}/.test(s.time))
    .map((s, idx) => ({
      id: (typeof s.id === 'number' && !isNaN(s.id)) ? s.id : idx + 1,
      time: s.time.slice(0, 5),
      grams: Math.max(5, Math.round(parseFloat(s.grams) || 25)),
      enabled: s.enabled !== false
    }));
}

function sanitizeFishTypesList(rawList) {
  const defaultFishMap = {};
  DEFAULT_STATE.fishTypes.forEach(df => { defaultFishMap[df.id] = { ...df }; });

  const list = Array.isArray(rawList)
    ? rawList
    : (rawList && typeof rawList === 'object' ? Object.values(rawList) : []);

  if (list.length === 0) {
    return DEFAULT_STATE.fishTypes.map(df => ({ ...df }));
  }

  const seenIds = new Set();
  const normalized = [];

  list.forEach(raw => {
    if (!raw || typeof raw !== 'object' || !raw.id) return;
    // Migrasi otomatis profil lama 'guppy' menjadi 'cupang' (Ikan Cupang)
    let fish = { ...raw };
    if (fish.id === 'guppy') {
      fish = { ...defaultFishMap['cupang'] };
    }
    if (seenIds.has(fish.id)) return;
    seenIds.add(fish.id);

    fish.icon = '';
    const def = defaultFishMap[fish.id];
    if (def) {
      if (!fish.name) fish.name = def.name;
      if (!fish.fullName) fish.fullName = def.fullName;
      if (!fish.latinName) fish.latinName = def.latinName;
      if (!fish.image || fish.image === 'image/ikan_guppy.jfif') fish.image = def.image;
      if (!fish.dailyFeed) fish.dailyFeed = def.dailyFeed;
      if (!fish.feedDesc) fish.feedDesc = def.feedDesc;
      if (!fish.desc) fish.desc = def.desc;
      if (!fish.forbiddenFood) fish.forbiddenFood = def.forbiddenFood;
    } else {
      fish.name = String(fish.name || 'Ikan Kustom').trim();
      fish.tempMin = Number(fish.tempMin) || 24;
      fish.tempMax = Number(fish.tempMax) || 28;
      fish.turbidityMax = Number(fish.turbidityMax) || 30;
      if (!fish.dailyFeed) fish.dailyFeed = fish.feedDesc || '2x sehari sesuai porsi standar';
      if (!fish.feedDesc) fish.feedDesc = fish.dailyFeed;
      if (!fish.desc) fish.desc = 'Tipe ikan budidaya tambahan yang tersimpan di sistem.';
      if (!fish.forbiddenFood) fish.forbiddenFood = 'Roti, nasi, makanan berminyak/berbumbu, pakan basi/berjamur, atau ukuran pelet terlalu besar.';
    }
    normalized.push(fish);
  });

  // Pastikan ketiga ikan bawaan (Koki, Cupang, Ikan Mas) selalu tersedia
  ['koki', 'cupang', 'ikan-mas'].forEach((builtInId, idx) => {
    if (!seenIds.has(builtInId) && defaultFishMap[builtInId]) {
      normalized.splice(idx, 0, { ...defaultFishMap[builtInId] });
      seenIds.add(builtInId);
    }
  });

  return normalized;
}

// Ambil state dari localStorage atau gunakan default
let appState = loadState();

function loadState() {
  try {
    const saved = localStorage.getItem('pondmaster_state');
    if (saved) {
      const parsed = JSON.parse(saved);
      const merged = { ...DEFAULT_STATE, ...parsed };
      if (!merged.waterReadings || !Array.isArray(merged.waterReadings) || merged.waterReadings.length === 0) {
        merged.waterReadings = [...DEFAULT_STATE.waterReadings];
      }
      if (merged.mode === 'simulation') {
        merged.mode = 'firebase';
      }
      // Sanitasi nilai jadwal agar aman dari entri null/rusak
      const cleanedSchedules = sanitizeSchedulesList(merged.schedules);
      merged.schedules = cleanedSchedules.length > 0 ? cleanedSchedules : [...DEFAULT_STATE.schedules];
      // Sanitasi data tipe ikan (Koki, Cupang, Ikan Mas + kustom) & migrasi otomatis guppy -> cupang
      merged.fishTypes = sanitizeFishTypesList(merged.fishTypes);
      if (merged.selectedFishId === 'guppy') {
        merged.selectedFishId = 'cupang';
      }
      if (!merged.selectedFishId || !merged.fishTypes.some(f => f.id === merged.selectedFishId)) {
        merged.selectedFishId = DEFAULT_STATE.selectedFishId;
      }
      // Reset otomatis Pakan Hari Ini jika tanggal berganti
      const todayKey = getTodayDateKey();
      if (merged.feedDate !== todayKey) {
        merged.feedDate = todayKey;
        merged.feedToday = 0;
        merged.feedCountToday = 0;
        merged.feedManualToday = 0;
        merged.feedManualCountToday = 0;
      }
      merged.storageCapacity = DEFAULT_STATE.storageCapacity;
      merged.feederGramPerSec = Math.max(0.5, Math.min(100, parseFloat(merged.feederGramPerSec) || 10));
      merged.feedToday = Math.max(0, Number(merged.feedToday) || 0);
      merged.feedCountToday = Math.max(0, Number(merged.feedCountToday) || 0);
      merged.feedManualToday = Math.max(0, Number(merged.feedManualToday) || 0);
      merged.feedManualCountToday = Math.max(0, Number(merged.feedManualCountToday) || 0);
      return merged;
    }
  } catch (e) {
    console.warn('Gagal memuat state dari storage, memakai default:', e);
  }
  return { ...DEFAULT_STATE };
}

function saveState() {
  try {
    localStorage.setItem('pondmaster_state', JSON.stringify(appState));
  } catch (e) {
    console.warn('Gagal menyimpan state:', e);
  }
}

/**
 * Memastikan penghitung Pakan Hari Ini di-reset otomatis saat berganti hari
 */
function ensureTodayFeedState() {
  const todayKey = getTodayDateKey();
  if (appState.feedDate !== todayKey) {
    appState.feedDate = todayKey;
    appState.feedToday = 0;
    appState.feedCountToday = 0;
    appState.feedManualToday = 0;
    appState.feedManualCountToday = 0;
    saveState();
    return true;
  }
  return false;
}

/**
 * Menghitung target pakan harian dari total jadwal aktif (atau fallback minimal 25g)
 */
function computeDailyFeedTarget() {
  if (Array.isArray(appState.schedules)) {
    const activeSum = appState.schedules
      .filter(s => s && s.enabled)
      .reduce((sum, s) => sum + Math.max(5, Math.round(parseFloat(s.grams) || 0)), 0);
    if (activeSum > 0) {
      appState.feedTarget = activeSum;
      return activeSum;
    }
  }
  appState.feedTarget = Math.max(25, Number(appState.feedTarget) || 75);
  return appState.feedTarget;
}

/**
 * Menghitung target jumlah gerakan/pemberian pakan harian dari jumlah jadwal aktif
 */
function computeDailyFeedCountTarget() {
  if (Array.isArray(appState.schedules)) {
    return appState.schedules.filter(s => s && s.enabled).length;
  }
  return 0;
}

// ========================================================
// 2. INISIALISASI ELEMEN DOM
// ========================================================
// Parameter Cards
const tempValueEl = document.getElementById('tempValue');
const tempStatusEl = document.getElementById('tempStatus');
const tempBarEl = document.getElementById('tempBar');

const turbidityValueEl = document.getElementById('turbidityValue');
const turbidityStatusEl = document.getElementById('turbidityStatus');
const turbidityBarEl = document.getElementById('turbidityBar');

const feedTodayValueEl = document.getElementById('feedTodayValue');
const feedTargetLabelEl = document.getElementById('feedTargetLabel');
const feedCountTodayEl = document.getElementById('feedCountToday');
const feedPercentTodayEl = document.getElementById('feedPercentToday');
const feedTodayBarEl = document.getElementById('feedTodayBar');
const btnResetFeedToday = document.getElementById('btnResetFeedToday');

const storageGramsEl = document.getElementById('storageGrams');
const storageStatusEl = document.getElementById('storageStatus');
const storageBarEl = document.getElementById('storageBar');
const storageDistanceBadge = document.getElementById('storageDistanceBadge');
const storageSensorInfo = document.getElementById('storageSensorInfo');
const storageUnitEl = document.getElementById('storageUnit');
const storagePercentRightEl = document.getElementById('storagePercentRight');
const btnRefill = document.getElementById('btnRefill');

// Ringkasan Konsumsi & Status Perangkat (Realtime)
const feedChartTargetBadgeEl = document.getElementById('feedChartTargetBadge');
const feedChartTotalSummaryEl = document.getElementById('feedChartTotalSummary');
const devStatusEspDot = document.getElementById('devStatusEspDot');
const devStatusEspText = document.getElementById('devStatusEspText');
const devStatusServoDot = document.getElementById('devStatusServoDot');
const devStatusServoText = document.getElementById('devStatusServoText');
const devStatusSensorDot = document.getElementById('devStatusSensorDot');
const devStatusSensorText = document.getElementById('devStatusSensorText');
let isServoDispensingNow = false;

// Banner & Waktu
const currentDateTimeEl = document.getElementById('currentDateTime');
const nextFeedScheduleBadgeEl = document.getElementById('nextFeedScheduleBadge');
const connectionBadgeEl = document.getElementById('connectionBadge');
const connectionTextEl = document.getElementById('connectionText');

// Kontrol Pakan Cepat
const btnDispenseFeed = document.getElementById('btnDispenseFeed');
const feedActionProgress = document.getElementById('feedActionProgress');
const feedActionStatusText = document.getElementById('feedActionStatusText');
const feedCooldownBox = document.getElementById('feedCooldownBox');
const cooldownLastTime = document.getElementById('cooldownLastTime');
const cooldownTimerBadge = document.getElementById('cooldownTimerBadge');
const btnResetCooldown = document.getElementById('btnResetCooldown');

// Jadwal
const btnToggleAddSchedule = document.getElementById('btnToggleAddSchedule');
const addScheduleBox = document.getElementById('addScheduleBox');
const newScheduleTime = document.getElementById('newScheduleTime');
const newScheduleGrams = document.getElementById('newScheduleGrams');
const btnSaveSchedule = document.getElementById('btnSaveSchedule');
const scheduleListContainer = document.getElementById('scheduleListContainer');
const scheduleAlarmSummaryEl = document.getElementById('scheduleAlarmSummary');

// Pemantauan Air Berbasis Teks
const waterStatusBadge = document.getElementById('waterStatusBadge');
const waterSummaryDot = document.getElementById('waterSummaryDot');
const waterStatusSummaryTitle = document.getElementById('waterStatusSummaryTitle');
const waterStatusSummaryDesc = document.getElementById('waterStatusSummaryDesc');
const waterTempSummaryText = document.getElementById('waterTempSummaryText');
const waterTurbSummaryText = document.getElementById('waterTurbSummaryText');
const waterUltrasonicSummaryText = document.getElementById('waterUltrasonicSummaryText');
const waterFuzzySummaryText = document.getElementById('waterFuzzySummaryText');
const waterFuzzyNextFeedText = document.getElementById('waterFuzzyNextFeedText');
const btnGoToAutoSchedule = document.getElementById('btnGoToAutoSchedule');
const waterReadingsList = document.getElementById('waterReadingsList');

// Layar Intro / Splash
const introSplash = document.getElementById('introSplash');
const introVideo = document.getElementById('introVideo');
const introProgressBar = document.getElementById('introProgressBar');
const introStatusText = document.getElementById('introStatusText');
let introFinished = false;

// Modal Pengaturan
const btnOpenSettings = document.getElementById('btnOpenSettings');
const settingsModal = document.getElementById('settingsModal');
const btnCloseModal = document.getElementById('btnCloseModal');
const btnCancelSettings = document.getElementById('btnCancelSettings');
const btnSaveSettings = document.getElementById('btnSaveSettings');
const modeSimRadio = document.getElementById('modeSim');
const modeHwRadio = document.getElementById('modeHw');
const modeFbRadio = document.getElementById('modeFb');
const hardwareSettingsFields = document.getElementById('hardwareSettingsFields');
const firebaseSettingsFields = document.getElementById('firebaseSettingsFields');
const arduinoIpInput = document.getElementById('arduinoIpInput');
const feedApiUrlInput = document.getElementById('feedApiUrlInput');
const refreshIntervalInput = document.getElementById('refreshInterval');
const firebaseApiUrlInput = document.getElementById('firebaseApiUrlInput');
const fbRefreshIntervalInput = document.getElementById('fbRefreshInterval');
const btnTestConnection = document.getElementById('btnTestConnection');
const testConnectionResult = document.getElementById('testConnectionResult');
const btnTestFirebase = document.getElementById('btnTestFirebase');
const testFirebaseResult = document.getElementById('testFirebaseResult');

// Modal Panduan Pemasangan IoT
const btnOpenIotGuide = document.getElementById('btnOpenIotGuide');
const iotGuideModal = document.getElementById('iotGuideModal');
const btnCloseIotGuideModal = document.getElementById('btnCloseIotGuideModal');
const btnCloseIotGuideBottom = document.getElementById('btnCloseIotGuideBottom');
const btnIotGuideToSettings = document.getElementById('btnIotGuideToSettings');
const btnCopyPinout = document.getElementById('btnCopyPinout');

// Selektor & Modal Tipe Ikan
const quickPillFish = document.getElementById('quickPillFish');
const activeFishPillText = document.getElementById('activeFishPillText');
const fishPillButtonsContainer = document.getElementById('fishPillButtonsContainer');
const fishTypeModal = document.getElementById('fishTypeModal');
const btnCloseFishModal = document.getElementById('btnCloseFishModal');
const btnCloseFishModalBottom = document.getElementById('btnCloseFishModalBottom');
const fishCardsList = document.getElementById('fishCardsList');
const btnToggleAddFishForm = document.getElementById('btnToggleAddFishForm');
const addFishFormBox = document.getElementById('addFishFormBox');
const btnSaveNewFish = document.getElementById('btnSaveNewFish');
const newFishName = document.getElementById('newFishName');
const newFishTempMin = document.getElementById('newFishTempMin');
const newFishTempMax = document.getElementById('newFishTempMax');
const newFishTurbMax = document.getElementById('newFishTurbMax');
const newFishIcon = document.getElementById('newFishIcon');
const newFishFeedDesc = document.getElementById('newFishFeedDesc');
const newFishNotes = document.getElementById('newFishNotes');
const newFishForbidden = document.getElementById('newFishForbidden');
const newFishImageInput = document.getElementById('newFishImageInput');
const newFishImagePreview = document.getElementById('newFishImagePreview');
const newFishImagePlaceholder = document.getElementById('newFishImagePlaceholder');
const btnClearFishImage = document.getElementById('btnClearFishImage');
const newFishImageHint = document.getElementById('newFishImageHint');
let pendingNewFishImageDataUrl = '';
const tempLabelCold = document.getElementById('tempLabelCold');
const tempLabelIdeal = document.getElementById('tempLabelIdeal');
const tempLabelWarm = document.getElementById('tempLabelWarm');
const turbLabelClear = document.getElementById('turbLabelClear');
const turbLabelModerate = document.getElementById('turbLabelModerate');
const turbLabelDirty = document.getElementById('turbLabelDirty');

// Switch Tema Latar Hitam / Putih
const themeToggleBtn = document.getElementById('themeToggleBtn');
const themeToggleText = document.getElementById('themeToggleText');

// Komponen Diagram Perbandingan Pakan (Donut)
const feedDonutChartView = document.getElementById('feedDonutChartView');
const chartFeedTodayVal = document.getElementById('chartFeedTodayVal');
const chartFeedTodayGram = document.getElementById('chartFeedTodayGram');
const chartFeedTargetVal = document.getElementById('chartFeedTargetVal');
const chartFeedTargetGram = document.getElementById('chartFeedTargetGram');
const chartFeedPercentVal = document.getElementById('chartFeedPercentVal');
const chartFeedRemainingVal = document.getElementById('chartFeedRemainingVal');
const donutProgressRing = document.getElementById('donutProgressRing');
const donutPercentText = document.getElementById('donutPercentText');
const donutDoneText = document.getElementById('donutDoneText');
const donutStorageText = document.getElementById('donutStorageText');
const feedChartFooterNote = document.getElementById('feedChartFooterNote');

let selectedFeedGrams = 25;
let dataFetchTimer = null;
let lastTriggeredScheduleMinute = '';
let lastWaterLogTime = 0;

// ========================================================
// 3. INISIALISASI APLIKASI
// ========================================================
document.addEventListener('DOMContentLoaded', () => {
  initIntroSplash();
  const safeInit = (fn, label) => {
    try {
      fn();
    } catch (err) {
      console.error(`[Init:${label}]`, err);
    }
  };
  safeInit(initThemeToggle, 'theme');
  safeInit(initNavigationDrawer, 'drawer');
  safeInit(initDateTime, 'datetime');
  safeInit(initFeedChartTabs, 'chartTabs');
  safeInit(renderWaterTextSummary, 'waterSummary');
  safeInit(renderWaterReadingsList, 'waterReadings');
  safeInit(renderAllState, 'allState');
  safeInit(updateScheduleDurationLabels, 'scheduleLabels');
  safeInit(() => syncFishProfileToFirebase(getActiveFish()), 'fishProfileSync');
  safeInit(renderFeedChart, 'feedChart');
  safeInit(initEventListeners, 'eventListeners');
  safeInit(initArFeature, 'arFeature');
  safeInit(fetchFishTypesFromFirebase, 'fishTypesCloudLoad');
  safeInit(startSensorMonitoring, 'sensorMonitoring');
});

// ========================================================
// 3B. NAVIGATION DRAWER (MENU KIRI) & PERPINDAHAN HALAMAN
// ========================================================
function openDrawer() {
  const navDrawer = document.getElementById('navDrawer');
  const drawerBackdrop = document.getElementById('drawerBackdrop');
  const btnOpenDrawer = document.getElementById('btnOpenDrawer');
  if (navDrawer) {
    navDrawer.classList.add('open');
    navDrawer.setAttribute('aria-hidden', 'false');
  }
  if (drawerBackdrop) {
    drawerBackdrop.classList.add('open');
    drawerBackdrop.setAttribute('aria-hidden', 'false');
  }
  if (btnOpenDrawer) {
    btnOpenDrawer.setAttribute('aria-expanded', 'true');
  }
  document.body.style.overflow = 'hidden';
}

function closeDrawer() {
  const navDrawer = document.getElementById('navDrawer');
  const drawerBackdrop = document.getElementById('drawerBackdrop');
  const btnOpenDrawer = document.getElementById('btnOpenDrawer');
  if (navDrawer) {
    navDrawer.classList.remove('open');
    navDrawer.setAttribute('aria-hidden', 'true');
  }
  if (drawerBackdrop) {
    drawerBackdrop.classList.remove('open');
    drawerBackdrop.setAttribute('aria-hidden', 'true');
  }
  if (btnOpenDrawer) {
    btnOpenDrawer.setAttribute('aria-expanded', 'false');
  }
  document.body.style.overflow = '';
}

function switchView(viewName) {
  const views = document.querySelectorAll('.app-view');
  const navItems = document.querySelectorAll('.drawer-nav-item[data-nav-view], .mobile-nav-item[data-nav-view]');
  let matched = false;

  views.forEach(view => {
    if (view.dataset.view === viewName) {
      view.classList.add('active');
      matched = true;
    } else {
      view.classList.remove('active');
    }
  });

  if (!matched && views.length > 0) {
    views[0].classList.add('active');
    viewName = views[0].dataset.view || 'dashboard';
  }

  navItems.forEach(item => {
    item.classList.toggle('active', item.dataset.navView === viewName);
  });

  if (viewName === 'feed-chart' && typeof renderFeedChart === 'function') {
    renderFeedChart();
  } else if (viewName === 'water-report' && typeof renderWaterTextSummary === 'function') {
    renderWaterTextSummary();
  } else if (viewName === 'fish-info') {
    if (typeof fetchFishTypesFromFirebase === 'function') fetchFishTypesFromFirebase();
  } else if (viewName === 'ar-camera') {
    if (typeof renderArQrGallery === 'function') renderArQrGallery();
    if (typeof fetchFishTypesFromFirebase === 'function') fetchFishTypesFromFirebase();
    if (typeof startArCamera === 'function') startArCamera();
  }

  // Matikan kamera AR otomatis saat berpindah ke halaman lain agar hemat daya
  if (viewName !== 'ar-camera' && typeof stopArCamera === 'function') {
    stopArCamera();
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function initNavigationDrawer() {
  const btnOpenDrawer = document.getElementById('btnOpenDrawer');
  const btnCloseDrawer = document.getElementById('btnCloseDrawer');
  const drawerBackdrop = document.getElementById('drawerBackdrop');
  const brandHomeBtn = document.getElementById('brandHomeBtn');
  const drawerBtnIotGuide = document.getElementById('drawerBtnIotGuide');
  const drawerBtnSettings = document.getElementById('drawerBtnSettings');

  if (btnOpenDrawer) {
    btnOpenDrawer.addEventListener('click', openDrawer);
  }
  if (btnCloseDrawer) {
    btnCloseDrawer.addEventListener('click', closeDrawer);
  }
  if (drawerBackdrop) {
    drawerBackdrop.addEventListener('click', closeDrawer);
  }
  if (brandHomeBtn) {
    brandHomeBtn.addEventListener('click', () => {
      switchView('dashboard');
      closeDrawer();
    });
  }

  document.querySelectorAll('[data-nav-view]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetView = btn.dataset.navView;
      if (targetView) {
        switchView(targetView);
        closeDrawer();
      }
    });
  });

  if (drawerBtnIotGuide) {
    drawerBtnIotGuide.addEventListener('click', () => {
      closeDrawer();
      if (typeof openIotGuideModal === 'function') openIotGuideModal();
    });
  }
  if (drawerBtnSettings) {
    drawerBtnSettings.addEventListener('click', () => {
      closeDrawer();
      if (typeof openSettingsModal === 'function') openSettingsModal();
    });
  }

  const mobileNavIotGuide = document.getElementById('mobileNavIotGuide');
  if (mobileNavIotGuide) {
    mobileNavIotGuide.addEventListener('click', () => {
      if (typeof openIotGuideModal === 'function') openIotGuideModal();
    });
  }

  // Tutup drawer otomatis jika layar berubah ke mode mobile
  window.addEventListener('resize', () => {
    if (window.innerWidth <= 768) {
      closeDrawer();
    }
  });
}

// ========================================================
// 4. LAYAR INTRO / SPLASH SCREEN
// ========================================================
function dismissIntro() {
  if (introFinished || !introSplash) return;
  introFinished = true;
  if (introVideo) {
    try {
      introVideo.pause();
    } catch (e) { }
  }
  introSplash.classList.add('fade-out');
  setTimeout(() => {
    introSplash.style.display = 'none';
  }, 800);
}

function initIntroSplash() {
  if (!introSplash) return;

  // Jalankan video intro pembuka otomatis
  if (introVideo) {
    introVideo.play().catch(() => {
      // Browser autoplay policy fallback
    });

    // Otomatis selesai dan masuk jika video telah tuntas diputar
    introVideo.addEventListener('ended', () => {
      setTimeout(() => {
        dismissIntro();
      }, 350);
    });
  }

  // Klik di sembarang area splash screen juga bisa langsung masuk
  introSplash.addEventListener('click', () => {
    dismissIntro();
  });

  // Animasi progress bar & pesan status pembuka (menyesuaikan durasi video ~3 detik)
  setTimeout(() => {
    if (introFinished) return;
    if (introProgressBar) introProgressBar.style.width = '35%';
    if (introStatusText) introStatusText.textContent = 'Memeriksa sensor suhu & kekeruhan air...';
  }, 600);

  setTimeout(() => {
    if (introFinished) return;
    if (introProgressBar) introProgressBar.style.width = '70%';
    if (introStatusText) introStatusText.textContent = 'Menghubungkan kontrol dispenser pakan otomatis...';
  }, 1600);

  setTimeout(() => {
    if (introFinished) return;
    if (introProgressBar) introProgressBar.style.width = '100%';
    if (introStatusText) introStatusText.textContent = 'Sistem kolam siap digunakan!';
  }, 2700);

  // Fallback timer maksimal 3.8 detik jika video tidak trigger event ended
  setTimeout(() => {
    dismissIntro();
  }, 3800);
}

// ========================================================
// 5. WAKTU & JAM SISTEM
// ========================================================
let lastRenderedAlarmMinute = '';

function initDateTime() {
  const updateClock = () => {
    const now = new Date();
    const optionsDate = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    const dateStr = now.toLocaleDateString('id-ID', optionsDate);
    const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

    currentDateTimeEl.textContent = `${dateStr} • ${timeStr}`;

    // Cek jadwal pakan per menit
    checkScheduledFeed(now);

    // Segarkan status alarm jadwal hari ini tiap berganti menit (saat tidak sedang edit)
    const currentHM = now.toTimeString().substring(0, 5);
    if (lastRenderedAlarmMinute !== currentHM) {
      lastRenderedAlarmMinute = currentHM;
      if (editingScheduleId === null) {
        renderSchedules();
      } else {
        renderScheduleAlarmSummary(now);
      }
      updateNextScheduleBadge();
    }

    // Perbarui countdown jeda pakan manual 5 menit secara real-time
    updateFeedButtonCooldownUI();
  };

  updateClock();
  setInterval(updateClock, 1000);
}

// ========================================================
// 6. UPDATE TAMPILAN SENSOR & PARAMETER (UI)
// ========================================================
function renderAllState() {
  renderFishUI();
  renderSensors();
  renderFeedMetrics();
  renderSchedules();
  renderWaterTextSummary();
  renderWaterReadingsList();
  updateNextScheduleBadge();
  updateConnectionBadge();
  updateFeedButtonCooldownUI();
}

/**
 * Menghitung & Memperbarui status Suhu Air
 */
function updateTemperature(val) {
  if (val === null || val === undefined || isNaN(val) || val <= -50 || val >= 120) {
    appState.currentTemp = null;
    tempValueEl.textContent = '--';
    tempStatusEl.className = 'status-pill status-alert';
    tempStatusEl.textContent = 'Sensor Terputus';
    tempBarEl.style.width = '0%';
    tempBarEl.style.backgroundColor = '#cc2e2e';
    updateDeviceStatusPanel();
    return;
  }

  appState.currentTemp = parseFloat(Number(val).toFixed(1));
  tempValueEl.textContent = appState.currentTemp.toFixed(1).replace('.', ',');

  // Status Suhu disesuaikan dengan tipe ikan yang aktif
  const temp = appState.currentTemp;
  const activeFish = getActiveFish();
  const minT = activeFish.tempMin || 24;
  const maxT = activeFish.tempMax || 28;

  let statusText = 'Ideal';
  let pillClass = 'status-safe';
  let barPercent = Math.min(96, Math.max(8, ((temp - 15) / (35 - 15)) * 100));

  if (temp < minT - 2) {
    statusText = `Sangat Dingin (< ${minT}°C)`;
    pillClass = 'status-alert';
  } else if (temp < minT) {
    statusText = `Dingin (< ${minT}°C)`;
    pillClass = 'status-warn';
  } else if (temp >= minT && temp <= maxT) {
    statusText = 'Ideal';
    pillClass = 'status-safe';
  } else if (temp > maxT && temp <= maxT + 2.5) {
    statusText = `Mulai Hangat (> ${maxT}°C)`;
    pillClass = 'status-warn';
  } else {
    statusText = `Terlalu Panas (> ${maxT + 2.5}°C)`;
    pillClass = 'status-alert';
  }

  tempStatusEl.className = `status-pill ${pillClass}`;
  tempStatusEl.textContent = statusText;
  tempBarEl.style.width = `${barPercent}%`;

  if (temp > maxT + 2 || temp < minT - 1.5) {
    tempBarEl.style.backgroundColor = '#cc2e2e';
  } else if (temp >= minT && temp <= maxT) {
    tempBarEl.style.backgroundColor = '#187a7c';
  } else {
    tempBarEl.style.backgroundColor = '#c07718';
  }
  updateDeviceStatusPanel();
}

/**
 * Menghitung & Memperbarui status Kekeruhan Air (%)
 */
function updateTurbidity(val) {
  appState.currentTurbidity = Math.round(val);
  turbidityValueEl.textContent = appState.currentTurbidity;

  const ntu = appState.currentTurbidity;
  const activeFish = getActiveFish();
  const maxTurb = activeFish.turbidityMax || 30;
  const dangerTurb = maxTurb + 15;

  let statusText = 'Air jernih';
  let pillClass = 'status-safe';
  let barPercent = Math.min(96, Math.max(4, (ntu / 100) * 100));

  if (ntu > dangerTurb) {
    statusText = `Air keruh (> ${dangerTurb}%)`;
    pillClass = 'status-alert';
  } else if (ntu > maxTurb) {
    statusText = `Sedikit keruh (> ${maxTurb}%)`;
    pillClass = 'status-warn';
  } else {
    statusText = 'Air jernih';
    pillClass = 'status-safe';
  }

  turbidityStatusEl.className = `status-pill ${pillClass}`;
  turbidityStatusEl.textContent = statusText;
  turbidityBarEl.style.width = `${barPercent}%`;

  if (ntu > dangerTurb) {
    turbidityBarEl.style.backgroundColor = '#cc2e2e';
  } else if (ntu > maxTurb) {
    turbidityBarEl.style.backgroundColor = '#c07718';
  } else {
    turbidityBarEl.style.backgroundColor = '#187a7c';
  }
}

function renderSensors() {
  updateTemperature(appState.currentTemp);
  updateTurbidity(appState.currentTurbidity);
}

/**
 * Menghitung & Menampilkan Metrik Pakan (Hari Ini & Sisa Tabung)
 */
let lastFeedResetAt = 0;

function resetFeedTodayCount() {
  lastFeedResetAt = Date.now();
  appState.feedDate = getTodayDateKey();
  appState.feedToday = 0;
  appState.feedCountToday = 0;
  appState.feedManualToday = 0;
  appState.feedManualCountToday = 0;
  saveState();
  renderFeedMetrics();
  renderFeedChart();

  if (appState.mode === 'firebase' && FIREBASE_CONFIG && FIREBASE_CONFIG.databaseURL) {
    const sensorsUrl = `${FIREBASE_CONFIG.databaseURL}/pond/sensors.json?auth=${FIREBASE_CONFIG.apiKey}`;
    fetch(sensorsUrl, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        feed_today: 0,
        feed_count_today: 0,
        feed_date: getTodayDateKey()
      })
    }).catch(() => { });
  }
}

function renderFeedMetrics() {
  ensureTodayFeedState();
  computeDailyFeedTarget();
  const dailyCountTarget = computeDailyFeedCountTarget();
  const feedCount = Math.max(0, Number(appState.feedCountToday) || 0);

  // Pakan Hari Ini (dihitung berdasarkan berapa kali servo bergerak / pemberian pakan)
  feedTodayValueEl.textContent = feedCount;
  feedTargetLabelEl.textContent = `${dailyCountTarget} kali`;
  if (feedCountTodayEl) {
    feedCountTodayEl.textContent = dailyCountTarget > 0
      ? `${dailyCountTarget} jadwal aktif`
      : 'Belum ada jadwal aktif';
  }

  const percentToday = dailyCountTarget > 0 ? Math.min(100, Math.round((feedCount / dailyCountTarget) * 100)) : 0;
  feedPercentTodayEl.textContent = `${percentToday}%`;
  feedTodayBarEl.style.width = `${percentToday}%`;
  feedTodayBarEl.style.backgroundColor = '#187a7c';

  // Sisa di Tabung Dispenser (Sensor Ultrasonik HC-SR04)
  // Kalibrasi tabung: 2,1 cm = 100% penuh (360g), 10,16 cm = 0% kosong (10,0 cm = ~2%)
  const distCm = (appState.foodDistanceCm !== undefined && appState.foodDistanceCm !== null && !isNaN(appState.foodDistanceCm))
    ? parseFloat(appState.foodDistanceCm) : 3.3;

  let storagePercent;
  if (appState.foodLevelPercent !== undefined && appState.foodLevelPercent !== null && !isNaN(appState.foodLevelPercent)) {
    storagePercent = Math.max(0, Math.min(100, Math.round(appState.foodLevelPercent)));
  } else {
    // Formula otomatis dari jarak pantul sensor jika persen belum ada: 2,1 cm -> 100%, 10,16 cm -> 0%
    const calculatedPct = ((10.16 - distCm) / (10.16 - 2.1)) * 100;
    storagePercent = Math.max(0, Math.min(100, Math.round(calculatedPct)));
  }

  // Estimasi gram otomatis langsung disinkronkan ke storageRemaining dari sensor ultrasonik
  const maxCapacity = appState.storageCapacity || 360;
  const estGrams = Math.round((storagePercent / 100) * maxCapacity);
  appState.storageRemaining = estGrams;
  appState.foodLevelPercent = storagePercent;

  // Tampilkan jarak ultrasonik (cm) sebagai nilai utama dan persentase di sisi kanan progress bar
  storageGramsEl.textContent = distCm.toFixed(1).replace('.', ',');
  if (storageUnitEl) storageUnitEl.textContent = 'cm';
  if (storageDistanceBadge) storageDistanceBadge.textContent = `(${storagePercent}%)`;
  if (storagePercentRightEl) storagePercentRightEl.textContent = `${storagePercent}%`;

  if (storageSensorInfo) {
    storageSensorInfo.textContent = `(${storagePercent}% terisi)`;
  }

  storageBarEl.style.width = `${storagePercent}%`;

  if (storagePercent <= 15) {
    if (storageStatusEl) {
      storageStatusEl.className = 'status-pill status-alert';
      storageStatusEl.textContent = distCm >= 10.16 ? `Tabung Kosong (${storagePercent}%)` : `Kritis (${storagePercent}%)`;
    }
    storageBarEl.style.backgroundColor = '#cc2e2e';
  } else if (storagePercent <= 30) {
    if (storageStatusEl) {
      storageStatusEl.className = 'status-pill status-warn';
      storageStatusEl.textContent = `Tersisa ${storagePercent}%`;
    }
    storageBarEl.style.backgroundColor = '#c07718';
  } else {
    if (storageStatusEl) {
      storageStatusEl.className = 'status-pill status-safe';
      storageStatusEl.textContent = `Kapasitas ${storagePercent}%`;
    }
    storageBarEl.style.backgroundColor = '#187a7c';
  }

  // Perbarui Diagram Perbandingan Pakan
  renderFeedChart();
}

// ========================================================
// 7. LOGIKA PEMBERIAN PAKAN (DISPENSER) & JEDA 5 MENIT
// ========================================================

// Durasi jeda tombol pakan manual: 5 Menit (5 * 60 * 1000 ms)
const FEED_COOLDOWN_MINUTES = 5;
const FEED_COOLDOWN_MS = FEED_COOLDOWN_MINUTES * 60 * 1000;

/**
 * Menghitung sisa waktu jeda pakan manual dalam milidetik
 */
function getFeedCooldownRemaining() {
  const lastTime = Number(appState.lastManualFeedTimestamp) || 0;
  if (!lastTime) return 0;
  const elapsed = Date.now() - lastTime;
  const remaining = FEED_COOLDOWN_MS - elapsed;
  return remaining > 0 ? remaining : 0;
}

/**
 * Cek apakah tombol pakan manual sedang dalam masa jeda 5 menit
 */
function isFeedOnCooldown() {
  return getFeedCooldownRemaining() > 0;
}

/**
 * Format milidetik ke string menit, detik (contoh: "04m 45d")
 */
function formatCooldownTimer(ms) {
  if (ms <= 0) return '00m 00d';
  const totalSeconds = Math.ceil(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hours > 0) return `${pad(hours)}j ${pad(minutes)}m ${pad(seconds)}d`;
  return `${pad(minutes)}m ${pad(seconds)}d`;
}

/**
 * Memperbarui tampilan tombol dan notifikasi jeda pakan manual secara real-time
 */
function updateFeedButtonCooldownUI() {
  if (!btnDispenseFeed) return;

  // Jangan ubah tombol jika sedang dalam proses penuangan servo aktif
  if (feedActionProgress && feedActionProgress.style.display === 'flex') {
    return;
  }

  const remaining = getFeedCooldownRemaining();
  const onCooldown = remaining > 0;

  if (onCooldown) {
    btnDispenseFeed.disabled = true;
    btnDispenseFeed.classList.add('btn-cooldown');
    btnDispenseFeed.innerHTML = `<span>Jeda Pakan: ${formatCooldownTimer(remaining)}</span>`;

    if (feedCooldownBox) {
      feedCooldownBox.style.display = 'block';
    }
    if (cooldownTimerBadge) {
      cooldownTimerBadge.textContent = formatCooldownTimer(remaining);
    }
    if (cooldownLastTime && appState.lastManualFeedTimestamp) {
      const feedDate = new Date(appState.lastManualFeedTimestamp);
      cooldownLastTime.textContent = feedDate.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
  } else {
    btnDispenseFeed.disabled = false;
    btnDispenseFeed.classList.remove('btn-cooldown');
    btnDispenseFeed.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10l1 3v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7l1-3z"></path><path d="M9 4V2h6v2"></path><circle cx="10" cy="14" r="1"></circle><circle cx="14" cy="14" r="1"></circle><circle cx="12" cy="11.5" r="1"></circle></svg><span>Keluarkan Pakan</span>`;

    if (feedCooldownBox) {
      feedCooldownBox.style.display = 'none';
    }
  }
}

/**
 * Eksekusi pengeluaran pakan (manual maupun dari jadwal)
 */
async function dispenseFeed(grams, source = 'Manual', cycles = 3) {
  // Jika dipicu manual dan masih dalam periode jeda 5 menit, tolak
  if (source === 'Manual' && isFeedOnCooldown()) {
    const rem = getFeedCooldownRemaining();
    alert(`Pakan manual masih dalam masa jeda!\nSisa waktu: ${formatCooldownTimer(rem)}.\nJeda 5 menit diterapkan demi menjaga kesehatan ikan & kualitas air kolam.`);
    return false;
  }

  if (appState.mode === 'firebase' && !espIsLive) {
    const msg = espConnectionState === 'checking'
      ? 'Sedang memeriksa koneksi ESP32. Tunggu beberapa detik hingga status ESP32 Online sebelum memberi pakan.'
      : 'ESP32 sedang Offline! Perintah pakan tidak dikirim ke Firebase agar tidak tertahan dan keluar sendiri saat alat baru dinyalakan.';
    if (source === 'Manual') {
      alert(msg);
    } else {
      console.warn(`[Jadwal Dibatalkan] ${msg} (${source})`);
    }
    return false;
  }

  if (source === 'Manual' && appState.foodLevelPercent <= 7) {
    const allowTest = confirm(`Sensor ultrasonik mendeteksi level pakan tabung kritis/kosong (${appState.foodLevelPercent}%).\n\nApakah Anda ingin tetap membuka servo dispenser untuk pengujian alat?`);
    if (!allowTest) return false;
  }

  const durationSec = calcFeedDurationSec(grams);
  const durationMs = Math.max(500, Math.min(30000, Math.round(durationSec * 1000)));
  const servoCycles = (cycles >= 1 && cycles <= 10) ? Math.round(cycles) : 3;

  // Tampilkan loading / status servo
  isServoDispensingNow = true;
  updateDeviceStatusPanel();
  feedActionProgress.style.display = 'flex';
  btnDispenseFeed.disabled = true;
  feedActionStatusText.textContent = source === 'Manual'
    ? 'Menggerakkan servo 3 kali mengeluarkan pakan...'
    : `Membuka katup pakan (${formatFeedDuration(grams)}, ${source})...`;

  let success = false;

  if (appState.mode === 'firebase') {
    // Mode Firebase: Kirim perintah pakan ke Backend PHP / Laravel (dengan Fallback Direct REST)
    try {
      let url = appState.firebaseApiUrl || 'backend-php/api.php';
      if (url.includes('.php')) {
        url += (url.includes('?') ? '&' : '?') + 'action=feed';
      } else {
        url = url.replace(/\/$/, '') + '/feed';
      }

      let resData = null;
      let ok = false;

      // Jika dibuka lewat web server HTTP/HTTPS, coba kirim ke backend PHP / Laravel
      if (window.location.protocol.startsWith('http')) {
        try {
          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              grams: grams,
              source: source,
              duration_sec: durationSec,
              duration_ms: durationMs,
              servo_cycles: servoCycles
            })
          });
          if (response.ok) {
            resData = await response.json();
            ok = true;
          }
        } catch (backendErr) {
          ok = false;
        }
      }

      // Jika server PHP lokal belum menyala atau dibuka via file://, kirim langsung ke Firebase Cloud
      if (!ok) {
        console.warn('Backend server lokal belum aktif, mengirim trigger langsung ke Firebase Cloud...');
        const directUrl = `${FIREBASE_CONFIG.databaseURL}/pond/control.json?auth=${FIREBASE_CONFIG.apiKey}`;
        const directRes = await fetch(directUrl, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trigger_feed: true,
            dispense_gram: grams,
            duration_sec: durationSec,
            duration_ms: durationMs,
            servo_cycles: servoCycles,
            source: source,
            requested_at: new Date().toISOString(),
            last_feed_time: new Date().toLocaleTimeString('id-ID')
          })
        });
        ok = directRes.ok;
        resData = { success: ok };

        // Sinkronkan juga akumulasi Pakan Hari Ini ke node sensors Firebase
        if (ok) {
          ensureTodayFeedState();
          const nextFeedToday = Math.max(0, Number(appState.feedToday) || 0) + grams;
          const nextFeedCount = Math.max(0, Number(appState.feedCountToday) || 0) + 1;
          const nextTarget = computeDailyFeedTarget();
          const sensorsUrl = `${FIREBASE_CONFIG.databaseURL}/pond/sensors.json?auth=${FIREBASE_CONFIG.apiKey}`;
          fetch(sensorsUrl, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              feed_today: nextFeedToday,
              feed_target: nextTarget,
              feed_count_today: nextFeedCount,
              feed_date: getTodayDateKey()
            })
          }).catch(() => { });
        }
      }

      if (ok && resData && resData.success !== false) {
        success = true;
      } else {
        throw new Error(resData?.message || 'Gagal mengirim trigger pakan ke Firebase');
      }
    } catch (err) {
      console.error('Gagal mengirim pakan ke Firebase:', err);
      alert(`Gagal mengirim perintah pakan ke Firebase (${err.message}). Pakan hari ini tidak dicatat karena perintah gagal terkirim.`);
      success = false;
    }
  } else if (appState.mode === 'hardware') {
    // Mode Hardware: Kirim request HTTP ke Arduino / ESP32
    try {
      const sep = appState.feedApiUrl.includes('?') ? '&' : '?';
      const baseFeedUrl = appState.feedApiUrl.endsWith('=')
        ? `${appState.feedApiUrl}${durationSec}`
        : `${appState.feedApiUrl}${sep}duration_sec=${durationSec}`;
      const url = `${baseFeedUrl}&duration_ms=${durationMs}&servo_cycles=${servoCycles}`;
      const response = await fetch(url, { method: 'GET', mode: 'cors' });
      if (response.ok) {
        success = true;
      } else {
        throw new Error(`HTTP Status ${response.status}`);
      }
    } catch (err) {
      console.error('Gagal menghubungi ESP32/Arduino:', err);
      alert(`Gagal menghubungi ESP32/Arduino (${err.message}). Periksa koneksi alat, pakan hari ini tidak dicatat.`);
      success = false;
    }
  } else {
    // Mode Simulasi: Beri jeda sesuai durasi putaran servo
    await new Promise(r => setTimeout(r, Math.max(1000, durationMs)));
    success = true;
  }

  if (success) {
    ensureTodayFeedState();
    // Hitung pengurangan di tabung & penambahan hari ini
    appState.storageRemaining = Math.max(0, appState.storageRemaining - grams);
    appState.foodLevelPercent = Math.min(100, Math.max(0, Math.round((appState.storageRemaining / appState.storageCapacity) * 100)));
    appState.foodDistanceCm = Math.min(10.16, 10.16 - (appState.foodLevelPercent / 100.0) * (10.16 - 2.1));
    appState.feedToday = Math.max(0, Number(appState.feedToday) || 0) + grams;
    appState.feedCountToday = Math.max(0, Number(appState.feedCountToday) || 0) + 1;
    if (source === 'Manual') {
      appState.feedManualToday = Math.max(0, Number(appState.feedManualToday) || 0) + grams;
      appState.feedManualCountToday = Math.max(0, Number(appState.feedManualCountToday) || 0) + 1;
    }

    // Catat waktu pakan manual untuk mengaktifkan jeda 5 menit & reset penundaan fuzzy
    appState.fuzzyDelayStartedAt = 0;
    if (source === 'Manual') {
      appState.lastManualFeedTimestamp = Date.now();
    }

    saveState();
    renderFeedMetrics();
    renderWaterTextSummary();

    feedActionStatusText.textContent = source === 'Manual'
      ? 'Servo bergerak 3 kali mengeluarkan pakan...'
      : `Servo membuka katup (${formatFeedDuration(grams)})...`;
    setTimeout(() => {
      feedActionStatusText.textContent = source === 'Manual'
        ? 'Berhasil! Servo selesai bergerak 3 kali.'
        : `Berhasil! Pakan selesai dituangkan (${formatFeedDuration(grams)}).`;
      setTimeout(() => {
        feedActionProgress.style.display = 'none';
        isServoDispensingNow = false;
        updateDeviceStatusPanel();
        updateFeedButtonCooldownUI();
      }, 1500);
    }, durationMs);

    return true;
  } else {
    feedActionProgress.style.display = 'none';
    isServoDispensingNow = false;
    updateDeviceStatusPanel();
    updateFeedButtonCooldownUI();
    return false;
  }
}

// ========================================================
// 8. JADWAL PAKAN OTOMATIS
// ========================================================

/**
 * Skala konversi internal tetap (10 unit = 1 detik bukaan servo)
 */
function getFeederGramPerSec() {
  return 10;
}

/**
 * Menghitung durasi bukaan servo (detik) dari nilai jadwal/porsi
 */
function calcFeedDurationSec(grams) {
  const g = Math.max(1, parseFloat(grams) || 25);
  return parseFloat((g / 10).toFixed(2));
}

/**
 * Format durasi bukaan servo (detik)
 */
function formatFeedDuration(grams) {
  const sec = calcFeedDurationSec(grams);
  return `${sec.toString().replace('.', ',')} detik`;
}

/**
 * Menyelaraskan teks opsi dropdown Tambah Jadwal dalam satuan detik
 */
function updateScheduleDurationLabels() {
  if (!newScheduleGrams) return;
  Array.from(newScheduleGrams.options).forEach(opt => {
    const g = parseInt(opt.value, 10);
    if (!isNaN(g) && g > 0) {
      opt.textContent = formatFeedDuration(g);
    }
  });
}

let editingScheduleId = null;

function getSchedulePeriodLabel(timeStr) {
  const hour = parseInt((timeStr || '12:00').split(':')[0], 10);
  if (hour >= 4 && hour < 11) return 'Pagi';
  if (hour >= 11 && hour < 15) return 'Siang';
  if (hour >= 15 && hour < 19) return 'Sore';
  return 'Malam';
}

function getMinutesUntilTime(timeStr, nowDate) {
  const parts = (timeStr || '00:00').split(':');
  const targetH = parseInt(parts[0], 10) || 0;
  const targetM = parseInt(parts[1], 10) || 0;
  const nowTotal = nowDate.getHours() * 60 + nowDate.getMinutes();
  const targetTotal = targetH * 60 + targetM;
  return targetTotal - nowTotal;
}

function formatAlarmCountdown(diffMins) {
  const mins = diffMins < 0 ? diffMins + 24 * 60 : diffMins;
  if (mins === 0) return 'sekarang';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h} jam ${m} mnt`;
  if (h > 0) return `${h} jam`;
  return `${m} mnt`;
}

function renderScheduleAlarmSummary(nowDate = new Date()) {
  if (!scheduleAlarmSummaryEl) return;

  const todayLabel = nowDate.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short' });
  const totalCount = Array.isArray(appState.schedules) ? appState.schedules.length : 0;
  const activeSchedules = Array.isArray(appState.schedules)
    ? [...appState.schedules].filter(s => s && s.enabled).sort((a, b) => a.time.localeCompare(b.time))
    : [];

  if (totalCount === 0 || activeSchedules.length === 0) {
    scheduleAlarmSummaryEl.innerHTML = `
      <div class="schedule-alarm-banner-left">
        <span class="schedule-alarm-icon" aria-hidden="true">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"></path>
            <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
          </svg>
        </span>
        <div>
          <div class="schedule-alarm-title">Jadwal Pakan Hari Ini &bull; ${todayLabel}</div>
          <div class="schedule-alarm-sub">Tidak ada alarm pakan aktif. Aktifkan atau tambah jadwal baru.</div>
        </div>
      </div>
      <span class="schedule-alarm-pill">0 / ${totalCount} aktif</span>
    `;
    return;
  }

  const currentHM = nowDate.toTimeString().substring(0, 5);
  const remainingToday = activeSchedules.filter(s => s.time >= currentHM);
  const nextSchedule = remainingToday[0] || activeSchedules[0];
  const isToday = remainingToday.length > 0;
  const diffMins = getMinutesUntilTime(nextSchedule.time, nowDate);
  const countdownText = formatAlarmCountdown(diffMins);
  const fuzzyPlan = getFuzzyFeedPlan(appState.sugenoScore);
  const nextFuzzyUnits = calcFuzzyDispenseUnits(nextSchedule.grams, fuzzyPlan);
  const subText = isToday
    ? (diffMins === 0
        ? `Alarm berbunyi sekarang (${nextSchedule.time} • Fuzzy: ${formatFeedDuration(nextFuzzyUnits)})`
        : `Alarm berikutnya dalam ${countdownText} (${nextSchedule.time} • Fuzzy: ${formatFeedDuration(nextFuzzyUnits)})`)
    : `Semua jadwal hari ini selesai • Berikutnya ${nextSchedule.time} besok (Fuzzy: ${formatFeedDuration(nextFuzzyUnits)})`;

  scheduleAlarmSummaryEl.innerHTML = `
    <div class="schedule-alarm-banner-left">
      <span class="schedule-alarm-icon" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="13" r="8"></circle>
          <path d="M12 9v4l2 2"></path>
          <path d="M5 3 2 6"></path>
          <path d="m22 6-3-3"></path>
        </svg>
      </span>
      <div>
        <div class="schedule-alarm-title">Jadwal Pakan Hari Ini &bull; ${todayLabel}</div>
        <div class="schedule-alarm-sub">${subText}</div>
      </div>
    </div>
    <span class="schedule-alarm-pill">${activeSchedules.length} aktif &bull; ${remainingToday.length} tersisa</span>
  `;
}

function renderSchedules() {
  const now = new Date();
  const currentHM = now.toTimeString().substring(0, 5);
  renderScheduleAlarmSummary(now);

  scheduleListContainer.innerHTML = '';

  if (appState.schedules.length === 0) {
    scheduleListContainer.innerHTML = '<p class="section-desc" style="text-align:center;">Belum ada jadwal pakan aktif.</p>';
    return;
  }

  // Urutkan jadwal berdasarkan jam
  appState.schedules.sort((a, b) => a.time.localeCompare(b.time));

  const nextTodayItem = appState.schedules.find(s => s.enabled && s.time >= currentHM) || null;
  const fuzzyScore = (appState.sugenoScore !== null && appState.sugenoScore !== undefined && !isNaN(appState.sugenoScore))
    ? parseFloat(appState.sugenoScore) : 0.88;
  const fuzzyPlan = getFuzzyFeedPlan(fuzzyScore);

  appState.schedules.forEach(item => {
    // Pastikan takaran pakan selalu bilangan bulat yang aman
    item.grams = Math.max(5, Math.round(parseFloat(item.grams) || 25));

    const isEditing = (editingScheduleId === item.id);
    const itemEl = document.createElement('div');

    if (isEditing) {
      itemEl.className = 'schedule-item editing';
      itemEl.innerHTML = `
        <div class="schedule-edit-form">
          <div class="schedule-edit-title">
            <span>Edit Jam Jadwal</span>
          </div>
          <div class="schedule-edit-inputs">
            <div class="schedule-edit-field">
              <label for="editScheduleTime_${item.id}">Jam Pakan:</label>
              <input type="time" id="editScheduleTime_${item.id}" class="edit-schedule-time" value="${item.time}">
            </div>
          </div>
          <div class="schedule-edit-actions">
            <button class="btn btn-primary btn-sm btn-save-inline-schedule" data-id="${item.id}">✓ Simpan Perubahan</button>
            <button class="btn btn-outline btn-sm btn-cancel-inline-schedule" data-id="${item.id}">✕ Batal</button>
          </div>
        </div>
      `;
    } else {
      const periodLabel = getSchedulePeriodLabel(item.time);
      const diffMins = getMinutesUntilTime(item.time, now);
      const isNext = nextTodayItem && nextTodayItem.id === item.id;
      const isPassed = item.enabled && diffMins < 0;

      let statusBadgeHtml = '';
      if (!item.enabled) {
        statusBadgeHtml = '<span class="schedule-today-badge badge-inactive">Nonaktif</span>';
      } else if (diffMins === 0) {
        statusBadgeHtml = '<span class="schedule-today-badge badge-next">Berjalan Sekarang</span>';
      } else if (isNext) {
        statusBadgeHtml = `<span class="schedule-today-badge badge-next">Berikutnya &bull; ${formatAlarmCountdown(diffMins)}</span>`;
      } else if (diffMins > 0) {
        statusBadgeHtml = `<span class="schedule-today-badge badge-upcoming">Hari Ini &bull; ${formatAlarmCountdown(diffMins)}</span>`;
      } else {
        statusBadgeHtml = '<span class="schedule-today-badge badge-passed">Sudah Lewat</span>';
      }

      const fuzzyAdjustedUnits = calcFuzzyDispenseUnits(item.grams, fuzzyPlan);
      const fuzzyInfoText = item.enabled
        ? `Pengeluaran Pakan Fuzzy: <strong>${formatFeedDuration(fuzzyAdjustedUnits)}</strong> (${fuzzyPlan.cycles} siklus)`
        : 'Alarm dijeda';

      itemEl.className = `schedule-item ${item.enabled ? (isNext ? 'alarm-next' : (isPassed ? 'alarm-passed' : '')) : 'disabled'}`;
      itemEl.innerHTML = `
        <div class="schedule-alarm-main">
          <div class="schedule-alarm-top">
            <span class="schedule-time-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="13" r="8"></circle>
                <path d="M12 9v4l2 2"></path>
                <path d="M5 3 2 6"></path>
                <path d="m22 6-3-3"></path>
              </svg>
              <span class="schedule-time alarm-clock">${item.time}</span>
            </span>
            <span class="schedule-period-tag">${periodLabel}</span>
            ${statusBadgeHtml}
          </div>
          <div class="schedule-alarm-meta">
            <span class="schedule-fuzzy-note">${fuzzyInfoText}</span>
          </div>
        </div>
        <div class="schedule-actions">
          <span class="schedule-status-label ${item.enabled ? '' : 'inactive'}">${item.enabled ? 'Aktif' : 'Nonaktif'}</span>
          <label class="switch" title="${item.enabled ? 'Nonaktifkan' : 'Aktifkan'}">
            <input type="checkbox" ${item.enabled ? 'checked' : ''} data-id="${item.id}" class="schedule-toggle">
            <span class="slider"></span>
          </label>
          <button type="button" class="btn-schedule-subtle btn-edit-schedule" data-id="${item.id}" title="Edit Jam Jadwal" aria-label="Edit jadwal">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9"></path>
              <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
            </svg>
          </button>
          <button type="button" class="btn-schedule-subtle btn-delete-schedule" data-id="${item.id}" title="Hapus Jadwal" aria-label="Hapus jadwal">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>
      `;
    }

    scheduleListContainer.appendChild(itemEl);
  });

  // Event listener tombol edit inline
  document.querySelectorAll('.btn-edit-schedule').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const id = parseInt(e.currentTarget.dataset.id, 10);
      editingScheduleId = id;
      renderSchedules();
    });
  });

  document.querySelectorAll('.schedule-grams').forEach(el => {
    el.addEventListener('click', (e) => {
      const id = parseInt(e.currentTarget.dataset.id, 10);
      if (id) {
        editingScheduleId = id;
        renderSchedules();
      }
    });
  });

  document.querySelectorAll('.btn-save-inline-schedule').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const id = parseInt(e.currentTarget.dataset.id, 10);
      const targetItem = appState.schedules.find(s => s.id === id);
      if (!targetItem) return;

      const timeInput = document.getElementById(`editScheduleTime_${id}`);
      if (!timeInput) return;

      const newTime = timeInput.value;

      if (!newTime) {
        alert('Harap pilih jam pakan yang valid!');
        return;
      }

      // Cek bentrok jam dengan jadwal lain
      const clash = appState.schedules.find(s => s.id !== id && s.time === newTime);
      if (clash) {
        if (!confirm(`Sudah ada jadwal lain pada jam ${newTime}.\nApakah Anda ingin tetap menyimpan perubahan jam ini?`)) {
          return;
        }
      }

      targetItem.time = newTime;
      targetItem.grams = Math.max(25, Math.round(parseFloat(targetItem.grams) || 25));
      editingScheduleId = null;

      saveState();
      renderSchedules();
      updateNextScheduleBadge();
      renderFeedChart();
      syncSchedulesToCloud();
    });
  });

  document.querySelectorAll('.btn-cancel-inline-schedule').forEach(btn => {
    btn.addEventListener('click', () => {
      editingScheduleId = null;
      renderSchedules();
    });
  });

  // Event listener tombol toggle & hapus
  document.querySelectorAll('.schedule-toggle').forEach(input => {
    input.addEventListener('change', (e) => {
      const id = parseInt(e.target.dataset.id, 10);
      const schedule = appState.schedules.find(s => s.id === id);
      if (schedule) {
        schedule.enabled = e.target.checked;
        saveState();
        renderSchedules();
        updateNextScheduleBadge();
        syncSchedulesToCloud();
      }
    });
  });

  document.querySelectorAll('.btn-delete-schedule').forEach(btn => {
    btn.addEventListener('click', (e) => {
      const id = parseInt(e.currentTarget.dataset.id, 10);
      appState.schedules = appState.schedules.filter(s => s.id !== id);
      if (editingScheduleId === id) editingScheduleId = null;
      saveState();
      renderSchedules();
      updateNextScheduleBadge();
      renderFeedChart();
      syncSchedulesToCloud();
    });
  });
}

let lastScheduleLocalEditAt = 0;

async function syncSchedulesToCloud() {
  lastScheduleLocalEditAt = Date.now();
  if (appState.mode !== 'firebase') return;
  try {
    if (window.location.protocol.startsWith('http')) {
      let url = appState.firebaseApiUrl || 'backend-php/api.php';
      if (url.includes('.php')) {
        url += (url.includes('?') ? '&' : '?') + 'action=schedules';
      } else {
        url = url.replace(/\/$/, '') + '/schedules';
      }
      await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schedules: appState.schedules })
      }).catch(() => { });
    }
    if (FIREBASE_CONFIG && FIREBASE_CONFIG.databaseURL) {
      const directUrl = `${FIREBASE_CONFIG.databaseURL}/pond/schedules.json?auth=${FIREBASE_CONFIG.apiKey}`;
      await fetch(directUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(appState.schedules)
      }).catch(() => { });
    }
  } catch (err) {
    console.warn('Gagal sinkron jadwal ke cloud:', err);
  }
}

function updateNextScheduleBadge() {
  const now = new Date();
  const currentHM = now.toTimeString().substring(0, 5); // "HH:MM"

  // Cari jadwal hari ini yang belum lewat
  const activeSchedules = appState.schedules.filter(s => s.enabled);
  if (activeSchedules.length === 0) {
    nextFeedScheduleBadgeEl.textContent = 'Tidak Ada Jadwal Aktif';
    return;
  }

  // Urutkan jadwal aktif berdasarkan urutan jam
  const sortedActive = [...activeSchedules].sort((a, b) => a.time.localeCompare(b.time));
  const upcoming = sortedActive.find(s => s.time > currentHM);
  const fuzzyPlan = getFuzzyFeedPlan(appState.sugenoScore);
  if (upcoming) {
    const fuzzyUnits = calcFuzzyDispenseUnits(upcoming.grams, fuzzyPlan);
    nextFeedScheduleBadgeEl.textContent = `${upcoming.time} (Fuzzy: ${formatFeedDuration(fuzzyUnits)})`;
  } else {
    // Lewat semua hari ini, tampilkan jadwal yang paling awal besok
    const fuzzyUnits = calcFuzzyDispenseUnits(sortedActive[0].grams, fuzzyPlan);
    nextFeedScheduleBadgeEl.textContent = `${sortedActive[0].time} (Fuzzy: ${formatFeedDuration(fuzzyUnits)} - Besok)`;
  }

  if (typeof renderWaterTextSummary === 'function') {
    renderWaterTextSummary();
  }
  if (typeof renderFeedMetrics === 'function') {
    renderFeedMetrics();
  }
}

const MAX_FUZZY_DELAY_MS = 24 * 60 * 60 * 1000; // Batas maksimal tunda pakan 24 jam

/**
 * Menentukan rencana porsi bertingkat & failsafe darurat berdasarkan skor Fuzzy Sugeno
 */
function getFuzzyFeedPlan(score) {
  const s = (score !== null && score !== undefined && !isNaN(score)) ? parseFloat(score) : 0.88;
  if (s >= 0.75) {
    return { cycles: 3, ratio: 1.2, label: 'Porsi Penuh 120%', delayed: false, isFailsafe: false };
  }
  if (s >= 0.50) {
    return { cycles: 2, ratio: 0.9, label: 'Porsi Optimal ~90%', delayed: false, isFailsafe: false };
  }
  if (s >= 0.35) {
    return { cycles: 2, ratio: 0.65, label: 'Waspada Air ~65%', delayed: false, isFailsafe: false };
  }

  return { cycles: 1, ratio: 0.55, label: 'Waspada Kritis (Porsi Minimal ~55%)', delayed: false, isFailsafe: false };
}

/**
 * Menghitung durasi/unit pengeluaran pakan hasil Fuzzy Sugeno dengan sedikit tambahan durasi aman
 */
function calcFuzzyDispenseUnits(baseUnits, plan) {
  const base = Math.max(25, Math.round(parseFloat(baseUnits) || 25));
  const p = plan || getFuzzyFeedPlan(appState.sugenoScore);
  return Math.max(12, Math.round(base * p.ratio));
}

/**
 * Menghasilkan label keputusan Fuzzy Sugeno secara konsisten dengan pengaman porsi bertingkat
 */
function resolveFuzzyDecisionText(score, temp, minT, maxT, foodPct) {
  const failsafeDue = appState.fuzzyDelayStartedAt > 0 && (Date.now() - appState.fuzzyDelayStartedAt >= MAX_FUZZY_DELAY_MS);
  if (foodPct !== undefined && foodPct <= 7) {
    return 'Pakan Habis / Kritis (Proteksi Katup)';
  }
  if (score >= 0.75) return 'Sangat Layak (Porsi Penuh 120%)';
  if (score >= 0.50) return 'Cukup Layak (Porsi Optimal ~90%)';
  if (score >= 0.35) return 'Waspada Air (~65%)';
  if (failsafeDue) return 'Failsafe Darurat (Porsi Minimal ~55%)';
  if (temp > maxT) return 'Waspada Kritis (~55%): Suhu Air Terlalu Hangat';
  if (temp < minT) return 'Waspada Kritis (~55%): Suhu Air Terlalu Dingin';
  return 'Waspada Kritis (~55%): Air Kolam Sedang Keruh';
}

/**
 * Pengecekan otomatis jam jadwal pakan (menerapkan porsi bertingkat Fuzzy Sugeno)
 */
function checkScheduledFeed(nowDate) {
  const currentHM = nowDate.toTimeString().substring(0, 5); // "HH:MM"

  // Hindari eksekusi berulang dalam menit yang sama
  if (lastTriggeredScheduleMinute === currentHM) return;

  const matchSchedule = appState.schedules.find(s => s.enabled && s.time === currentHM);
  if (matchSchedule) {
    lastTriggeredScheduleMinute = currentHM;
    const plan = getFuzzyFeedPlan(appState.sugenoScore);

    if (plan.delayed) {
      if (!appState.fuzzyDelayStartedAt) {
        appState.fuzzyDelayStartedAt = Date.now();
        saveState();
      }
      console.warn(`Jadwal jam ${currentHM} ditunda oleh pengaman Fuzzy Sugeno (Skor ${(appState.sugenoScore || 0).toFixed(2)} < 0.35).`);
      renderWaterTextSummary();
      return;
    }

    const adjustedGrams = calcFuzzyDispenseUnits(matchSchedule.grams, plan);
    console.log(`Menjalankan jadwal pakan otomatis jam ${currentHM}: ${formatFeedDuration(adjustedGrams)} (${plan.label}, ${plan.cycles} siklus).`);
    dispenseFeed(adjustedGrams, `Jadwal Jam ${currentHM} (${plan.label})`, plan.cycles);
  }
}

// ========================================================
// 10. PEMANTAUAN KUALITAS AIR BERBASIS TEKS (PENGGANTI GRAFIK)
// ========================================================

/**
 * Menentukan status kondisi air dan keterangan teks (disesuaikan dengan tipe ikan aktif)
 */
function getWaterCondition(temp, turb) {
  const activeFish = getActiveFish();
  const minT = activeFish.tempMin || 24;
  const maxT = activeFish.tempMax || 28;
  const maxTurb = activeFish.turbidityMax || 30;

  // Jika sensor suhu tidak terdeteksi (-127C / lepas)
  if (temp === null || temp === undefined || isNaN(temp)) {
    return {
      title: 'Peringatan: Sensor Suhu Belum Terdeteksi',
      badge: 'Sensor Suhu Terputus',
      dotClass: 'alert',
      pillClass: 'status-alert',
      statusLabel: 'Suhu Error',
      desc: `Sensor DS18B20 tidak terdeteksi pada ESP32 (Kekeruhan: ${turb}%). Periksa kabel pin GPIO 4 dan resistor pull-up 4.7k ohm.`
    };
  }

  if (turb > maxTurb + 15 || temp > maxT + 2.5 || temp < minT - 2.5) {
    return {
      title: `Peringatan: Kondisi Air Kolam Kritis untuk ${activeFish.name}!`,
      badge: 'Perlu Tindakan',
      dotClass: 'alert',
      pillClass: 'status-alert',
      statusLabel: 'Kritis / Waspada',
      desc: `Suhu ${temp.toFixed(1)}°C dan kekeruhan ${turb}% berisiko bagi kesehatan ${activeFish.name}. Standar ideal: suhu ${minT}-${maxT}°C, kekeruhan < ${maxTurb}%. Segera sirkulasi/kuras air dan tunda pemberian pakan.`
    };
  } else if (turb > maxTurb || temp < minT || temp > maxT) {
    return {
      title: `Kondisi Air Memerlukan Perhatian (${activeFish.name})`,
      badge: 'Perlu Pengawasan',
      dotClass: 'warn',
      pillClass: 'status-warn',
      statusLabel: 'Perlu Pantauan',
      desc: `Parameter air berada di luar rentang ideal ${activeFish.name} (Suhu saat ini: ${temp.toFixed(1)}°C [Ideal: ${minT}-${maxT}°C], Kekeruhan: ${turb}% [Maks: < ${maxTurb}%]). Amati keaktifan ikan dan pastikan filtrasi bekerja baik.`
    };
  } else {
    return {
      title: `Kondisi Air Kolam Sangat Ideal untuk ${activeFish.name}`,
      badge: 'Kondisi Ideal',
      dotClass: '',
      pillClass: 'status-safe',
      statusLabel: 'Ideal & Aman',
      desc: `Suhu air (${temp.toFixed(1)}°C) dan tingkat kekeruhan (${turb}%) berada pada rentang ideal budidaya ${activeFish.name}. Ikan nyaman, sehat, dan dapat mengonsumsi pakan dengan lahap.`
    };
  }
}

/**
 * Memperbarui ringkasan teks terkini
 */
function renderWaterTextSummary() {
  const temp = appState.currentTemp;
  const turb = appState.currentTurbidity;
  const cond = getWaterCondition(temp, turb);
  const activeFish = getActiveFish();
  const minT = activeFish.tempMin || 24;
  const maxT = activeFish.tempMax || 28;
  const maxTurb = activeFish.turbidityMax || 30;

  if (waterStatusBadge) waterStatusBadge.textContent = cond.badge;
  if (waterSummaryDot) {
    waterSummaryDot.className = `status-indicator-dot ${cond.dotClass}`;
  }
  if (waterStatusSummaryTitle) waterStatusSummaryTitle.textContent = cond.title;
  if (waterStatusSummaryDesc) waterStatusSummaryDesc.textContent = cond.desc;

  if (waterTempSummaryText) {
    if (temp === null || isNaN(temp)) {
      waterTempSummaryText.innerHTML = `<span class="kp-value">-- °C</span><span class="kp-note kp-alert">Tidak terdeteksi — cek GPIO 4 &amp; resistor 4.7kΩ</span>`;
    } else {
      let tempNote = `Sesuai Standar Ideal (${minT} - ${maxT} °C)`;
      let noteClass = 'kp-safe';
      if (temp < minT) { tempNote = `Cenderung Dingin (< ${minT} °C)`; noteClass = 'kp-warn'; }
      else if (temp > maxT) { tempNote = `Hangat / Panas (> ${maxT} °C)`; noteClass = 'kp-warn'; }
      waterTempSummaryText.innerHTML = `<span class="kp-value">${temp.toFixed(1)} °C</span><span class="kp-note ${noteClass}">${tempNote}</span>`;
    }
  }

  if (waterTurbSummaryText) {
    let turbNote = `Air Jernih (< ${maxTurb}%)`;
    let noteClass = 'kp-safe';
    if (turb > maxTurb + 15) { turbNote = `Keruh Pekat (${turb}%) — Bahaya untuk ${activeFish.name}`; noteClass = 'kp-alert'; }
    else if (turb > maxTurb) { turbNote = `Mulai Sedikit Keruh (> ${maxTurb}%)`; noteClass = 'kp-warn'; }
    waterTurbSummaryText.innerHTML = `<span class="kp-value">${turb}%</span><span class="kp-note ${noteClass}">${turbNote}</span>`;
  }

  if (waterUltrasonicSummaryText) {
    const dist = (appState.foodDistanceCm !== null && appState.foodDistanceCm !== undefined && !isNaN(appState.foodDistanceCm)) ? parseFloat(appState.foodDistanceCm) : 3.3;
    const pct = (appState.foodLevelPercent !== null && appState.foodLevelPercent !== undefined && !isNaN(appState.foodLevelPercent)) ? parseFloat(appState.foodLevelPercent) : 85;
    let note = 'Stok Pakan Siap & Aman';
    let noteClass = 'kp-safe';
    if (pct <= 7) { note = 'Stok Pakan Kritis / Habis'; noteClass = 'kp-alert'; }
    else if (pct <= 30) { note = 'Stok Pakan Menipis'; noteClass = 'kp-warn'; }
    waterUltrasonicSummaryText.innerHTML = `<span class="kp-value">${dist.toFixed(1)} cm <small>(${Math.round(pct)}%)</small></span><span class="kp-note ${noteClass}">${note}</span>`;
  }

  if (waterFuzzySummaryText) {
    const score = (appState.sugenoScore !== null && appState.sugenoScore !== undefined && !isNaN(appState.sugenoScore)) ? parseFloat(appState.sugenoScore) : 0.88;
    const decision = appState.sugenoDecision || resolveFuzzyDecisionText(score, temp, minT, maxT, appState.foodLevelPercent);
    const scoreClass = score >= 0.50 ? 'kp-safe' : (score >= 0.35 ? 'kp-warn' : 'kp-alert');
    waterFuzzySummaryText.innerHTML = `<span class="kp-value">Skor <span class="kp-score ${scoreClass}">${score.toFixed(2)}</span></span><span class="kp-note">${decision}</span>`;
  }

  if (waterFuzzyNextFeedText) {
    const allSchedules = Array.isArray(appState.schedules)
      ? [...appState.schedules].sort((a, b) => (a.time || '').localeCompare(b.time || ''))
      : [];
    const activeSchedules = allSchedules.filter(s => s && s.enabled);

    if (allSchedules.length === 0) {
      waterFuzzyNextFeedText.innerHTML = `<span class="kp-value">Belum Ada Jadwal</span><span class="kp-note kp-warn">Tambah jadwal pada panel Jadwal Pakan Otomatis</span>`;
    } else if (activeSchedules.length === 0) {
      const chipsHtml = allSchedules.map(s => `<span class="fuzzy-schedule-chip is-off">${s.time} <small>(Nonaktif)</small></span>`).join('');
      waterFuzzyNextFeedText.innerHTML = `
        <span class="kp-value">Semua Jadwal Nonaktif (${allSchedules.length} jadwal)</span>
        <div class="fuzzy-schedule-chips">${chipsHtml}</div>
        <span class="kp-note kp-warn">Aktifkan jadwal pada panel Jadwal Pakan Otomatis</span>
      `;
    } else {
      const now = new Date();
      const currentHM = now.toTimeString().substring(0, 5);
      const upcoming = activeSchedules.find(s => s.time > currentHM);
      const nextSchedule = upcoming || activeSchedules[0];
      const nextTimeLabel = upcoming ? `${nextSchedule.time} (Hari Ini)` : `${nextSchedule.time} (Besok)`;

      const score = (appState.sugenoScore !== null && appState.sugenoScore !== undefined && !isNaN(appState.sugenoScore)) ? parseFloat(appState.sugenoScore) : 0.88;
      const foodPct = (appState.foodLevelPercent !== null && appState.foodLevelPercent !== undefined && !isNaN(appState.foodLevelPercent)) ? parseFloat(appState.foodLevelPercent) : 85;
      const plan = getFuzzyFeedPlan(score);
      const nextUnits = calcFuzzyDispenseUnits(nextSchedule.grams, plan);

      const chipsHtml = allSchedules.map(s => {
        const period = getSchedulePeriodLabel(s.time);
        if (!s.enabled) {
          return `<span class="fuzzy-schedule-chip is-off">${period} ${s.time} <small>(Nonaktif)</small></span>`;
        }
        const sUnits = calcFuzzyDispenseUnits(s.grams, plan);
        const isNextChip = s.id === nextSchedule.id;
        const isPassed = s.time <= currentHM;
        const chipCls = isNextChip ? 'is-next' : (isPassed ? 'is-passed' : '');
        const tag = isNextChip ? (upcoming ? 'Berikutnya' : 'Besok') : (isPassed ? 'Lewat' : 'Hari Ini');
        return `<span class="fuzzy-schedule-chip ${chipCls}">${period} ${s.time} &bull; ${formatFeedDuration(sUnits)} <small>(${tag})</small></span>`;
      }).join('');

      if (foodPct <= 7) {
        waterFuzzyNextFeedText.innerHTML = `
          <span class="kp-value">Berikutnya: ${nextTimeLabel} &bull; Ditunda (${activeSchedules.length}/${allSchedules.length} aktif)</span>
          <div class="fuzzy-schedule-chips">${chipsHtml}</div>
          <span class="kp-note kp-alert">Stok pakan habis/kritis (${Math.round(foodPct)}%) — proteksi katup aktif</span>
        `;
      } else {
        const noteClass = score < 0.35 ? 'kp-alert' : (plan.ratio >= 1 ? 'kp-safe' : 'kp-warn');
        waterFuzzyNextFeedText.innerHTML = `
          <span class="kp-value">Berikutnya: ${nextTimeLabel} &bull; ${formatFeedDuration(nextUnits)} <small>(${activeSchedules.length}/${allSchedules.length} aktif)</small></span>
          <div class="fuzzy-schedule-chips">${chipsHtml}</div>
          <span class="kp-note ${noteClass}">${plan.label} (${plan.cycles} siklus servo)</span>
        `;
      }
    }
  }
}

/**
 * Menampilkan riwayat pembacaan berkala dalam bentuk teks yang rapi
 */
function renderWaterReadingsList() {
  if (!waterReadingsList) return;
  waterReadingsList.innerHTML = '';

  if (!appState.waterReadings || appState.waterReadings.length === 0) {
    waterReadingsList.innerHTML = '<p class="section-desc" style="text-align:center; padding: 1rem;">Belum ada riwayat pembacaan sensor.</p>';
    return;
  }

  appState.waterReadings.forEach(item => {
    const row = document.createElement('div');
    row.className = 'reading-text-row';
    const tempDisplay = (item.temp !== null && item.temp !== '--' && !isNaN(item.temp)) ? `${item.temp}°C` : '--';
    row.innerHTML = `
      <div class="reading-time-col">
        <span class="reading-clock">${item.time}</span>
      </div>
      <div class="reading-info-col">
        <div class="reading-data">
          <span>Suhu: <strong>${tempDisplay}</strong></span>
          <span class="separator">•</span>
          <span>Kekeruhan: <strong>${item.turb}%</strong></span>
        </div>
      </div>
      <div class="reading-status-col">
        <span class="status-pill ${item.statusClass || 'status-safe'}">${item.statusText || 'Ideal'}</span>
      </div>
    `;
    waterReadingsList.appendChild(row);
  });
}

/**
 * Menambahkan catatan pembacaan baru ke daftar teks
 */
function addWaterReading(temp, turb, timeStr) {
  const cond = getWaterCondition(temp, turb);
  if (!appState.waterReadings) appState.waterReadings = [];

  const timeLabel = timeStr || new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  appState.waterReadings.unshift({
    time: timeLabel,
    temp: (temp !== null && !isNaN(temp)) ? parseFloat(temp.toFixed(1)) : '--',
    turb: Math.round(turb),
    statusText: cond.statusLabel,
    statusClass: cond.pillClass
  });

  // Pertahankan maksimal 12 baris teks terakhir agar ringkas dan cepat dimuat
  if (appState.waterReadings.length > 12) {
    appState.waterReadings.pop();
  }

  saveState();
  renderWaterReadingsList();
}

// ========================================================
// 11. MONITORING SENSOR & INTEGRASI ARDUINO
// ========================================================
// Pelacakan detak (heartbeat) ESP32 secara realtime agar indikator
// hanya berwarna hijau saat ESP32 benar-benar menyala & aktif mengirim data.
let espLastHeartbeatKey = null;
let espMonitorStartedAt = 0;
let espLastActiveAt = 0;
let espIsLive = false;
let espConnectionState = 'checking'; // 'checking' | 'online' | 'offline'
let espConnectionNote = null;

function extractEspUptimeSec(data) {
  if (!data || typeof data !== 'object') return null;
  if (data.uptime_sec !== undefined && data.uptime_sec !== null && !isNaN(Number(data.uptime_sec))) {
    return Number(data.uptime_sec);
  }
  if (typeof data.updated_at === 'string') {
    const match = data.updated_at.match(/\((\d+)s\)/);
    if (match) return Number(match[1]);
  }
  return null;
}

function buildEspHeartbeatKey(data) {
  if (!data || typeof data !== 'object') return null;
  const uptime = extractEspUptimeSec(data);
  const updatedAt = (typeof data.updated_at === 'string' && data.updated_at.trim()) ? data.updated_at.trim() : '';
  if (uptime === null && !updatedAt) return null;
  return `${uptime !== null ? uptime : ''}|${updatedAt}`;
}

function startSensorMonitoring() {
  if (dataFetchTimer) clearInterval(dataFetchTimer);

  // Reset pelacak heartbeat setiap kali monitoring dimulai / ganti mode
  espLastHeartbeatKey = null;
  espMonitorStartedAt = Date.now();
  espLastActiveAt = 0;
  espIsLive = false;
  updateConnectionBadge('checking');

  const intervalSec = (appState.mode === 'firebase' ? (appState.fbRefreshInterval || 3) : (appState.refreshInterval || 3)) * 1000;
  // ESP32 mengunggah data tiap 4 detik:
  // - Grace awal >= 10 detik untuk menunggu minimal 1-2 perubahan uptime_sec saat halaman dibuka
  // - Timeout aktif >= 14 detik sebelum beralih otomatis ke Offline jika ESP32 mati/terputus
  const initGraceMs = Math.max(10000, intervalSec * 2 + 4000);
  const offlineTimeoutMs = Math.max(14000, intervalSec * 3 + 5000);

  const fetchLoop = async () => {
    if (appState.mode === 'firebase') {
      // Mode Firebase: Ambil data sensor terkini dari Backend PHP / Laravel
      try {
        let endpoint = appState.firebaseApiUrl || 'backend-php/api.php';
        if (endpoint.includes('.php')) {
          endpoint += (endpoint.includes('?') ? '&' : '?') + 'action=status';
        } else {
          endpoint = endpoint.replace(/\/$/, '') + '/status';
        }

        let data = null;
        let isOk = false;

        // Coba hubungi backend PHP / Laravel terlebih dahulu (jika server lokal menyala)
        if (window.location.protocol.startsWith('http')) {
          try {
            const res = await fetch(endpoint, { cache: 'no-store' });
            if (res.ok) {
              const text = await res.text();
              try {
                data = JSON.parse(text);
                isOk = true;
              } catch (parseErr) {
                // Respons bukan JSON (misal file PHP mentah karena server PHP belum menyala)
                isOk = false;
              }
            }
          } catch (fetchErr) {
            isOk = false;
          }
        }

        // Jika server lokal PHP belum menyala atau dibuka langsung lewat file://,
        // gunakan Direct Firebase Cloud REST API secara otomatis!
        if (!isOk) {
          try {
            const directSensorsUrl = `${FIREBASE_CONFIG.databaseURL}/pond/sensors.json`;
            const directSchedulesUrl = `${FIREBASE_CONFIG.databaseURL}/pond/schedules.json`;
            const [directRes, schedRes] = await Promise.all([
              fetch(directSensorsUrl, { cache: 'no-store' }),
              fetch(directSchedulesUrl, { cache: 'no-store' }).catch(() => null)
            ]);
            if (directRes.ok) {
              const rawData = await directRes.json();
              let remoteSchedules = null;
              if (schedRes && schedRes.ok) {
                try { remoteSchedules = await schedRes.json(); } catch (eSched) { remoteSchedules = null; }
              }
              if (rawData && typeof rawData === 'object') {
                const parseSuhu = (val) => {
                  if (val === null || val === undefined || isNaN(val) || Number(val) <= -50 || Number(val) >= 120) return null;
                  return Number(val);
                };

                data = {
                  suhu: parseSuhu(rawData.suhu !== undefined ? rawData.suhu : rawData.temperatureC),
                  kekeruhan: (rawData.kekeruhan !== undefined && rawData.kekeruhan !== null) ? Number(rawData.kekeruhan) : 18,
                  turbidityAdc: rawData.turbidityAdc !== undefined ? Number(rawData.turbidityAdc) : null,
                  sisa_pakan: (rawData.sisa_pakan !== undefined && rawData.sisa_pakan !== null) ? Number(rawData.sisa_pakan) : (rawData.stockGrams !== undefined ? Number(rawData.stockGrams) : 360),
                  food_distance_cm: (rawData.food_distance_cm !== undefined && rawData.food_distance_cm !== null) ? Number(rawData.food_distance_cm) : null,
                  food_level_percent: (rawData.food_level_percent !== undefined && rawData.food_level_percent !== null) ? Number(rawData.food_level_percent) : null,
                  sugenoDecision: rawData.sugenoDecision || null,
                  feed_today: (rawData.feed_today !== undefined && rawData.feed_today !== null) ? Number(rawData.feed_today) : undefined,
                  feed_target: (rawData.feed_target !== undefined && rawData.feed_target !== null) ? Number(rawData.feed_target) : undefined,
                  feed_count_today: (rawData.feed_count_today !== undefined && rawData.feed_count_today !== null) ? Number(rawData.feed_count_today) : undefined,
                  feed_date: rawData.feed_date || null,
                  sugenoScore: rawData.sugenoScore ?? null,
                  schedules: remoteSchedules,
                  uptime_sec: (rawData.uptime_sec !== undefined && rawData.uptime_sec !== null && !isNaN(Number(rawData.uptime_sec))) ? Number(rawData.uptime_sec) : null,
                  updated_at: rawData.updated_at ?? null
                };
                isOk = true;
              }
            }
          } catch (e2) {
            isOk = false;
          }
        }

        if (isOk && data) {
          updateTemperature(data.suhu);
          if (data.kekeruhan !== undefined) updateTurbidity(data.kekeruhan);
          if (data.sisa_pakan !== undefined) {
            appState.storageRemaining = data.sisa_pakan;
          }
          if (data.food_distance_cm !== undefined && data.food_distance_cm !== null && !isNaN(data.food_distance_cm)) {
            appState.foodDistanceCm = data.food_distance_cm;
          }
          if (data.food_level_percent !== undefined && data.food_level_percent !== null && !isNaN(data.food_level_percent)) {
            appState.foodLevelPercent = data.food_level_percent;
          }
          if (data.sugenoDecision) {
            appState.sugenoDecision = data.sugenoDecision;
          }
          ensureTodayFeedState();
          const todayKey = getTodayDateKey();
          const isRemoteSameDay = !data.feed_date || data.feed_date === todayKey;
          if (Date.now() - lastFeedResetAt > 6000) {
            if (isRemoteSameDay && data.feed_today !== undefined && !isNaN(data.feed_today)) {
              appState.feedToday = Math.max(appState.feedToday || 0, Number(data.feed_today));
            }
            if (isRemoteSameDay && data.feed_count_today !== undefined && !isNaN(data.feed_count_today)) {
              appState.feedCountToday = Math.max(appState.feedCountToday || 0, Number(data.feed_count_today));
            }
          }
          if (data.sugenoScore !== undefined && data.sugenoScore !== null) {
            appState.sugenoScore = parseFloat(data.sugenoScore);
          }
          if (data.schedules && (Date.now() - lastScheduleLocalEditAt > 6000) && editingScheduleId === null) {
            const cleanedRemote = sanitizeSchedulesList(data.schedules);
            if (cleanedRemote.length > 0 && JSON.stringify(cleanedRemote) !== JSON.stringify(appState.schedules)) {
              appState.schedules = cleanedRemote;
              saveState();
              renderSchedules();
              updateNextScheduleBadge();
              renderFeedChart();
            }
          }
          computeDailyFeedTarget();

          renderFeedMetrics();

          // Verifikasi keaktifan ESP32 secara realtime berdasarkan perubahan heartbeat (uptime_sec / updated_at)
          const nowMs = Date.now();
          const heartbeatKey = buildEspHeartbeatKey(data);
          const uptimeSec = extractEspUptimeSec(data);

          if (!heartbeatKey) {
            // Data belum memiliki penanda heartbeat ESP32
            espIsLive = false;
            updateConnectionBadge(nowMs - espMonitorStartedAt >= initGraceMs ? 'offline' : 'checking', 'ESP32 Offline');
          } else if (espLastHeartbeatKey === null) {
            // Pembacaan pertama hanya disimpan sebagai patokan (bisa jadi data lama saat ESP32 sudah mati)
            espLastHeartbeatKey = heartbeatKey;
            if (nowMs - espMonitorStartedAt >= initGraceMs) {
              updateConnectionBadge('offline', 'ESP32 Offline');
            } else {
              updateConnectionBadge('checking');
            }
          } else if (heartbeatKey !== espLastHeartbeatKey) {
            // Heartbeat berubah -> ESP32 benar-benar menyala dan aktif mengirim data baru!
            espLastHeartbeatKey = heartbeatKey;
            espLastActiveAt = nowMs;
            espIsLive = true;
            updateConnectionBadge('online', uptimeSec !== null ? `${uptimeSec}s` : null);
          } else if (espIsLive) {
            // Heartbeat belum berubah sejak terakhir kali aktif
            if (nowMs - espLastActiveAt > offlineTimeoutMs) {
              espIsLive = false;
              updateConnectionBadge('offline', 'ESP32 Offline');
            }
          } else {
            // Belum pernah terdeteksi aktif sejak halaman dibuka
            if (nowMs - espMonitorStartedAt >= initGraceMs) {
              updateConnectionBadge('offline', 'ESP32 Offline');
            } else {
              updateConnectionBadge('checking');
            }
          }

          renderWaterTextSummary();

          if (nowMs - lastWaterLogTime >= 30000 || lastWaterLogTime === 0) {
            lastWaterLogTime = nowMs;
            const timeLabel = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            addWaterReading(appState.currentTemp, appState.currentTurbidity, timeLabel);
          }
        } else {
          espIsLive = false;
          updateConnectionBadge('offline', 'Firebase Offline');
        }
      } catch (e) {
        console.warn('Gagal membaca data dari Firebase:', e);
        espIsLive = false;
        updateConnectionBadge('offline', 'Firebase Offline');
      }
    } else if (appState.mode === 'hardware') {
      try {
        const endpoint = `${appState.arduinoIp}/data`;
        const res = await fetch(endpoint, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          // Format respons JSON yang diharapkan dari ESP32/Arduino:
          // { "suhu": 28.3, "kekeruhan": 19, "sisa_pakan": 800 }
          if (data.suhu !== undefined) updateTemperature(data.suhu);
          if (data.kekeruhan !== undefined) updateTurbidity(data.kekeruhan);
          if (data.sisa_pakan !== undefined) {
            appState.storageRemaining = data.sisa_pakan;
          }
          if (data.food_distance_cm !== undefined && data.food_distance_cm !== null && !isNaN(data.food_distance_cm)) {
            appState.foodDistanceCm = data.food_distance_cm;
          }
          if (data.food_level_percent !== undefined && data.food_level_percent !== null && !isNaN(data.food_level_percent)) {
            appState.foodLevelPercent = data.food_level_percent;
          }
          if (data.sugenoScore !== undefined && data.sugenoScore !== null) {
            appState.sugenoScore = parseFloat(data.sugenoScore);
          }
          if (data.sugenoDecision) {
            appState.sugenoDecision = data.sugenoDecision;
          }
          renderFeedMetrics();

          espIsLive = true;
          updateConnectionBadge('online');
          renderWaterTextSummary();

          // Catat ke riwayat teks berkala (setiap 30 detik agar rapi)
          const nowMs = Date.now();
          if (nowMs - lastWaterLogTime >= 30000 || lastWaterLogTime === 0) {
            lastWaterLogTime = nowMs;
            const timeLabel = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            addWaterReading(appState.currentTemp, appState.currentTurbidity, timeLabel);
          }
        } else {
          espIsLive = false;
          updateConnectionBadge('offline');
        }
      } catch (e) {
        console.warn('Gagal membaca data dari Arduino:', e);
        espIsLive = false;
        updateConnectionBadge('offline');
      }
    } else {
      // Mode Simulasi: berikan sedikit fluktuasi alami yang realistis
      const deltaTemp = (Math.random() - 0.5) * 0.2;
      let newTemp = appState.currentTemp + deltaTemp;
      newTemp = Math.max(26.0, Math.min(31.5, newTemp));
      updateTemperature(newTemp);

      const deltaTurb = Math.floor((Math.random() - 0.48) * 3);
      let newTurb = appState.currentTurbidity + deltaTurb;
      newTurb = Math.max(12, Math.min(45, newTurb));
      updateTurbidity(newTurb);

      // Hitung evaluasi Fuzzy Sugeno dinamis di mode simulasi (mengikuti profil ikan aktif)
      const activeFish = getActiveFish();
      const minT = activeFish.tempMin || 24;
      const maxT = activeFish.tempMax || 28;
      const maxTurb = activeFish.turbidityMax || 30;
      const idealMidT = (minT + maxT) / 2;
      const simPct = (appState.foodLevelPercent !== undefined && !isNaN(appState.foodLevelPercent)) ? appState.foodLevelPercent : 85;
      const tNorm = Math.max(0, Math.min(1, 1 - Math.abs(newTemp - idealMidT) / Math.max(3, (maxT - minT) / 2 + 3)));
      const turbNorm = Math.max(0, Math.min(1, (maxTurb + 15 - newTurb) / (maxTurb + 15)));
      const foodNorm = Math.max(0, Math.min(1, (simPct - 10) / 40));
      appState.sugenoScore = Math.max(0.05, Math.min(1.0, 0.45 * tNorm + 0.35 * turbNorm + 0.20 * foodNorm));
      appState.sugenoDecision = resolveFuzzyDecisionText(appState.sugenoScore, newTemp, minT, maxT, simPct);

      renderFeedMetrics();
      renderWaterTextSummary();

      // Catat ke riwayat teks berkala (setiap 30 detik agar rapi)
      const nowMs = Date.now();
      if (nowMs - lastWaterLogTime >= 30000 || lastWaterLogTime === 0) {
        lastWaterLogTime = nowMs;
        const timeLabel = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        addWaterReading(appState.currentTemp, appState.currentTurbidity, timeLabel);
      }
    }
  };

  // Lakukan pembacaan awal segera untuk menangkap patokan heartbeat ESP32 tanpa menunggu interval pertama
  fetchLoop();
  // Jalankan interval sesuai mode
  dataFetchTimer = setInterval(fetchLoop, intervalSec);
}

function updateDeviceStatusPanel() {
  if (!devStatusEspDot || !devStatusEspText) return;

  // 1. ESP32 (sinkron langsung dengan status koneksi realtime)
  if (espConnectionState === 'online') {
    devStatusEspDot.className = 'device-dot online';
    devStatusEspText.textContent = 'Terhubung';
  } else if (espConnectionState === 'checking') {
    devStatusEspDot.className = 'device-dot checking';
    devStatusEspText.textContent = 'Memeriksa';
  } else {
    devStatusEspDot.className = 'device-dot offline';
    devStatusEspText.textContent = 'Offline';
  }

  // 2. Servo (bergerak / siap / menunggu / offline)
  if (devStatusServoDot && devStatusServoText) {
    if (isServoDispensingNow) {
      devStatusServoDot.className = 'device-dot warn';
      devStatusServoText.textContent = 'Bergerak';
    } else if (espConnectionState === 'online') {
      devStatusServoDot.className = 'device-dot online';
      devStatusServoText.textContent = 'Siap';
    } else if (espConnectionState === 'checking') {
      devStatusServoDot.className = 'device-dot checking';
      devStatusServoText.textContent = 'Menunggu';
    } else {
      devStatusServoDot.className = 'device-dot offline';
      devStatusServoText.textContent = 'Offline';
    }
  }

  // 3. Sensor (DS18B20 + Turbidity + HC-SR04)
  if (devStatusSensorDot && devStatusSensorText) {
    if (espConnectionState === 'online') {
      if (appState.currentTemp === null || isNaN(appState.currentTemp)) {
        devStatusSensorDot.className = 'device-dot warn';
        devStatusSensorText.textContent = 'Cek Suhu';
      } else {
        devStatusSensorDot.className = 'device-dot online';
        devStatusSensorText.textContent = 'Aktif';
      }
    } else if (espConnectionState === 'checking') {
      devStatusSensorDot.className = 'device-dot checking';
      devStatusSensorText.textContent = 'Memeriksa';
    } else {
      devStatusSensorDot.className = 'device-dot offline';
      devStatusSensorText.textContent = 'Offline';
    }
  }
}

function updateConnectionBadge(status = espConnectionState, detailNote = espConnectionNote) {
  if (!connectionBadgeEl) return;

  // Kompatibilitas mundur jika dipanggil dengan boolean true/false
  let normalizedStatus = status;
  if (status === true) normalizedStatus = 'online';
  else if (status === false) normalizedStatus = 'offline';
  else if (status !== 'online' && status !== 'offline' && status !== 'checking') {
    normalizedStatus = 'checking';
  }

  espConnectionState = normalizedStatus;
  espConnectionNote = detailNote;

  if (appState.mode === 'hardware') {
    if (normalizedStatus === 'online') {
      connectionBadgeEl.innerHTML = `<span class="status-dot online"></span> <span id="connectionText">ESP32 Terhubung</span>`;
    } else if (normalizedStatus === 'checking') {
      connectionBadgeEl.innerHTML = `<span class="status-dot checking"></span> <span id="connectionText">Menghubungkan ESP32...</span>`;
    } else {
      connectionBadgeEl.innerHTML = `<span class="status-dot offline"></span> <span id="connectionText">ESP32 Offline</span>`;
    }
  } else {
    // Mode Firebase (Cloud Realtime dengan deteksi heartbeat ESP32)
    if (normalizedStatus === 'online') {
      const suffix = detailNote ? ` (${detailNote})` : '';
      connectionBadgeEl.innerHTML = `<span class="status-dot online"></span> <span id="connectionText">ESP32 Online${suffix}</span>`;
    } else if (normalizedStatus === 'checking') {
      connectionBadgeEl.innerHTML = `<span class="status-dot checking"></span> <span id="connectionText">Memeriksa ESP32...</span>`;
    } else {
      const offlineLabel = (typeof detailNote === 'string' && detailNote.trim()) ? detailNote.trim() : 'ESP32 Offline';
      connectionBadgeEl.innerHTML = `<span class="status-dot offline"></span> <span id="connectionText">${offlineLabel}</span>`;
    }
  }

  updateDeviceStatusPanel();
}

// ========================================================
// 12. EVENT LISTENERS
// ========================================================
function initEventListeners() {
  // Tombol Keluarkan Pakan Manual
  btnDispenseFeed.addEventListener('click', () => {
    if (isFeedOnCooldown()) {
      const rem = getFeedCooldownRemaining();
      alert(`Pakan manual sedang dalam periode jeda 5 menit!\nSisa waktu: ${formatCooldownTimer(rem)}.\nHarap tunggu jeda selesai demi kesehatan ikan dan stabilitas air kolam.`);
      return;
    }
    dispenseFeed(selectedFeedGrams, 'Manual');
  });

  // Tombol Reset Jeda Pakan (Khusus Uji Coba / Demo)
  if (btnResetCooldown) {
    btnResetCooldown.addEventListener('click', () => {
      if (confirm('Apakah Anda ingin mereset jeda pakan 5 menit untuk keperluan pengujian / demo?')) {
        appState.lastManualFeedTimestamp = 0;
        saveState();
        updateFeedButtonCooldownUI();
      }
    });
  }

  if (btnResetFeedToday) {
    btnResetFeedToday.addEventListener('click', () => {
      if (confirm('Reset hitungan Pakan Hari Ini kembali ke 0 kali?')) {
        resetFeedTodayCount();
      }
    });
  }

  if (btnGoToAutoSchedule) {
    btnGoToAutoSchedule.addEventListener('click', () => {
      switchView('dashboard');
      const panel = document.getElementById('cardSchedulePanel');
      if (panel) {
        setTimeout(() => {
          panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
      }
    });
  }

  // Tombol Isi Ulang Tabung Pakan (Opsional jika tombol tersedia)
  if (btnRefill) {
    btnRefill.addEventListener('click', () => {
      alert(`Level pakan tabung terhitung secara otomatis via Sensor Ultrasonik HC-SR04: ${appState.foodLevelPercent}% (${appState.foodDistanceCm} cm / ~${appState.storageRemaining} gram). Tidak memerlukan input manual.`);
    });
  }

  // Toggle Box Tambah Jadwal
  btnToggleAddSchedule.addEventListener('click', () => {
    if (addScheduleBox.style.display === 'none') {
      addScheduleBox.style.display = 'block';
      btnToggleAddSchedule.textContent = '✕ Tutup';
    } else {
      addScheduleBox.style.display = 'none';
      btnToggleAddSchedule.textContent = '+ Tambah Jam';
    }
  });

  // Simpan Jadwal Baru
  btnSaveSchedule.addEventListener('click', () => {
    const time = newScheduleTime.value;
    const grams = 25; // Durasi dasar otomatis dikelola oleh Fuzzy Sugeno

    if (!time) {
      alert('Harap pilih jam pakan yang valid!');
      return;
    }

    // Cek apakah jadwal pada jam ini sudah ada sebelumnya
    const existing = appState.schedules.find(s => s.time === time);
    if (existing) {
      if (confirm(`Jadwal untuk jam ${time} sudah terdaftar.\nApakah Anda ingin mengaktifkannya kembali?`)) {
        existing.enabled = true;
        saveState();
        renderSchedules();
        updateNextScheduleBadge();
        renderFeedChart();
        syncSchedulesToCloud();
        addScheduleBox.style.display = 'none';
        btnToggleAddSchedule.textContent = '+ Tambah Jam';
      }
      return;
    }

    const newId = appState.schedules.length > 0 ? Math.max(...appState.schedules.map(s => s.id)) + 1 : 1;
    appState.schedules.push({
      id: newId,
      time: time,
      grams: grams,
      enabled: true
    });

    saveState();
    renderSchedules();
    updateNextScheduleBadge();
    renderFeedChart();
    syncSchedulesToCloud();

    addScheduleBox.style.display = 'none';
    btnToggleAddSchedule.textContent = '+ Tambah Jam';
  });

  // Modal Pengaturan Arduino & Firebase
  btnOpenSettings.addEventListener('click', openSettingsModal);
  btnCloseModal.addEventListener('click', closeSettingsModal);
  btnCancelSettings.addEventListener('click', closeSettingsModal);
  btnSaveSettings.addEventListener('click', saveSettingsModal);

  if (modeSimRadio) {
    modeSimRadio.addEventListener('change', () => {
      hardwareSettingsFields.style.display = 'none';
      if (firebaseSettingsFields) firebaseSettingsFields.style.display = 'none';
    });
  }

  if (modeFbRadio) {
    modeFbRadio.addEventListener('change', () => {
      hardwareSettingsFields.style.display = 'none';
      if (firebaseSettingsFields) firebaseSettingsFields.style.display = 'block';
    });
  }

  modeHwRadio.addEventListener('change', () => {
    hardwareSettingsFields.style.display = 'block';
    if (firebaseSettingsFields) firebaseSettingsFields.style.display = 'none';
  });

  btnTestConnection.addEventListener('click', testArduinoConnection);
  if (btnTestFirebase) {
    btnTestFirebase.addEventListener('click', testFirebaseConnection);
  }

  // Modal Panduan Pemasangan IoT
  if (btnOpenIotGuide) {
    btnOpenIotGuide.addEventListener('click', openIotGuideModal);
  }
  if (btnCloseIotGuideModal) {
    btnCloseIotGuideModal.addEventListener('click', closeIotGuideModal);
  }
  if (btnCloseIotGuideBottom) {
    btnCloseIotGuideBottom.addEventListener('click', closeIotGuideModal);
  }
  if (btnIotGuideToSettings) {
    btnIotGuideToSettings.addEventListener('click', () => {
      closeIotGuideModal();
      openSettingsModal();
    });
  }
  if (btnCopyPinout) {
    btnCopyPinout.addEventListener('click', () => {
      const pinoutText =
        `[SKEMA PINOUT ESP32 - AMBAJAYA FISH]
- Sensor Suhu DS18B20      : GPIO 4  (D4, Pull-Up 4.7k ke 3.3V)
- Sensor Kekeruhan Air     : GPIO 34 (ADC1 Analog)
- Motor Servo Pakan        : GPIO 18 (PWM Signal)
- HC-SR04 Sensor Ultrasonik: GPIO 16 (TRIG) & GPIO 17 (ECHO)
- Common Ground (GND)      : Hubungkan semua pin GND bersama`;

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(pinoutText).then(() => {
          const orig = btnCopyPinout.textContent;
          btnCopyPinout.textContent = '✅ Tersalin!';
          setTimeout(() => {
            btnCopyPinout.textContent = orig;
          }, 2000);
        }).catch(() => {
          alert(pinoutText);
        });
      } else {
        alert(pinoutText);
      }
    });
  }

  // Modal Tipe Ikan
  if (quickPillFish) {
    quickPillFish.addEventListener('click', () => openFishModal('active-only'));
  }
  if (btnCloseFishModal) {
    btnCloseFishModal.addEventListener('click', closeFishModal);
  }
  if (btnCloseFishModalBottom) {
    btnCloseFishModalBottom.addEventListener('click', closeFishModal);
  }
  if (btnToggleAddFishForm) {
    btnToggleAddFishForm.addEventListener('click', () => {
      if (addFishFormBox.style.display === 'none') {
        addFishFormBox.style.display = 'block';
        btnToggleAddFishForm.textContent = '✕ Tutup Form';
      } else {
        addFishFormBox.style.display = 'none';
        btnToggleAddFishForm.textContent = '+ Buka Form';
      }
    });
  }
  if (btnSaveNewFish) {
    btnSaveNewFish.addEventListener('click', saveNewFishType);
  }
  if (newFishImageInput) {
    newFishImageInput.addEventListener('change', handleNewFishImageSelect);
  }
  if (btnClearFishImage) {
    btnClearFishImage.addEventListener('click', resetNewFishImageInput);
  }

  const btnOpenFishModalFromInfo = document.getElementById('btnOpenFishModalFromInfo');
  if (btnOpenFishModalFromInfo) {
    btnOpenFishModalFromInfo.addEventListener('click', openFishModal);
  }

  // Tombol Bulat Logo Ikan (Dropdown Animasi Turun Vertikal + Panel Info di Sampingnya)
  const fishSelectorLayout = document.getElementById('fishSelectorLayout');
  const fishDropdownSection = document.getElementById('fishDropdownSection');
  const btnToggleFishDropdown = document.getElementById('btnToggleFishDropdown');
  const fishDropdownMenu = document.getElementById('fishDropdownMenu');
  const fishActiveDetailCard = document.getElementById('fishActiveDetailCard');
  if (fishDropdownSection && btnToggleFishDropdown) {
    const triggerRow = fishDropdownSection.querySelector('.fish-circle-trigger-row');
    const toggleFishDropdown = () => {
      const isOpen = fishDropdownSection.classList.toggle('open');
      if (fishSelectorLayout) {
        fishSelectorLayout.classList.toggle('open', isOpen);
      }
      btnToggleFishDropdown.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
      if (fishDropdownMenu) {
        fishDropdownMenu.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
      }
      if (fishActiveDetailCard) {
        fishActiveDetailCard.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
      }
    };
    if (triggerRow) {
      triggerRow.addEventListener('click', toggleFishDropdown);
    } else {
      btnToggleFishDropdown.addEventListener('click', toggleFishDropdown);
    }
  }

  // Popup Lightbox: Riwayat Catatan Suhu & Kekeruhan
  const btnOpenWaterHistory = document.getElementById('btnOpenWaterHistory');
  const waterHistoryModal = document.getElementById('waterHistoryModal');
  const btnCloseWaterHistory = document.getElementById('btnCloseWaterHistory');
  const btnCloseWaterHistoryBottom = document.getElementById('btnCloseWaterHistoryBottom');

  function openWaterHistoryModal() {
    if (!waterHistoryModal) return;
    renderWaterReadingsList();
    waterHistoryModal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }

  function closeWaterHistoryModal() {
    if (!waterHistoryModal) return;
    waterHistoryModal.style.display = 'none';
    document.body.style.overflow = '';
  }

  if (btnOpenWaterHistory) {
    btnOpenWaterHistory.addEventListener('click', openWaterHistoryModal);
  }
  if (btnCloseWaterHistory) {
    btnCloseWaterHistory.addEventListener('click', closeWaterHistoryModal);
  }
  if (btnCloseWaterHistoryBottom) {
    btnCloseWaterHistoryBottom.addEventListener('click', closeWaterHistoryModal);
  }
  if (waterHistoryModal) {
    waterHistoryModal.addEventListener('click', (e) => {
      if (e.target === waterHistoryModal) {
        closeWaterHistoryModal();
      }
    });
  }

  // Klik di luar dialog (backdrop) untuk menutup modal
  if (fishTypeModal) {
    fishTypeModal.addEventListener('click', (e) => {
      if (e.target === fishTypeModal) {
        closeFishModal();
      }
    });
  }
  if (iotGuideModal) {
    iotGuideModal.addEventListener('click', (e) => {
      if (e.target === iotGuideModal) {
        closeIotGuideModal();
      }
    });
  }
  if (settingsModal) {
    settingsModal.addEventListener('click', (e) => {
      if (e.target === settingsModal) {
        closeSettingsModal();
      }
    });
  }

  // Tombol Escape di keyboard untuk menutup drawer dan modal
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeDrawer();
      closeWaterHistoryModal();
      closeFishModal();
      closeIotGuideModal();
      closeSettingsModal();
    }
  });
}

// ========================================================
// 13. PENGATURAN KONEKSI ARDUINO & FIREBASE
// ========================================================
function openSettingsModal() {
  if (appState.mode === 'hardware') {
    if (modeHwRadio) modeHwRadio.checked = true;
    hardwareSettingsFields.style.display = 'block';
    if (firebaseSettingsFields) firebaseSettingsFields.style.display = 'none';
  } else {
    // Mode Firebase (Realtime Cloud)
    if (modeFbRadio) modeFbRadio.checked = true;
    if (firebaseSettingsFields) firebaseSettingsFields.style.display = 'block';
    hardwareSettingsFields.style.display = 'none';
  }

  if (firebaseApiUrlInput) firebaseApiUrlInput.value = appState.firebaseApiUrl || 'backend-php/api.php';
  if (fbRefreshIntervalInput) fbRefreshIntervalInput.value = appState.fbRefreshInterval || 3;
  if (testFirebaseResult) testFirebaseResult.style.display = 'none';

  arduinoIpInput.value = appState.arduinoIp || 'http://192.168.1.50';
  feedApiUrlInput.value = appState.feedApiUrl || 'http://192.168.1.50/feed?duration_sec=';
  refreshIntervalInput.value = appState.refreshInterval || 3;
  testConnectionResult.style.display = 'none';

  settingsModal.style.display = 'flex';
}

function closeSettingsModal() {
  settingsModal.style.display = 'none';
}

function saveSettingsModal() {
  if (modeHwRadio && modeHwRadio.checked) {
    appState.mode = 'hardware';
  } else {
    appState.mode = 'firebase';
  }

  if (firebaseApiUrlInput) {
    appState.firebaseApiUrl = firebaseApiUrlInput.value.trim() || 'backend-php/api.php';
  }
  if (fbRefreshIntervalInput) {
    appState.fbRefreshInterval = parseInt(fbRefreshIntervalInput.value) || 3;
  }

  appState.arduinoIp = arduinoIpInput.value.trim().replace(/\/$/, '');
  appState.feedApiUrl = feedApiUrlInput.value.trim();
  appState.refreshInterval = parseInt(refreshIntervalInput.value) || 3;

  saveState();
  closeSettingsModal();
  renderSchedules();
  updateNextScheduleBadge();
  updateScheduleDurationLabels();
  renderFeedChart();
  syncFishProfileToFirebase(getActiveFish());
  updateConnectionBadge();
  startSensorMonitoring();

  let modeLabel = 'Firebase Cloud (Realtime)';
  if (appState.mode === 'hardware') modeLabel = 'Hardware ESP32 WiFi Langsung';

  alert(`Pengaturan berhasil disimpan! Mode aktif: ${modeLabel}`);
}

async function testArduinoConnection() {
  const ip = arduinoIpInput.value.trim();
  if (!ip) {
    alert('Masukkan IP / URL Arduino terlebih dahulu.');
    return;
  }

  testConnectionResult.style.display = 'block';
  testConnectionResult.style.backgroundColor = '#e0f2fe';
  testConnectionResult.style.color = '#0369a1';
  testConnectionResult.textContent = 'Mencoba menghubungi mikrokontroler...';

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const res = await fetch(`${ip}/data`, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (res.ok) {
      testConnectionResult.style.backgroundColor = '#dcfce7';
      testConnectionResult.style.color = '#15803d';
      testConnectionResult.textContent = '✅ Berhasil tersambung ke Arduino/ESP32! Sensor siap dibaca.';
    } else {
      throw new Error(`Respons kode HTTP ${res.status}`);
    }
  } catch (err) {
    testConnectionResult.style.backgroundColor = '#fee2e2';
    testConnectionResult.style.color = '#b91c1c';
    testConnectionResult.textContent = `❌ Sambungan gagal: ${err.message}. Pastikan ESP32 satu jaringan WiFi dengan HP / Laptop Anda.`;
  }
}

async function testFirebaseConnection() {
  let url = (firebaseApiUrlInput && firebaseApiUrlInput.value.trim()) ? firebaseApiUrlInput.value.trim() : 'backend-php/api.php';
  if (!url) {
    alert('Masukkan URL Endpoint Backend Firebase terlebih dahulu.');
    return;
  }

  if (url.includes('.php')) {
    url += (url.includes('?') ? '&' : '?') + 'action=test';
  } else {
    url = url.replace(/\/$/, '') + '/test';
  }

  if (testFirebaseResult) {
    testFirebaseResult.style.display = 'block';
    testFirebaseResult.style.backgroundColor = '#e0f2fe';
    testFirebaseResult.style.color = '#0369a1';
    testFirebaseResult.textContent = 'Mencoba menghubungi backend dan Firebase...';
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);

    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timeoutId);

    const data = await res.json();
    if (res.ok && data.success) {
      if (testFirebaseResult) {
        testFirebaseResult.style.backgroundColor = '#dcfce7';
        testFirebaseResult.style.color = '#15803d';
        testFirebaseResult.textContent = `✅ ${data.message || 'Koneksi ke Firebase Berhasil!'}`;
      }
    } else {
      throw new Error(data.message || `Respons kode HTTP ${res.status}`);
    }
  } catch (err) {
    // Jika backend lokal belum dinyalakan, uji koneksi langsung ke Firebase REST
    try {
      const directTest = await fetch(`${FIREBASE_CONFIG.databaseURL}/pond/sensors.json`, { cache: 'no-store' });
      if (directTest.ok) {
        if (testFirebaseResult) {
          testFirebaseResult.style.backgroundColor = '#dcfce7';
          testFirebaseResult.style.color = '#15803d';
          testFirebaseResult.textContent = `✅ Berhasil tersambung langsung ke Firebase Cloud (${FIREBASE_CONFIG.projectId})! Server siap membaca & menulis data.`;
        }
        return;
      }
    } catch (e2) {
      // Abaikan dan tampilkan pesan error asli
    }

    if (testFirebaseResult) {
      testFirebaseResult.style.backgroundColor = '#fee2e2';
      testFirebaseResult.style.color = '#b91c1c';
      testFirebaseResult.textContent = `❌ Koneksi gagal: ${err.message}. Pastikan koneksi internet aktif.`;
    }
  }
}

// ========================================================
// 14. PANDUAN PEMASANGAN PERANGKAT IOT (MODAL POPUP)
// ========================================================
function openIotGuideModal() {
  if (iotGuideModal) {
    iotGuideModal.style.display = 'flex';
  }
}

function closeIotGuideModal() {
  if (iotGuideModal) {
    iotGuideModal.style.display = 'none';
  }
}

// ========================================================
// 15. MANAJEMEN TIPE IKAN (KOKI, CUPANG, IKAN MAS + CLOUD SYNC)
// ========================================================
let lastFishTypesLocalEditAt = 0;

function getActiveFish() {
  if (!appState.fishTypes || !Array.isArray(appState.fishTypes) || appState.fishTypes.length === 0) {
    appState.fishTypes = sanitizeFishTypesList([]);
  }
  const found = appState.fishTypes.find(f => f.id === appState.selectedFishId);
  return found || appState.fishTypes[0];
}

/**
 * Menyimpan seluruh daftar tipe ikan (termasuk ikan kustom + foto terkompresi) ke Firebase Cloud
 * agar tetap tersimpan saat website di-hosting & otomatis sinkron ke halaman Tipe Ikan maupun Kamera AR.
 */
async function syncFishTypesToFirebase() {
  if (!FIREBASE_CONFIG?.databaseURL) return false;
  lastFishTypesLocalEditAt = Date.now();
  try {
    const cleanList = sanitizeFishTypesList(appState.fishTypes);
    const url = `${FIREBASE_CONFIG.databaseURL}/pond/fish_types.json?auth=${FIREBASE_CONFIG.apiKey}`;
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(cleanList)
    });
    return res.ok;
  } catch (err) {
    console.warn('Gagal menyinkronkan daftar tipe ikan ke Firebase:', err);
    return false;
  }
}

/**
 * Mengambil daftar tipe ikan tersimpan dari Firebase Cloud agar ikan tambahan
 * tetap muncul di semua perangkat, setelah refresh, dan pada galeri & pemindai Kamera AR.
 */
async function fetchFishTypesFromFirebase() {
  if (!FIREBASE_CONFIG?.databaseURL) return;
  // Jangan timpa perubahan lokal yang baru saja disimpan (< 5 detik)
  if (Date.now() - lastFishTypesLocalEditAt < 5000) return;

  try {
    const url = `${FIREBASE_CONFIG.databaseURL}/pond/fish_types.json`;
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) return;
    const rawCloud = await res.json();

    if (rawCloud && (Array.isArray(rawCloud) || typeof rawCloud === 'object')) {
      const cloudList = sanitizeFishTypesList(rawCloud);
      const localJson = JSON.stringify(appState.fishTypes);
      const cloudJson = JSON.stringify(cloudList);

      if (cloudJson !== localJson) {
        appState.fishTypes = cloudList;
        if (!appState.fishTypes.some(f => f.id === appState.selectedFishId)) {
          appState.selectedFishId = appState.fishTypes[0]?.id || 'koki';
        }
        saveState();
        renderFishUI();
        renderSensors();
        renderWaterTextSummary();
        if (typeof renderArQrGallery === 'function') renderArQrGallery();
      }
    } else if (rawCloud === null) {
      // Node /pond/fish_types belum ada di Firebase: inisialisasi awal dengan daftar saat ini
      syncFishTypesToFirebase();
    }
  } catch (err) {
    console.warn('Gagal mengambil daftar tipe ikan dari Firebase:', err);
  }
}

function syncFishProfileToFirebase(target) {
  if (!target) return;
  if (appState.mode === 'firebase' && FIREBASE_CONFIG?.databaseURL) {
    try {
      const fishUrl = `${FIREBASE_CONFIG.databaseURL}/pond/fish_profile.json?auth=${FIREBASE_CONFIG.apiKey}`;
      fetch(fishUrl, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          active_fish_id: target.id,
          name: target.name,
          temp_min: target.tempMin,
          temp_max: target.tempMax,
          turbidity_max: target.turbidityMax,
          gram_per_sec: getFeederGramPerSec(),
          updated_at: new Date().toISOString()
        })
      }).catch(() => { });
    } catch (e) { }
  }
}

function selectFishType(fishId) {
  const target = appState.fishTypes.find(f => f.id === fishId);
  if (!target) return;

  appState.selectedFishId = fishId;
  saveState();
  renderFishUI();
  renderSensors();
  renderWaterTextSummary();
  syncFishProfileToFirebase(target);
}

function escapeHtmlAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getFishThumbnailSrc(fish) {
  if (fish && typeof fish.image === 'string' && fish.image.trim()) {
    return fish.image.trim();
  }
  const fallbackMap = {
    'koki': 'image/ikan_koki.jpeg',
    'cupang': 'image/ikan_cupang.jpg',
    'guppy': 'image/ikan_cupang.jpg',
    'ikan-mas': 'image/ikan_mas.jfif'
  };
  return (fish && fallbackMap[fish.id]) || 'Logo/ambajaya_logo.png';
}

function renderFishThumbHtml(fish, thumbClass = 'fish-pill-thumb') {
  const src = getFishThumbnailSrc(fish);
  const alt = escapeHtmlAttr(fish?.name || 'Ikan');
  const isFallbackLogo = (src === 'Logo/ambajaya_logo.png');
  return `<span class="${thumbClass}-wrap ${isFallbackLogo ? 'is-fallback' : ''}"><img src="${escapeHtmlAttr(src)}" alt="${alt}" class="${thumbClass}" loading="lazy" onerror="this.onerror=null;this.src='Logo/ambajaya_logo.png';this.parentElement.classList.add('is-fallback');"></span>`;
}

function resetNewFishImageInput() {
  pendingNewFishImageDataUrl = '';
  if (newFishImageInput) newFishImageInput.value = '';
  if (newFishImagePreview) {
    newFishImagePreview.src = '';
    newFishImagePreview.style.display = 'none';
  }
  if (newFishImagePlaceholder) newFishImagePlaceholder.style.display = 'inline-flex';
  if (btnClearFishImage) btnClearFishImage.style.display = 'none';
  if (newFishImageHint) {
    newFishImageHint.textContent = 'Format JPG/PNG/WebP. Gambar akan tampil di samping tombol tipe ikan.';
  }
}

function handleNewFishImageSelect(e) {
  const file = e.target && e.target.files ? e.target.files[0] : null;
  if (!file) {
    resetNewFishImageInput();
    return;
  }
  if (!file.type || !file.type.startsWith('image/')) {
    alert('Harap pilih file gambar yang valid (JPG, PNG, WebP, atau GIF).');
    resetNewFishImageInput();
    return;
  }

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      try {
        // Crop kotak di tengah & kompres ke 160x160 agar ringan disimpan di localStorage
        const targetSize = 160;
        const canvas = document.createElement('canvas');
        canvas.width = targetSize;
        canvas.height = targetSize;
        const ctx = canvas.getContext('2d');
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, targetSize, targetSize);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

        pendingNewFishImageDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (newFishImagePreview) {
          newFishImagePreview.src = pendingNewFishImageDataUrl;
          newFishImagePreview.style.display = 'block';
        }
        if (newFishImagePlaceholder) newFishImagePlaceholder.style.display = 'none';
        if (btnClearFishImage) btnClearFishImage.style.display = 'inline-flex';
        if (newFishImageHint) {
          newFishImageHint.textContent = `Siap digunakan (${file.name}) — otomatis dioptimalkan untuk tombol ikan.`;
        }
      } catch (err) {
        console.warn('Gagal memproses gambar ikan:', err);
        alert('Gagal memproses gambar. Coba pilih file gambar lain.');
        resetNewFishImageInput();
      }
    };
    img.onerror = () => {
      alert('File gambar tidak dapat dibaca. Coba pilih gambar lain.');
      resetNewFishImageInput();
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function renderFishUI() {
  const active = getActiveFish();
  const maxTurb = active.turbidityMax || 30;
  const dangerTurb = maxTurb + 15;

  // Update Teks & Gambar di Banner Atas Dashboard
  if (activeFishPillText) {
    activeFishPillText.textContent = active.name;
  }
  const activeFishThumb = document.getElementById('activeFishPillThumb');
  const activeFishThumbWrap = document.getElementById('activeFishPillThumbWrap');
  if (activeFishThumb) {
    const thumbSrc = getFishThumbnailSrc(active);
    const isFallback = (thumbSrc === 'Logo/ambajaya_logo.png');
    activeFishThumb.src = thumbSrc;
    activeFishThumb.alt = active.name || 'Ikan';
    activeFishThumb.onerror = function () {
      this.onerror = null;
      this.src = 'Logo/ambajaya_logo.png';
      if (activeFishThumbWrap) activeFishThumbWrap.classList.add('is-fallback');
    };
    if (activeFishThumbWrap) {
      activeFishThumbWrap.classList.toggle('is-fallback', isFallback);
    }
  }

  // Update Label Rentang Skala Suhu di Kartu Suhu Air (ringkas & rapi)
  if (tempLabelCold) tempLabelCold.textContent = `${active.tempMin}°C`;
  if (tempLabelIdeal) tempLabelIdeal.textContent = 'Ideal';
  if (tempLabelWarm) tempLabelWarm.textContent = `${active.tempMax + 4}°C`;

  // Update Label Rentang Skala Kekeruhan di Kartu Kekeruhan Air
  if (turbLabelClear) turbLabelClear.textContent = '0%';
  if (turbLabelModerate) turbLabelModerate.textContent = 'Jernih';
  if (turbLabelDirty) turbLabelDirty.textContent = '100%';

  // Render Deretan Tombol Pill di Dropdown Tipe Ikan (dengan gambar di samping setiap tombol)
  if (fishPillButtonsContainer) {
    fishPillButtonsContainer.innerHTML = '';
    appState.fishTypes.forEach(fish => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `fish-pill-btn ${fish.id === active.id ? 'active' : ''}`;
      btn.dataset.fishId = fish.id;
      btn.innerHTML = `${renderFishThumbHtml(fish, 'fish-pill-thumb')}<span class="fish-pill-name">${escapeHtmlAttr(fish.name)}</span>`;
      btn.addEventListener('click', () => {
        selectFishType(fish.id);
      });
      fishPillButtonsContainer.appendChild(btn);
    });

    // Tombol + Tambah Ikan di baris pill
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'fish-pill-btn fish-pill-btn-add';
    addBtn.innerHTML = `
      <span class="fish-pill-add-icon" aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <line x1="12" y1="5" x2="12" y2="19"></line>
          <line x1="5" y1="12" x2="19" y2="12"></line>
        </svg>
      </span>
      <span class="fish-pill-name">Tambah Tipe Ikan</span>
    `;
    addBtn.addEventListener('click', () => {
      openFishModal('manage');
      if (addFishFormBox) addFishFormBox.style.display = 'block';
      if (btnToggleAddFishForm) btnToggleAddFishForm.textContent = '✕ Tutup Form';
    });
    fishPillButtonsContainer.appendChild(addBtn);
  }

  // Render Kartu Informasi Tipe Ikan yang Dipilih di Samping Dropdown
  renderSelectedFishSideInfo(active);

  // Render Daftar Kartu di dalam Modal (bisa mode 'active-only' dari Dashboard atau 'manage' dari Menu Tipe Ikan)
  renderFishModalCards();
}

function renderSelectedFishSideInfo(fish) {
  const detailCard = document.getElementById('fishActiveDetailCard');
  if (!detailCard || !fish) return;

  detailCard.innerHTML = `
    <div class="fish-side-detail-header">
      ${renderFishThumbHtml(fish, 'fish-side-detail-thumb')}
      <div class="fish-side-detail-title-group">
        <div class="fish-side-detail-title-row">
          <h3>${escapeHtmlAttr(fish.name)}</h3>
          <span class="status-pill status-safe" style="font-size:0.7rem; padding:0.14rem 0.5rem;">Sedang Aktif</span>
        </div>
        <span class="fish-side-detail-latin">${escapeHtmlAttr(fish.latinName || 'Spesies Kolam / Akuarium')}</span>
      </div>
    </div>
    <p class="fish-side-detail-desc">${escapeHtmlAttr(fish.desc)}</p>
    <div class="fish-side-detail-specs">
      <div class="fish-side-spec-box">
        <span class="fish-side-spec-label">Suhu Air Ideal</span>
        <span class="fish-side-spec-val is-accent">${fish.tempMin} – ${fish.tempMax} °C</span>
      </div>
      <div class="fish-side-spec-box">
        <span class="fish-side-spec-label">Batas Kekeruhan Maks</span>
        <span class="fish-side-spec-val">&lt; ${fish.turbidityMax}%</span>
      </div>
      <div class="fish-side-spec-box full-width">
        <span class="fish-side-spec-label">Karakteristik &amp; Rekomendasi Pakan</span>
        <span class="fish-side-spec-val">${escapeHtmlAttr(fish.feedDesc)}</span>
      </div>
    </div>
  `;
}

let fishModalMode = 'manage';

function renderFishModalCards() {
  if (!fishCardsList) return;
  const active = getActiveFish();
  const isActiveOnly = (fishModalMode === 'active-only');

  const modalTitle = document.getElementById('fishModalTitle');
  const modalIntro = document.getElementById('fishModalIntroText');
  const modalListTitle = document.getElementById('fishModalListTitle');
  const addFishSection = document.getElementById('addFishSection');

  if (modalTitle) {
    modalTitle.textContent = isActiveOnly ? `Detail Tipe Ikan — ${active.name}` : 'Pilih & Kelola Tipe Ikan';
  }
  if (modalIntro) {
    modalIntro.textContent = isActiveOnly
      ? 'Informasi parameter suhu ideal, batas kekeruhan, dan rekomendasi pakan untuk tipe ikan yang sedang aktif.'
      : 'Pilih tipe ikan yang sedang Anda pelihara. Ambang batas parameter suhu ideal, toleransi kekeruhan, dan rekomendasi pakan akan otomatis disesuaikan secara real-time.';
  }
  if (modalListTitle) {
    modalListTitle.style.display = isActiveOnly ? 'none' : '';
  }
  if (addFishSection) {
    addFishSection.style.display = isActiveOnly ? 'none' : '';
  }

  const fishListToRender = isActiveOnly ? [active] : appState.fishTypes;
  fishCardsList.innerHTML = '';

  fishListToRender.forEach(fish => {
    const isSelected = fish.id === active.id;
    const card = document.createElement('div');
    card.className = `fish-card-item ${isSelected ? 'active' : ''} ${isActiveOnly ? 'fish-card-showcase' : ''}`;
    card.innerHTML = `
      <div class="fish-card-left">
        ${renderFishThumbHtml(fish, 'fish-card-thumb')}
        <div class="fish-card-details">
          <h4>
            ${escapeHtmlAttr(fish.name)}
            ${isSelected ? '<span class="status-pill status-safe" style="font-size:0.7rem; padding:0.1rem 0.45rem;">Sedang Aktif</span>' : ''}
          </h4>
          <span class="fish-latin">${escapeHtmlAttr(fish.latinName || 'Spesies Kolam / Akuarium')}</span>
          <p class="fish-card-desc">${escapeHtmlAttr(fish.desc)}</p>
          <div class="fish-specs-row">
            <span class="fish-spec-chip highlight">Suhu: ${fish.tempMin} - ${fish.tempMax} °C</span>
            <span class="fish-spec-chip">Keruh: &lt; ${fish.turbidityMax}%</span>
            <span class="fish-spec-chip">${escapeHtmlAttr(fish.feedDesc)}</span>
          </div>
        </div>
      </div>
      ${isActiveOnly ? '' : `
      <div class="fish-card-actions">
        ${isSelected
        ? '<button type="button" class="btn btn-sm btn-primary" disabled style="opacity:0.9; cursor:default;">Aktif</button>'
        : `<button type="button" class="btn btn-sm btn-outline btn-select-fish" data-fish-id="${fish.id}">Pilih Ikan</button>`
      }
        ${!['koki', 'cupang', 'ikan-mas'].includes(fish.id)
        ? `<button type="button" class="btn-link-subtle btn-delete-fish" data-fish-id="${fish.id}" style="color:#ef4444; font-size:0.75rem; margin-top:0.25rem;">Hapus</button>`
        : ''
      }
      </div>`}
    `;

    // Event listener tombol pilih ikan
    const selectBtn = card.querySelector('.btn-select-fish');
    if (selectBtn) {
      selectBtn.addEventListener('click', () => {
        selectFishType(fish.id);
        closeFishModal();
      });
    }

    // Event listener tombol hapus (untuk ikan kustom tambahan)
    const deleteBtn = card.querySelector('.btn-delete-fish');
    if (deleteBtn) {
      deleteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (confirm(`Hapus profil ikan "${fish.name}"?`)) {
          appState.fishTypes = appState.fishTypes.filter(f => f.id !== fish.id);
          if (appState.selectedFishId === fish.id) {
            appState.selectedFishId = 'koki';
          }
          saveState();
          renderFishUI();
          renderSensors();
          renderWaterTextSummary();
          if (typeof renderArQrGallery === 'function') renderArQrGallery();
          syncFishTypesToFirebase();
          syncFishProfileToFirebase(getActiveFish());
        }
      });
    }

    fishCardsList.appendChild(card);
  });
}

function openFishModal(mode = 'manage') {
  fishModalMode = (mode === 'active-only') ? 'active-only' : 'manage';
  renderFishModalCards();
  if (fishTypeModal) {
    fishTypeModal.style.display = 'flex';
  }
}

function closeFishModal() {
  if (fishTypeModal) {
    fishTypeModal.style.display = 'none';
  }
}

async function saveNewFishType() {
  if (!newFishName) return;
  const name = newFishName.value.trim();
  const tempMin = parseFloat(newFishTempMin.value);
  const tempMax = parseFloat(newFishTempMax.value);
  const turbMax = parseFloat(newFishTurbMax.value);
  const feedDesc = (newFishFeedDesc && newFishFeedDesc.value.trim()) || '2x sehari (porsi pakan standar harian)';
  const desc = (newFishNotes && newFishNotes.value.trim()) || `Tipe ikan budidaya baru yang ditambahkan ke sistem.`;
  const forbiddenFood = (newFishForbidden && newFishForbidden.value.trim()) || 'Roti, nasi, makanan berminyak/berbumbu, pakan basi/berjamur, serta pelet yang terlalu besar.';

  if (!name) {
    alert('Harap masukkan nama tipe ikan!');
    newFishName.focus();
    return;
  }

  if (isNaN(tempMin) || isNaN(tempMax) || tempMin >= tempMax) {
    alert('Suhu minimal harus lebih kecil dari suhu maksimal!');
    return;
  }

  const validTurbMax = isNaN(turbMax) ? 30 : Math.max(5, Math.min(90, turbMax));
  const newId = 'fish-' + Date.now();
  const newFish = {
    id: newId,
    name: name,
    fullName: name,
    latinName: '',
    icon: '',
    image: pendingNewFishImageDataUrl || '',
    tempMin: tempMin,
    tempMax: tempMax,
    turbidityMax: validTurbMax,
    dailyFeed: feedDesc,
    feedDesc: feedDesc,
    desc: desc,
    forbiddenFood: forbiddenFood
  };

  appState.fishTypes.push(newFish);
  appState.selectedFishId = newId;
  saveState();

  // Reset form
  newFishName.value = '';
  resetNewFishImageInput();
  if (newFishFeedDesc) newFishFeedDesc.value = '';
  if (newFishNotes) newFishNotes.value = '';
  if (newFishForbidden) newFishForbidden.value = '';
  if (addFishFormBox) addFishFormBox.style.display = 'none';
  if (btnToggleAddFishForm) btnToggleAddFishForm.textContent = '+ Buka Form';

  renderFishUI();
  renderSensors();
  renderWaterTextSummary();
  if (typeof renderArQrGallery === 'function') renderArQrGallery();
  syncFishProfileToFirebase(newFish);

  // Simpan permanen ke Firebase Cloud agar tetap tersimpan saat hosting & muncul di AR semua perangkat
  const syncedCloud = await syncFishTypesToFirebase();
  if (syncedCloud) {
    alert(`Berhasil menambahkan tipe ikan "${name}"! Data & QR AR telah tersimpan permanen di Firebase Cloud.`);
  } else {
    alert(`Berhasil menambahkan tipe ikan "${name}" di perangkat ini. (Periksa koneksi internet agar ikut tersinkron ke Firebase Cloud.)`);
  }
}

// ========================================================
// 14. SWITCH TEMA LATAR HITAM & PUTIH (DARK / LIGHT MODE)
// ========================================================
function initThemeToggle() {
  let isDark = false;
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark') {
      isDark = true;
    } else if (!saved && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      isDark = true;
    }
  } catch (e) { }

  applyTheme(isDark);

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', () => {
      const currentDark = document.body.classList.contains('dark-theme');
      applyTheme(!currentDark);
    });
  }
}

function applyTheme(isDark) {
  if (isDark) {
    document.documentElement.classList.add('dark-theme');
    document.body.classList.add('dark-theme');
    if (themeToggleText) themeToggleText.textContent = 'Latar Putih';
    try { localStorage.setItem('theme', 'dark'); } catch (e) { }
  } else {
    document.documentElement.classList.remove('dark-theme');
    document.body.classList.remove('dark-theme');
    if (themeToggleText) themeToggleText.textContent = 'Latar Hitam';
    try { localStorage.setItem('theme', 'light'); } catch (e) { }
  }

  // Refresh tampilan chart agar sinkron dengan tema aktif
  renderFeedChart();
}

// ========================================================
// 15. DIAGRAM PERBANDINGAN PAKAN (DONUT)
// ========================================================
function initFeedChartTabs() {
  if (feedDonutChartView) {
    feedDonutChartView.style.display = 'block';
  }
}

function renderFeedChart() {
  if (!chartFeedTodayVal) return;

  const todayCount = Math.max(0, Number(appState.feedCountToday) || 0);
  const targetCount = computeDailyFeedCountTarget();
  const percent = targetCount > 0
    ? Math.min(100, Math.round((todayCount / targetCount) * 100))
    : (todayCount > 0 ? 100 : 0);
  const remainingCount = Math.max(0, targetCount - todayCount);

  // Update Statistik Angka & Badge Target (dalam berapa kali pakan keluar)
  if (chartFeedTodayVal) chartFeedTodayVal.textContent = `${todayCount} kali`;
  if (chartFeedTodayGram) chartFeedTodayGram.textContent = '';
  if (chartFeedTargetVal) chartFeedTargetVal.textContent = `${targetCount} kali`;
  if (chartFeedTargetGram) chartFeedTargetGram.textContent = '';
  if (chartFeedPercentVal) chartFeedPercentVal.textContent = `${percent}%`;
  if (chartFeedRemainingVal) {
    chartFeedRemainingVal.textContent = remainingCount > 0 ? `Sisa: ${remainingCount} kali` : 'Target Tercapai';
  }
  if (feedChartTargetBadgeEl) {
    feedChartTargetBadgeEl.textContent = `Target harian: ${targetCount} kali`;
  }
  if (feedChartTotalSummaryEl) {
    feedChartTotalSummaryEl.textContent = `${todayCount} kali (${percent}%)`;
  }

  // Render Diagram Donut (SVG Progress Ring)
  if (donutProgressRing) {
    const circumference = 389.56; // 2 * pi * 62
    const offset = circumference - (circumference * percent / 100);
    donutProgressRing.style.strokeDashoffset = offset;
  }
  if (donutPercentText) donutPercentText.textContent = `${percent}%`;
  if (donutDoneText) donutDoneText.textContent = `${todayCount} kali`;
  if (donutStorageText) {
    const cap = appState.storageCapacity || 360;
    const storagePercent = Math.max(0, Math.round((appState.storageRemaining / cap) * 100));
    donutStorageText.textContent = `${storagePercent}%`;
  }

  // Keterangan Cerdas Rekomendasi
  if (feedChartFooterNote) {
    const activeFish = getActiveFish();
    if (percent >= 100) {
      feedChartFooterNote.innerHTML = `<span>Target pakan harian <strong>${activeFish.name}</strong> telah terpenuhi (${todayCount} kali). Jaga kolam tetap bersih dari sisa pakan.</span>`;
    } else if (percent >= 50) {
      feedChartFooterNote.innerHTML = `<span>Konsumsi pakan <strong>${activeFish.name}</strong> berjalan baik (${percent}%). Tersisa <strong>${remainingCount} kali</strong> untuk sesi berikutnya.</span>`;
    } else {
      feedChartFooterNote.innerHTML = `<span>Kebutuhan harian <strong>${activeFish.name}</strong> baru terpenuhi ${percent}%. Pastikan dispenser berjalan sesuai jadwal otomatis.</span>`;
    }
  }
}


// ========================================================
// 16. KAMERA AR & GENERATOR QR CODE INFORMASI IKAN
// ========================================================
let arMediaStream = null;
let arAnimFrameId = null;
let arIsRunning = false;
let arFacingMode = 'environment';
let arLastScanAt = 0;
let arDecodeCanvas = null;
let arDecodeCtx = null;
let arCurrentDetectedFish = null;
let arLastQrBounds = null;
let arLastQrSeenAt = 0;
let arNativeDetector = null;
let arScanFrameCounter = 0;
let arDetectBusy = false;
let arIsManualPreview = false;
let arHudHovered = false;
let arTrackCur = { x: 0, y: 0, scale: 1, roll: 0, rx: 0, ry: 0, ready: false };
let arTrackTarget = { x: 0, y: 0, scale: 1, roll: 0, rx: 0, ry: 0 };

if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
  try {
    arNativeDetector = new window.BarcodeDetector({ formats: ['qr_code'] });
  } catch (e) {
    arNativeDetector = null;
  }
}

function sanitizeAsciiForQr(str) {
  return String(str || '')
    .replace(/[–—]/g, '-')
    .replace(/×/g, 'x')
    .replace(/°/g, ' C')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getFishArDetails(fish) {
  const f = fish || getActiveFish();
  const dailyFeed = f.dailyFeed || f.feedDesc || '2x sehari (porsi standar harian)';
  const info = f.desc || 'Ikan hias akuarium yang membutuhkan kualitas air bersih dan suhu stabil.';
  const forbidden = f.forbiddenFood || 'Roti tawar, nasi, makanan berminyak/berbumbu, pakan basi/berjamur, serta pelet terlalu besar.';
  return {
    id: f.id || 'custom',
    name: f.name || 'Ikan Hias',
    latinName: f.latinName || 'Spesies Akuarium / Kolam',
    image: getFishThumbnailSrc(f),
    tempMin: f.tempMin || 24,
    tempMax: f.tempMax || 28,
    turbidityMax: f.turbidityMax || 30,
    dailyFeed,
    info,
    forbidden
  };
}

/**
 * Menyusun isi QR Code yang sangat ringkas agar kotak QR besar & langsung terbaca
 * dalam < 0.1 detik bahkan lewat webcam laptop / layar HP yang memantul.
 */
function buildFishQrPayload(fish) {
  const d = getFishArDetails(fish);
  const builtInIds = ['koki', 'cupang', 'ikan-mas'];
  if (builtInIds.includes(d.id)) {
    // Versi 2 QR (25x25 kotak besar) -> instan terbaca dari jarak jauh maupun webcam standar
    return `AMBAJAYA_AR:${d.id}`;
  }
  // Untuk ikan kustom tambahan, tetap gunakan ID sinkron Cloud + info ringkas lintas perangkat
  const clip = (txt, maxLen) => {
    const clean = sanitizeAsciiForQr(txt).replace(/\|/g, '/');
    return clean.length > maxLen ? clean.slice(0, maxLen - 2).trim() + '..' : clean;
  };
  return `AMBAJAYA_AR:${sanitizeAsciiForQr(d.id)}|${clip(d.name, 22)}|${clip(d.dailyFeed, 34)}|${clip(d.forbidden, 42)}`;
}

/**
 * Mem-parse payload QR Code hasil scan kamera AR atau foto
 * Mendukung format ringkas terbaru (AMBAJAYA_AR:koki), kustom pipe, maupun format panjang lama.
 */
function parseFishQrPayload(rawText) {
  if (!rawText || typeof rawText !== 'string') return null;
  const text = rawText.trim();

  // 1. Format cepat terbaru: AMBAJAYA_AR:koki atau AMBAJAYA_AR:id|name|feed|forbidden
  if (text.startsWith('AMBAJAYA_AR:')) {
    const body = text.slice('AMBAJAYA_AR:'.length).trim();
    const parts = body.split('|');
    let id = (parts[0] || '').trim();
    if (id === 'guppy') id = 'cupang';
    if (id && Array.isArray(appState.fishTypes)) {
      const matched = appState.fishTypes.find(f => f.id === id);
      if (matched) return getFishArDetails(matched);
    }
    return {
      id: id || '',
      name: (parts[1] || id || 'Ikan Terdeteksi').trim(),
      latinName: 'Profil Ikan dari QR Code',
      image: 'Logo/ambajaya_logo.png',
      tempMin: 24,
      tempMax: 28,
      turbidityMax: 30,
      dailyFeed: (parts[2] || '2x sehari sesuai takaran standar').trim(),
      info: `Profil ikan ${(parts[1] || '').trim()} hasil pemindaian QR Code AR Ambajaya Fish.`,
      forbidden: (parts[3] || 'Roti, nasi, makanan berminyak/berbumbu, dan pakan basi.').trim()
    };
  }

  // 2. Kompatibilitas format multi-baris lama: AMBAJAYA_AR|id:koki\n...
  if (text.startsWith('AMBAJAYA_AR')) {
    const lines = text.split(/\r?\n/);
    const idMatch = lines[0].match(/id:([^\s|]+)/i);
    const id = idMatch ? idMatch[1].trim() : '';

    if (id && Array.isArray(appState.fishTypes)) {
      const matched = appState.fishTypes.find(f => f.id === id);
      if (matched) {
        return getFishArDetails(matched);
      }
    }

    const extractLine = (prefix) => {
      const line = lines.find(l => l.toLowerCase().startsWith(prefix.toLowerCase()));
      return line ? line.slice(prefix.length).trim() : '';
    };

    const parsedName = extractLine('Tipe Ikan:') || 'Ikan Terdeteksi';
    return {
      id: id || '',
      name: parsedName,
      latinName: 'Profil dari QR Code',
      image: 'Logo/ambajaya_logo.png',
      tempMin: 24,
      tempMax: 28,
      turbidityMax: 30,
      dailyFeed: extractLine('Pakan/Hari:') || '2x sehari sesuai takaran',
      info: extractLine('Info Ikan:') || 'Informasi ikan hasil pemindaian QR Code.',
      forbidden: extractLine('Pantangan:') || 'Roti, nasi, makanan berminyak/berbumbu, dan pakan basi.'
    };
  }

  // Fallback jika QR berisi JSON atau nama ikan yang ada di daftar
  try {
    const parsedJson = JSON.parse(text);
    if (parsedJson && (parsedJson.name || parsedJson.n)) {
      const matched = parsedJson.id ? appState.fishTypes.find(f => f.id === parsedJson.id) : null;
      if (matched) return getFishArDetails(matched);
      return {
        id: parsedJson.id || '',
        name: parsedJson.name || parsedJson.n,
        latinName: parsedJson.latinName || 'Profil QR Code',
        image: 'Logo/ambajaya_logo.png',
        tempMin: parsedJson.tempMin || 24,
        tempMax: parsedJson.tempMax || 28,
        turbidityMax: parsedJson.turbidityMax || 30,
        dailyFeed: parsedJson.dailyFeed || parsedJson.f || '2x sehari',
        info: parsedJson.info || parsedJson.i || text,
        forbidden: parsedJson.forbidden || parsedJson.no || 'Makanan berminyak/berbumbu & pakan basi.'
      };
    }
  } catch (e) { }

  // Cek kecocokan nama ikan sederhana di dalam QR umum
  const lower = text.toLowerCase();
  const byName = appState.fishTypes.find(f => lower.includes(f.name.toLowerCase()) || lower.includes(f.id.toLowerCase()));
  if (byName) return getFishArDetails(byName);

  return null;
}

/**
 * Menggambar QR Code tajam pada canvas dengan quiet-zone putih agar mudah di-scan kamera HP
 */
function drawQrToCanvas(canvas, payload, size = 210) {
  if (!canvas || typeof qrcode !== 'function') return false;
  try {
    const qr = qrcode(0, 'M');
    qr.addData(payload);
    qr.make();

    const moduleCount = qr.getModuleCount();
    const quietZone = 14;
    const drawArea = size - quietZone * 2;
    const cellSize = drawArea / moduleCount;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;

    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    // Latar belakang putih bersih (wajib untuk kontras scanner kamera)
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#0f172a';
    for (let row = 0; row < moduleCount; row++) {
      for (let col = 0; col < moduleCount; col++) {
        if (qr.isDark(row, col)) {
          const x = quietZone + col * cellSize;
          const y = quietZone + row * cellSize;
          ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(cellSize), Math.ceil(cellSize));
        }
      }
    }
    return true;
  } catch (err) {
    console.warn('Gagal membuat QR Code:', err);
    return false;
  }
}

/**
 * Mengekspor kartu QR Code resolusi tinggi siap cetak (PNG)
 */
function downloadFishQrCardPng(fish) {
  if (typeof qrcode !== 'function') {
    alert('Library QR Code belum termuat. Pastikan koneksi internet aktif lalu muat ulang halaman.');
    return;
  }
  const d = getFishArDetails(fish);
  const payload = buildFishQrPayload(fish);

  const W = 640;
  const H = 860;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Latar kartu putih bersih
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Header strip Calm Teal
  ctx.fillStyle = '#187a7c';
  ctx.fillRect(0, 0, W, 108);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AMBAJAYA FISH • AR QR CARD', W / 2, 48);

  ctx.fillStyle = '#d7efef';
  ctx.font = '500 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('Arahkan Kamera AR Website untuk Info Lengkap Ikan', W / 2, 82);

  // Nama Tipe Ikan
  ctx.fillStyle = '#111827';
  ctx.font = 'bold 34px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(d.name, W / 2, 162);

  ctx.fillStyle = '#5a6870';
  ctx.font = 'italic 18px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(`${d.latinName}  •  Suhu Ideal ${d.tempMin}-${d.tempMax}°C`, W / 2, 192);

  // Kotak QR Code besar di tengah
  const qrSize = 420;
  const qrX = (W - qrSize) / 2;
  const qrY = 216;
  ctx.strokeStyle = '#d3dfdd';
  ctx.lineWidth = 2;
  ctx.strokeRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);

  const qrTemp = document.createElement('canvas');
  drawQrToCanvas(qrTemp, payload, qrSize);
  ctx.drawImage(qrTemp, qrX, qrY, qrSize, qrSize);

  // Ringkasan informasi di bawah QR
  ctx.textAlign = 'left';
  const wrapText = (text, x, y, maxWidth, lineHeight, maxLines) => {
    const words = String(text || '').split(' ');
    let line = '';
    let drawnLines = 0;
    for (let i = 0; i < words.length; i++) {
      const testLine = line + (line ? ' ' : '') + words[i];
      if (ctx.measureText(testLine).width > maxWidth && line) {
        drawnLines++;
        if (drawnLines >= maxLines) {
          ctx.fillText(line + '...', x, y);
          return y + lineHeight;
        }
        ctx.fillText(line, x, y);
        line = words[i];
        y += lineHeight;
      } else {
        line = testLine;
      }
    }
    if (line) ctx.fillText(line, x, y);
    return y + lineHeight;
  };

  let curY = 678;
  ctx.fillStyle = '#187a7c';
  ctx.font = 'bold 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('PAKAN / HARI:', 44, curY);
  ctx.fillStyle = '#1f2937';
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  curY = wrapText(d.dailyFeed, 178, curY, W - 222, 22, 2) + 8;

  ctx.fillStyle = '#cc2e2e';
  ctx.font = 'bold 16px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('PANTANGAN:', 44, curY);
  ctx.fillStyle = '#374151';
  ctx.font = '500 15px "Plus Jakarta Sans", sans-serif';
  wrapText(d.forbidden, 178, curY, W - 222, 21, 3);

  // Download file PNG
  const link = document.createElement('a');
  const safeName = d.name.replace(/[^a-zA-Z0-9]+/g, '_');
  link.download = `QR_AR_${safeName}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

/**
 * Membuka jendela cetak rapi berisi semua QR Code tipe ikan
 */
function printAllFishQrCards() {
  if (typeof qrcode !== 'function') {
    alert('Library QR Code belum siap. Pastikan koneksi internet aktif.');
    return;
  }
  const cardsHtml = appState.fishTypes.map(fish => {
    const d = getFishArDetails(fish);
    const tmpCanvas = document.createElement('canvas');
    drawQrToCanvas(tmpCanvas, buildFishQrPayload(fish), 240);
    const dataUrl = tmpCanvas.toDataURL('image/png');
    return `
      <div class="print-card">
        <div class="print-head">AMBAJAYA FISH • AR QR</div>
        <h3>${escapeHtmlAttr(d.name)}</h3>
        <div class="print-sub">${escapeHtmlAttr(d.latinName)} • Ideal ${d.tempMin}-${d.tempMax}°C</div>
        <img src="${dataUrl}" alt="QR ${escapeHtmlAttr(d.name)}" class="print-qr">
        <div class="print-info">
          <p><strong>Pakan/Hari:</strong> ${escapeHtmlAttr(d.dailyFeed)}</p>
          <p><strong>Info:</strong> ${escapeHtmlAttr(d.info)}</p>
          <p class="danger"><strong>Pantangan:</strong> ${escapeHtmlAttr(d.forbidden)}</p>
        </div>
      </div>
    `;
  }).join('');

  const printWin = window.open('', '_blank', 'width=960,height=720');
  if (!printWin) {
    alert('Popup cetak diblokir browser. Izinkan popup atau gunakan tombol Download PNG pada tiap kartu QR.');
    return;
  }
  printWin.document.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Cetak QR Code AR - Ambajaya Fish</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; padding: 20px; background: #fff; color: #111827; }
      .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 18px; }
      .print-card { border: 1.5px solid #cbd5e1; border-radius: 14px; padding: 14px; text-align: center; break-inside: avoid; }
      .print-head { font-size: 11px; font-weight: 700; letter-spacing: 0.08em; color: #187a7c; margin-bottom: 4px; }
      h3 { margin: 0 0 2px; font-size: 18px; }
      .print-sub { font-size: 12px; color: #64748b; margin-bottom: 10px; }
      .print-qr { width: 190px; height: 190px; border: 1px solid #e2e8f0; border-radius: 8px; }
      .print-info { text-align: left; font-size: 11.5px; line-height: 1.45; margin-top: 10px; }
      .print-info p { margin: 4px 0; }
      .print-info p.danger { color: #b91c1c; }
      @media print { body { padding: 0; } }
    </style></head><body>
    <div class="grid">${cardsHtml}</div>
    <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 250); };<\/script>
    </body></html>`);
  printWin.document.close();
}

/**
 * Merender galeri kartu QR Code siap-scan untuk semua tipe ikan (bawaan & kustom)
 */
function renderArQrGallery() {
  const grid = document.getElementById('arQrCardsGrid');
  if (!grid) return;

  grid.innerHTML = '';
  const hasQrLib = (typeof qrcode === 'function');

  appState.fishTypes.forEach(fish => {
    const d = getFishArDetails(fish);
    const payload = buildFishQrPayload(fish);

    const card = document.createElement('div');
    card.className = 'ar-qr-card';
    card.innerHTML = `
      <div class="ar-qr-card-head">
        ${renderFishThumbHtml(fish, 'ar-qr-fish-thumb')}
        <div class="ar-qr-head-text">
          <h4>${escapeHtmlAttr(d.name)}</h4>
          <span>${escapeHtmlAttr(d.latinName)} &bull; ${d.tempMin}–${d.tempMax}°C</span>
        </div>
      </div>

      <div class="ar-qr-canvas-box">
        ${hasQrLib
        ? '<canvas class="ar-qr-canvas"></canvas>'
        : '<div class="ar-qr-offline-msg">Hubungkan internet untuk memuat generator QR Code.</div>'
      }
      </div>

      <div class="ar-qr-card-actions">
        <button type="button" class="btn btn-primary btn-sm btn-ar-download-qr">Download PNG</button>
      </div>
    `;

    const qrCanvas = card.querySelector('.ar-qr-canvas');
    if (qrCanvas && hasQrLib) {
      drawQrToCanvas(qrCanvas, payload, 196);
    }

    const dlBtn = card.querySelector('.btn-ar-download-qr');
    if (dlBtn) {
      dlBtn.addEventListener('click', () => downloadFishQrCardPng(fish));
    }

    grid.appendChild(card);
  });
}

function setArCameraStatus(state, text) {
  const dot = document.getElementById('arCameraDot');
  const txt = document.getElementById('arCameraStatusText');
  if (dot) dot.className = `status-dot ${state}`;
  if (txt) txt.textContent = text;
}

function showArHudCard(details, isManualPreview = false) {
  if (!details) return;
  arCurrentDetectedFish = details;
  arIsManualPreview = !!isManualPreview;

  const stage = document.getElementById('ar3dStage');
  const hud = document.getElementById('arHudCard');
  const reticle = document.getElementById('arReticle');
  const placeholder = document.getElementById('arPlaceholder');
  const thumb = document.getElementById('arHudFishThumb');
  const thumbWrap = document.getElementById('arHudThumbWrap');
  const nameEl = document.getElementById('arHudFishName');
  const latinEl = document.getElementById('arHudFishLatin');
  const tempChip = document.getElementById('arHudTempChip');
  const turbChip = document.getElementById('arHudTurbChip');
  const feedEl = document.getElementById('arHudDailyFeed');
  const infoEl = document.getElementById('arHudFishInfo');
  const forbidEl = document.getElementById('arHudForbidden');
  const activateBtn = document.getElementById('btnArActivateFish');

  if (thumb) {
    const isFallback = details.image === 'Logo/ambajaya_logo.png';
    thumb.src = details.image;
    thumb.alt = details.name;
    thumb.onerror = function () {
      this.onerror = null;
      this.src = 'Logo/ambajaya_logo.png';
      if (thumbWrap) thumbWrap.classList.add('is-fallback');
    };
    if (thumbWrap) thumbWrap.classList.toggle('is-fallback', isFallback);
  }
  if (nameEl) nameEl.textContent = details.name;
  if (latinEl) latinEl.textContent = details.latinName || 'Profil Ikan Kolam';
  if (tempChip) tempChip.textContent = `Suhu Ideal: ${details.tempMin}–${details.tempMax} °C`;
  if (turbChip) turbChip.textContent = `Keruh Maks: < ${details.turbidityMax}%`;
  if (feedEl) feedEl.textContent = details.dailyFeed;
  if (infoEl) infoEl.textContent = details.info;
  if (forbidEl) forbidEl.textContent = details.forbidden;

  if (activateBtn) {
    const existsInState = appState.fishTypes.some(f => f.id === details.id);
    if (existsInState) {
      const isAlreadyActive = appState.selectedFishId === details.id;
      activateBtn.style.display = '';
      activateBtn.disabled = isAlreadyActive;
      activateBtn.textContent = isAlreadyActive ? 'Sudah Aktif di Sistem' : 'Aktifkan Ikan Ini';
    } else {
      activateBtn.style.display = 'none';
    }
  }

  if (placeholder) placeholder.style.display = 'none';
  if (reticle) reticle.style.display = 'none';
  if (stage) stage.style.display = 'block';

  if (hud && stage) {
    hud.classList.toggle('ar-tracking-active', !isManualPreview);
    const rect = stage.getBoundingClientRect();
    const cx = rect.width > 0 ? rect.width / 2 : 320;
    const cy = rect.height > 0 ? rect.height / 2 : 220;
    if (isManualPreview || !arTrackCur.ready) {
      arTrackCur = { x: cx, y: cy, scale: 1, roll: 0, rx: 0, ry: 0, ready: true };
      arTrackTarget = { x: cx, y: cy, scale: 1, roll: 0, rx: 0, ry: 0 };
      applyArHudTransform(hud, arTrackCur);
    }
  }
  setArCameraStatus('online', isManualPreview ? `Hologram AR 3D: ${details.name}` : `AR 3D Mengikuti QR: ${details.name}`);
}

function hideArHudCard() {
  arCurrentDetectedFish = null;
  arLastQrBounds = null;
  arIsManualPreview = false;
  arTrackCur.ready = false;
  const stage = document.getElementById('ar3dStage');
  const hud = document.getElementById('arHudCard');
  const placeholder = document.getElementById('arPlaceholder');
  const reticle = document.getElementById('arReticle');
  if (hud) hud.classList.remove('ar-tracking-active');
  if (stage) stage.style.display = 'none';
  if (arIsRunning) {
    if (reticle) reticle.style.display = 'flex';
    setArCameraStatus('online', 'Kamera AR Aktif — Arahkan ke QR Ikan');
  } else {
    if (placeholder) placeholder.style.display = 'flex';
    setArCameraStatus('checking', 'Kamera siap diaktifkan');
  }
}

function applyArHudTransform(hud, state) {
  if (!hud || !state) return;
  hud.style.setProperty('--ar-tx', `${state.x.toFixed(1)}px`);
  hud.style.setProperty('--ar-ty', `${state.y.toFixed(1)}px`);
  hud.style.setProperty('--ar-scale', state.scale.toFixed(3));
  hud.style.setProperty('--ar-roll', `${state.roll.toFixed(2)}deg`);
  hud.style.setProperty('--ar-rx', `${state.rx.toFixed(2)}deg`);
  hud.style.setProperty('--ar-ry', `${state.ry.toFixed(2)}deg`);
}

function mapVideoPointToBox(video, boxRect, pt) {
  const videoRatio = video.videoWidth / video.videoHeight;
  const boxRatio = boxRect.width / boxRect.height;
  let scale, offsetX, offsetY;
  if (videoRatio > boxRatio) {
    scale = boxRect.height / video.videoHeight;
    offsetX = (boxRect.width - video.videoWidth * scale) / 2;
    offsetY = 0;
  } else {
    scale = boxRect.width / video.videoWidth;
    offsetX = 0;
    offsetY = (boxRect.height - video.videoHeight * scale) / 2;
  }
  return { x: pt.x * scale + offsetX, y: pt.y * scale + offsetY, scale };
}

/**
 * Menghitung posisi X, Y, skala kedalaman, rotasi & kemiringan 3D hologram
 * tepat mengikuti pergerakan QR Code ke kiri, kanan, atas, bawah, dekat & jauh!
 */
function updateAr3dTargetFromLocation(video, location) {
  const stage = document.getElementById('ar3dStage');
  const hud = document.getElementById('arHudCard');
  if (!stage || !hud || !location || !video || !video.videoWidth || !video.videoHeight) return;

  const rect = stage.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const tl = mapVideoPointToBox(video, rect, location.topLeftCorner);
  const tr = mapVideoPointToBox(video, rect, location.topRightCorner);
  const br = mapVideoPointToBox(video, rect, location.bottomRightCorner);
  const bl = mapVideoPointToBox(video, rect, location.bottomLeftCorner);

  // Pusat QR di layar (pixel viewport)
  const qrCx = (tl.x + tr.x + br.x + bl.x) / 4;
  const qrCy = (tl.y + tr.y + br.y + bl.y) / 4;

  // Lebar QR -> skala kedalaman 3D (dekat = membesar, jauh = mengecil)
  const topWidth = Math.hypot(tr.x - tl.x, tr.y - tl.y);
  const bottomWidth = Math.hypot(br.x - bl.x, br.y - bl.y);
  const leftHeight = Math.hypot(bl.x - tl.x, bl.y - tl.y);
  const rightHeight = Math.hypot(br.x - tr.x, br.y - tr.y);
  const qrSizePx = Math.max(40, (topWidth + bottomWidth + leftHeight + rightHeight) / 4);

  const isMobile = rect.width <= 540;
  const baseRefSize = isMobile ? 125 : 165;
  const targetScale = Math.max(isMobile ? 0.68 : 0.62, Math.min(1.06, qrSizePx / baseRefSize));

  // Sudut miring QR (roll) & perspektif 3D yaw/pitch
  const angleRad = Math.atan2(tr.y - tl.y, tr.x - tl.x);
  const rawRoll = (angleRad * 180) / Math.PI;
  const targetRoll = Math.max(-16, Math.min(16, rawRoll * 0.65));

  const skewY = ((leftHeight - rightHeight) / Math.max(1, qrSizePx)) * 45;
  const skewX = ((bottomWidth - topWidth) / Math.max(1, qrSizePx)) * 38;
  const posYaw = (((qrCx / rect.width) - 0.5) * 16);
  const posPitch = (-((qrCy / rect.height) - 0.5) * 12);

  const targetRy = Math.max(-18, Math.min(18, skewY + posYaw));
  const targetRx = Math.max(-14, Math.min(14, skewX + posPitch));

  // Clamp halus agar kartu 3D bergerak penuh kiri-kanan-atas-bawah tanpa terpotong keluar bingkai
  const cardW = (hud.offsetWidth || (isMobile ? 280 : 440)) * targetScale;
  const cardH = (hud.offsetHeight || (isMobile ? 310 : 250)) * targetScale;
  const margin = 10;
  const minX = Math.min(rect.width / 2, cardW / 2 + margin);
  const maxX = Math.max(rect.width / 2, rect.width - cardW / 2 - margin);
  const minY = Math.min(rect.height / 2, cardH / 2 + margin);
  const maxY = Math.max(rect.height / 2, rect.height - cardH / 2 - margin);

  const clampedX = Math.max(minX, Math.min(maxX, qrCx));
  const clampedY = Math.max(minY, Math.min(maxY, qrCy));

  arTrackTarget = {
    x: clampedX,
    y: clampedY,
    scale: targetScale,
    roll: targetRoll,
    rx: targetRx,
    ry: targetRy
  };

  if (!arTrackCur.ready) {
    arTrackCur = { ...arTrackTarget, ready: true };
  }
}

function stepAr3dSmoothTracking() {
  if (!arCurrentDetectedFish || arIsManualPreview) return;
  const hud = document.getElementById('arHudCard');
  if (!hud || !arTrackCur.ready) return;

  const ease = 0.28;
  arTrackCur.x += (arTrackTarget.x - arTrackCur.x) * ease;
  arTrackCur.y += (arTrackTarget.y - arTrackCur.y) * ease;
  arTrackCur.scale += (arTrackTarget.scale - arTrackCur.scale) * ease;
  arTrackCur.roll += (arTrackTarget.roll - arTrackCur.roll) * ease;
  arTrackCur.rx += (arTrackTarget.rx - arTrackCur.rx) * ease;
  arTrackCur.ry += (arTrackTarget.ry - arTrackCur.ry) * ease;

  applyArHudTransform(hud, arTrackCur);
}

/**
 * Menggambar bingkai pelacakan AR 4 sudut tepat mengikuti posisi QR Code di kamera
 */
function drawArTrackingOverlay(video, overlayCanvas, location, labelText) {
  if (!overlayCanvas || !video) return;
  const rect = overlayCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(rect.width * dpr);
  const targetH = Math.round(rect.height * dpr);
  if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
    overlayCanvas.width = targetW;
    overlayCanvas.height = targetH;
  }

  const ctx = overlayCanvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, rect.width, rect.height);

  if (!location || !video.videoWidth || !video.videoHeight) return;

  // Hitung pemetaan koordinat video -> viewport dengan object-fit: cover
  const videoRatio = video.videoWidth / video.videoHeight;
  const boxRatio = rect.width / rect.height;
  let scale, offsetX, offsetY;
  if (videoRatio > boxRatio) {
    scale = rect.height / video.videoHeight;
    offsetX = (rect.width - video.videoWidth * scale) / 2;
    offsetY = 0;
  } else {
    scale = rect.width / video.videoWidth;
    offsetX = 0;
    offsetY = (rect.height - video.videoHeight * scale) / 2;
  }

  const mapPt = (pt) => ({ x: pt.x * scale + offsetX, y: pt.y * scale + offsetY });
  const tl = mapPt(location.topLeftCorner);
  const tr = mapPt(location.topRightCorner);
  const br = mapPt(location.bottomRightCorner);
  const bl = mapPt(location.bottomLeftCorner);

  // Poligon AR transparan berkilau halus
  ctx.beginPath();
  ctx.moveTo(tl.x, tl.y);
  ctx.lineTo(tr.x, tr.y);
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(42, 180, 184, 0.16)';
  ctx.fill();
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = '#5eead4';
  ctx.stroke();

  // Titik sudut AR
  [tl, tr, br, bl].forEach(p => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#5eead4';
    ctx.fill();
  });

  // Label jangkar AR di atas QR
  if (labelText) {
    const cx = (tl.x + tr.x) / 2;
    const cy = Math.max(26, Math.min(tl.y, tr.y) - 14);
    ctx.font = 'bold 12px "Plus Jakarta Sans", sans-serif';
    const textW = ctx.measureText(labelText).width;
    const padX = 10;
    const pillW = textW + padX * 2;
    const pillH = 24;
    ctx.fillStyle = 'rgba(13, 25, 29, 0.86)';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(cx - pillW / 2, cy - pillH / 2, pillW, pillH, 999) : ctx.rect(cx - pillW / 2, cy - pillH / 2, pillW, pillH);
    ctx.fill();
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#f0fdfa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labelText, cx, cy + 0.5);
  }
}

function handleDetectedQrResult(rawData, location, video, overlayCanvas, ts) {
  arLastQrBounds = location;
  arLastQrSeenAt = ts;

  const parsedFish = parseFishQrPayload(rawData);
  if (parsedFish) {
    drawArTrackingOverlay(video, overlayCanvas, location, `${parsedFish.name} • AR 3D`);
    if (!arCurrentDetectedFish || arCurrentDetectedFish.name !== parsedFish.name || arIsManualPreview) {
      showArHudCard(parsedFish, false);
    }
    updateAr3dTargetFromLocation(video, location);
  } else {
    drawArTrackingOverlay(video, overlayCanvas, location, 'QR Tidak Dikenal');
  }
}

async function detectQrFromVideoFrame(video) {
  // 1. Prioritaskan native BarcodeDetector (GPU-accelerated di Chrome/Edge/Android) — jauh lebih sensitif pada layar HP & blur
  if (arNativeDetector) {
    try {
      const results = await arNativeDetector.detect(video);
      if (results && results.length > 0) {
        const hit = results[0];
        const pts = hit.cornerPoints || [];
        const bb = hit.boundingBox || { x: 0, y: 0, width: 100, height: 100 };
        const loc = (pts.length >= 4) ? {
          topLeftCorner: pts[0],
          topRightCorner: pts[1],
          bottomRightCorner: pts[2],
          bottomLeftCorner: pts[3]
        } : {
          topLeftCorner: { x: bb.x, y: bb.y },
          topRightCorner: { x: bb.x + bb.width, y: bb.y },
          bottomRightCorner: { x: bb.x + bb.width, y: bb.y + bb.height },
          bottomLeftCorner: { x: bb.x, y: bb.y + bb.height }
        };
        if (hit.rawValue) {
          return { data: hit.rawValue, location: loc };
        }
      }
    } catch (e) {
      // Fallback ke jsQR bila BarcodeDetector error di frame tertentu
    }
  }

  // 2. Fallback / Pendamping: jsQR Resolusi Tinggi (960px) + Center-Crop Zoom (area reticle)
  if (typeof jsQR !== 'function') return null;

  if (!arDecodeCanvas) {
    arDecodeCanvas = document.createElement('canvas');
    arDecodeCtx = arDecodeCanvas.getContext('2d', { willReadFrequently: true });
  }

  arScanFrameCounter++;
  const vw = video.videoWidth;
  const vh = video.videoHeight;

  // Saat sedang melacak QR aktif, selalu scan full-frame agar QR tetap terlacak di pojok kiri/kanan/atas/bawah!
  const useCenterCrop = (!arCurrentDetectedFish && (arScanFrameCounter % 2 === 1));
  if (useCenterCrop) {
    const cropW = Math.round(vw * 0.62);
    const cropH = Math.round(vh * 0.72);
    const sx = Math.round((vw - cropW) / 2);
    const sy = Math.round((vh - cropH) / 2);
    const dw = Math.min(720, cropW);
    const dh = Math.round(dw * (cropH / cropW));
    if (arDecodeCanvas.width !== dw || arDecodeCanvas.height !== dh) {
      arDecodeCanvas.width = dw;
      arDecodeCanvas.height = dh;
    }
    arDecodeCtx.drawImage(video, sx, sy, cropW, cropH, 0, 0, dw, dh);
    const imgData = arDecodeCtx.getImageData(0, 0, dw, dh);
    const code = jsQR(imgData.data, dw, dh, { inversionAttempts: 'attemptBoth' });
    if (code && code.data) {
      const scaleX = cropW / dw;
      const scaleY = cropH / dh;
      return {
        data: code.data,
        location: {
          topLeftCorner: { x: sx + code.location.topLeftCorner.x * scaleX, y: sy + code.location.topLeftCorner.y * scaleY },
          topRightCorner: { x: sx + code.location.topRightCorner.x * scaleX, y: sy + code.location.topRightCorner.y * scaleY },
          bottomRightCorner: { x: sx + code.location.bottomRightCorner.x * scaleX, y: sy + code.location.bottomRightCorner.y * scaleY },
          bottomLeftCorner: { x: sx + code.location.bottomLeftCorner.x * scaleX, y: sy + code.location.bottomLeftCorner.y * scaleY }
        }
      };
    }
  } else {
    const maxDim = 960;
    const ratio = Math.min(1, maxDim / Math.max(vw, vh));
    const dw = Math.round(vw * ratio);
    const dh = Math.round(vh * ratio);
    if (arDecodeCanvas.width !== dw || arDecodeCanvas.height !== dh) {
      arDecodeCanvas.width = dw;
      arDecodeCanvas.height = dh;
    }
    arDecodeCtx.drawImage(video, 0, 0, dw, dh);
    const imgData = arDecodeCtx.getImageData(0, 0, dw, dh);
    const code = jsQR(imgData.data, dw, dh, { inversionAttempts: 'attemptBoth' });
    if (code && code.data) {
      const invRatio = 1 / ratio;
      return {
        data: code.data,
        location: {
          topLeftCorner: { x: code.location.topLeftCorner.x * invRatio, y: code.location.topLeftCorner.y * invRatio },
          topRightCorner: { x: code.location.topRightCorner.x * invRatio, y: code.location.topRightCorner.y * invRatio },
          bottomRightCorner: { x: code.location.bottomRightCorner.x * invRatio, y: code.location.bottomRightCorner.y * invRatio },
          bottomLeftCorner: { x: code.location.bottomLeftCorner.x * invRatio, y: code.location.bottomLeftCorner.y * invRatio }
        }
      };
    }
  }
  return null;
}

function arScanLoop(ts) {
  if (!arIsRunning) return;
  arAnimFrameId = requestAnimationFrame(arScanLoop);

  // Interpolasi 60FPS agar pergerakan kartu AR 3D mengikuti QR super mulus
  stepAr3dSmoothTracking();

  const video = document.getElementById('arVideo');
  const overlayCanvas = document.getElementById('arOverlayCanvas');
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;

  const minInterval = arNativeDetector ? 40 : 75;
  if (arDetectBusy || ts - arLastScanAt < minInterval) return;
  arLastScanAt = ts;
  arDetectBusy = true;

  detectQrFromVideoFrame(video)
    .then((hit) => {
      if (!arIsRunning) return;
      if (hit && hit.data) {
        handleDetectedQrResult(hit.data, hit.location, video, overlayCanvas, ts);
      } else {
        const lostMs = ts - arLastQrSeenAt;
        if (overlayCanvas && lostMs > 450) {
          const ctx = overlayCanvas.getContext('2d');
          ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
          arLastQrBounds = null;
        }
        // Jika QR dijauhkan dari kamera > 1.8 detik (dan kursor tidak sedang menekan kartu),
        // sembunyikan otomatis agar siap mendeteksi QR berikutnya secara realtime
        if (arCurrentDetectedFish && !arIsManualPreview && !arHudHovered && lostMs > 1800) {
          hideArHudCard();
        }
      }
    })
    .catch(() => { })
    .finally(() => {
      arDetectBusy = false;
    });
}

async function startArCamera() {
  if (arIsRunning) return;

  const video = document.getElementById('arVideo');
  const placeholder = document.getElementById('arPlaceholder');
  const placeholderTitle = document.getElementById('arPlaceholderTitle');
  const placeholderDesc = document.getElementById('arPlaceholderDesc');
  const reticle = document.getElementById('arReticle');
  const toggleBtnText = document.getElementById('btnToggleArCameraText');
  const switchBtn = document.getElementById('btnSwitchArCamera');

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    setArCameraStatus('offline', 'Kamera butuh HTTPS / localhost');
    if (placeholder) placeholder.style.display = 'flex';
    if (placeholderTitle) placeholderTitle.textContent = 'Kamera Tidak Tersedia di Mode Ini';
    if (placeholderDesc) {
      placeholderDesc.innerHTML = 'Browser membatasi akses kamera langsung jika dibuka lewat <code>file://</code>. Gunakan <strong>localhost / HTTPS</strong>, atau pakai tombol <strong>Scan dari Foto QR</strong> / <strong>Tampilkan AR</strong> pada kartu QR di bawah.';
    }
    return;
  }

  setArCameraStatus('checking', 'Membuka kamera AR...');

  try {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: arFacingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
    } catch (e1) {
      stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
    }

    arMediaStream = stream;
    arIsRunning = true;

    if (video) {
      video.srcObject = stream;
      await video.play().catch(() => { });
    }
    if (placeholder) placeholder.style.display = 'none';
    if (reticle && !arCurrentDetectedFish) reticle.style.display = 'flex';
    if (toggleBtnText) toggleBtnText.textContent = 'Matikan Kamera';
    if (switchBtn) switchBtn.disabled = false;

    setArCameraStatus('online', 'Kamera AR Aktif — Arahkan ke QR Ikan');
    arAnimFrameId = requestAnimationFrame(arScanLoop);
  } catch (err) {
    console.warn('Gagal mengakses kamera AR:', err);
    arIsRunning = false;
    setArCameraStatus('offline', 'Izin kamera ditolak / tidak ditemukan');
    if (placeholder) placeholder.style.display = 'flex';
    if (placeholderTitle) placeholderTitle.textContent = 'Akses Kamera Belum Diizinkan';
    if (placeholderDesc) {
      placeholderDesc.innerHTML = `Izinkan akses kamera pada browser untuk memindai QR secara langsung (${escapeHtmlAttr(err.message || 'Permission denied')}). Anda tetap bisa memakai <strong>Scan dari Foto QR</strong> atau tombol <strong>Tampilkan AR</strong> di bawah.`;
    }
  }
}

function stopArCamera() {
  arIsRunning = false;
  if (arAnimFrameId) {
    cancelAnimationFrame(arAnimFrameId);
    arAnimFrameId = null;
  }
  if (arMediaStream) {
    arMediaStream.getTracks().forEach(track => track.stop());
    arMediaStream = null;
  }
  const video = document.getElementById('arVideo');
  if (video) video.srcObject = null;

  const overlayCanvas = document.getElementById('arOverlayCanvas');
  if (overlayCanvas) {
    const ctx = overlayCanvas.getContext('2d');
    ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  }

  const placeholder = document.getElementById('arPlaceholder');
  const reticle = document.getElementById('arReticle');
  const toggleBtnText = document.getElementById('btnToggleArCameraText');
  const switchBtn = document.getElementById('btnSwitchArCamera');

  if (placeholder && !arCurrentDetectedFish) placeholder.style.display = 'flex';
  if (reticle) reticle.style.display = 'none';
  if (toggleBtnText) toggleBtnText.textContent = 'Mulai Kamera AR';
  if (switchBtn) switchBtn.disabled = true;
  setArCameraStatus('checking', 'Kamera nonaktif');
}

async function switchArCamera() {
  arFacingMode = (arFacingMode === 'environment') ? 'user' : 'environment';
  if (arIsRunning) {
    stopArCamera();
    await startArCamera();
  }
}

function handleArImageScan(e) {
  const file = e.target && e.target.files ? e.target.files[0] : null;
  if (!file) return;
  if (typeof jsQR !== 'function') {
    alert('Library pemindai QR belum termuat. Pastikan koneksi internet aktif.');
    e.target.value = '';
    return;
  }

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const maxDim = 1000;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imgData.data, canvas.width, canvas.height, { inversionAttempts: 'attemptBoth' });

      if (code && code.data) {
        const parsed = parseFishQrPayload(code.data);
        if (parsed) {
          showArHudCard(parsed, false);
          const viewport = document.getElementById('arViewport');
          if (viewport) viewport.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
          alert(`QR Code terbaca, namun bukan format QR Ikan Ambajaya Fish:\n\n${code.data}`);
        }
      } else {
        alert('QR Code tidak ditemukan di dalam foto tersebut. Pastikan gambar QR jelas dan tidak terpotong.');
      }
      e.target.value = '';
    };
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function initArFeature() {
  renderArQrGallery();

  const btnToggle = document.getElementById('btnToggleArCamera');
  const btnStartOverlay = document.getElementById('btnStartArOverlay');
  const btnSwitch = document.getElementById('btnSwitchArCamera');
  const imgInput = document.getElementById('arImageScanInput');
  const btnCloseHud = document.getElementById('btnArCloseHud');
  const btnScanAgain = document.getElementById('btnArScanAgain');
  const btnActivateFish = document.getElementById('btnArActivateFish');
  const btnScrollQr = document.getElementById('btnScrollToQrGallery');
  const btnPrintAll = document.getElementById('btnPrintAllQr');

  if (btnToggle) {
    btnToggle.addEventListener('click', () => {
      if (arIsRunning) stopArCamera();
      else startArCamera();
    });
  }
  if (btnStartOverlay) {
    btnStartOverlay.addEventListener('click', () => startArCamera());
  }
  if (btnSwitch) {
    btnSwitch.addEventListener('click', switchArCamera);
  }
  if (imgInput) {
    imgInput.addEventListener('change', handleArImageScan);
  }
  if (btnCloseHud) {
    btnCloseHud.addEventListener('click', hideArHudCard);
  }
  if (btnScanAgain) {
    btnScanAgain.addEventListener('click', () => {
      hideArHudCard();
      if (!arIsRunning) startArCamera();
    });
  }
  if (btnActivateFish) {
    btnActivateFish.addEventListener('click', () => {
      if (arCurrentDetectedFish && arCurrentDetectedFish.id) {
        selectFishType(arCurrentDetectedFish.id);
        btnActivateFish.disabled = true;
        btnActivateFish.textContent = 'Sudah Aktif di Sistem';
      }
    });
  }
  if (btnScrollQr) {
    btnScrollQr.addEventListener('click', () => {
      const target = document.getElementById('arQrGallerySection');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }
  if (btnPrintAll) {
    btnPrintAll.addEventListener('click', printAllFishQrCards);
  }

  // Tahan auto-hide saat pengguna sedang mengarahkan kursor ke kartu AR untuk klik tombol
  const arHudCardEl = document.getElementById('arHudCard');
  if (arHudCardEl) {
    arHudCardEl.addEventListener('pointerenter', () => { arHudHovered = true; });
    arHudCardEl.addEventListener('pointerleave', () => { arHudHovered = false; });
  }

  // Interaksi putar 3D hologram dengan kursor/sentuhan hanya saat mode Preview Manual
  const arViewport = document.getElementById('arViewport');
  if (arViewport) {
    arViewport.addEventListener('pointermove', (e) => {
      if (!arCurrentDetectedFish || !arIsManualPreview) return;
      const hud = document.getElementById('arHudCard');
      if (!hud) return;
      const rect = arViewport.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      hud.style.setProperty('--ar-ry', `${(nx * 10).toFixed(2)}deg`);
      hud.style.setProperty('--ar-rx', `${(-ny * 8).toFixed(2)}deg`);
    });
    arViewport.addEventListener('pointerleave', () => {
      if (!arIsManualPreview) return;
      const hud = document.getElementById('arHudCard');
      if (hud) {
        hud.style.setProperty('--ar-rx', '0deg');
        hud.style.setProperty('--ar-ry', '0deg');
      }
    });
  }

  window.addEventListener('beforeunload', () => stopArCamera());
}
