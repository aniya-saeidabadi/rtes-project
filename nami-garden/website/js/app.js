/*
 * ============================================================
 * Nami Garden | app.js
 * منطق پنل وب و اپلیکیشن Capacitor
 *
 * مسئولیت‌ها:
 * - ورود/خروج کارکنان با Firebase Authentication
 * - شنود زنده مسیر greenhouse در Realtime Database
 * - نمایش سنسورها و تجهیزات
 * - رسم نمودار دما و رطوبت
 * - دریافت مستقل آب‌وهوای تهران از Open-Meteo
 * - ثبت تغییرات مشاهده‌شده در رویدادهای همان نشست
 *
 * نکته: تاریخچه دائمی و اعلان پس‌زمینه در این فایل پیاده نشده‌اند.
 * ============================================================
 */

import { initializeApp } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
import {
    getAuth,
    onAuthStateChanged,
    signInWithEmailAndPassword,
    signOut,
    setPersistence,
    browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import {
    getDatabase,
    ref,
    onValue
} from "https://www.gstatic.com/firebasejs/13.2.0/firebase-database.js";

/* بارگذاری تنظیمات محلی Firebase؛ فایل واقعی در Git نادیده گرفته می‌شود. */
let firebaseConfig = null;
try {
    ({ firebaseConfig } = await import("./firebase-config.js"));
} catch (error) {
    console.warn("فایل js/firebase-config.js پیدا نشد؛ از روی فایل نمونه آن را بسازید.");
}

/* متغیرهای مشترک برنامه */
let auth = null;
let database = null;
let stopGreenhouseListener = null;
let environmentChart = null;
let previousSnapshot = null;

const MAX_CHART_POINTS = 24;
const TEHRAN_WEATHER_URL =
    "https://api.open-meteo.com/v1/forecast" +
    "?latitude=35.6892&longitude=51.3890" +
    "&current=temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,weather_code" +
    "&temperature_unit=celsius&wind_speed_unit=kmh&precipitation_unit=mm&timezone=Asia%2FTehran";

/* ابزارهای عمومی */
const byId = (id) => document.getElementById(id);

function setText(id, value) {
    const element = byId(id);
    if (element) element.textContent = value;
}

function numberOrNull(value) {
    if (value === null || value === undefined || value === "") return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

function formatFa(value, maximumFractionDigits = 1) {
    if (numberOrNull(value) === null) return "—";
    return new Intl.NumberFormat("fa-IR", { maximumFractionDigits }).format(Number(value));
}

function tehranTime() {
    return new Intl.DateTimeFormat("fa-IR", {
        timeZone: "Asia/Tehran",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false
    }).format(new Date());
}

/* نمایش تاریخ شمسی و ساعت تهران */
function startClock() {
    const dateNode = byId("current-date");
    const timeNode = byId("current-time");
    if (!dateNode || !timeNode) return;

    const refresh = () => {
        const now = new Date();
        dateNode.textContent = new Intl.DateTimeFormat("fa-IR", {
            timeZone: "Asia/Tehran",
            weekday: "long",
            day: "numeric",
            month: "long"
        }).format(now);
        timeNode.textContent = tehranTime();
    };

    refresh();
    window.setInterval(refresh, 1000);
}

/* باز و بسته کردن منوی کناری در موبایل */
function setupMobileNavigation() {
    const button = byId("menu-toggle");
    const sidebar = byId("sidebar");
    if (!button || !sidebar) return;

    button.addEventListener("click", () => {
        const opened = sidebar.classList.toggle("sidebar--open");
        button.setAttribute("aria-expanded", String(opened));
    });

    document.querySelectorAll(".nav-link").forEach((link) => {
        link.addEventListener("click", () => {
            sidebar.classList.remove("sidebar--open");
            button.setAttribute("aria-expanded", "false");
            document.querySelectorAll(".nav-link").forEach((item) => item.classList.remove("nav-link--active"));
            link.classList.add("nav-link--active");
        });
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            sidebar.classList.remove("sidebar--open");
            button.setAttribute("aria-expanded", "false");
        }
    });
}

/* وضعیت اتصال */
function setConnectionStatus(message, online = false) {
    setText("connection-status", message);
    const dot = byId("connection-dot");
    if (dot) dot.classList.toggle("is-online", online);
}

/* برچسب وضعیت */
function setPill(id, label, state = "unknown") {
    const element = byId(id);
    if (!element) return;
    element.textContent = label;
    element.className = "status-pill status-pill--" + state;
}

/* تبدیل مقدار بولی تجهیزات به برچسب فارسی */
function setDeviceStatus(id, value) {
    if (typeof value !== "boolean") {
        setPill(id, "نامشخص", "unknown");
    } else if (value) {
        setPill(id, "روشن", "on");
    } else {
        setPill(id, "خاموش", "off");
    }
}

/* ساخت نمودار Chart.js */
function createEnvironmentChart() {
    const canvas = byId("environment-chart");
    if (!canvas || typeof window.Chart === "undefined") {
        console.error("Chart.js بارگذاری نشده است.");
        return;
    }

    environmentChart = new window.Chart(canvas, {
        type: "line",
        data: {
            labels: [],
            datasets: [
                {
                    label: "دمای داخل (°C)",
                    data: [],
                    borderColor: "#e98225",
                    backgroundColor: "rgba(233,130,37,.10)",
                    borderWidth: 2.5,
                    tension: 0.35,
                    fill: true,
                    yAxisID: "temperature"
                },
                {
                    label: "رطوبت هوا (%)",
                    data: [],
                    borderColor: "#2f8056",
                    backgroundColor: "rgba(47,128,86,.08)",
                    borderWidth: 2.5,
                    tension: 0.35,
                    fill: true,
                    yAxisID: "humidity"
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            animation: false,
            interaction: { mode: "index", intersect: false },
            plugins: {
                legend: {
                    position: "bottom",
                    labels: { usePointStyle: true, font: { family: "Vazirmatn" } }
                },
                tooltip: {
                    rtl: true,
                    titleFont: { family: "Vazirmatn" },
                    bodyFont: { family: "Vazirmatn" }
                }
            },
            scales: {
                x: { ticks: { font: { family: "Vazirmatn" } } },
                temperature: {
                    type: "linear",
                    position: "left",
                    suggestedMin: 0,
                    suggestedMax: 40,
                    title: { display: true, text: "دما (°C)", font: { family: "Vazirmatn" } }
                },
                humidity: {
                    type: "linear",
                    position: "right",
                    min: 0,
                    max: 100,
                    grid: { drawOnChartArea: false },
                    title: { display: true, text: "رطوبت (%)", font: { family: "Vazirmatn" } }
                }
            }
        }
    });
}

/* افزودن نقطه جدید به نمودار */
function appendChartPoint(temperature, humidity) {
    if (!environmentChart || temperature === null || humidity === null) return;

    environmentChart.data.labels.push(tehranTime());
    environmentChart.data.datasets[0].data.push(temperature);
    environmentChart.data.datasets[1].data.push(humidity);

    while (environmentChart.data.labels.length > MAX_CHART_POINTS) {
        environmentChart.data.labels.shift();
        environmentChart.data.datasets.forEach((dataset) => dataset.data.shift());
    }

    environmentChart.update("none");
}

/* ساخت یک رویداد در صفحه؛ این تابع به Firebase چیزی نمی‌نویسد. */
function appendEvent(title, detail, warning = false) {
    const list = byId("event-list");
    if (!list) return;

    if (list.querySelector(".empty-state")) list.replaceChildren();

    const item = document.createElement("li");
    item.className = "event-item" + (warning ? " event-item--warning" : "");

    const symbol = document.createElement("span");
    symbol.className = "event-symbol";
    symbol.textContent = warning ? "!" : "✓";

    const copy = document.createElement("span");
    copy.className = "event-copy";

    const heading = document.createElement("strong");
    heading.textContent = title;

    const description = document.createElement("small");
    description.textContent = detail;

    copy.append(heading, description);

    const time = document.createElement("time");
    time.textContent = tehranTime();

    item.append(symbol, copy, time);
    list.prepend(item);

    while (list.children.length > 10) list.removeChild(list.lastElementChild);
}

/* مقایسه snapshotها برای شناسایی تغییرات */
function detectChanges(nextData) {
    if (!previousSnapshot) {
        const list = byId("event-list");
        if (list) list.replaceChildren();
        appendEvent("دریافت اولیه داده‌ها", "ارتباط زنده با مسیر greenhouse برقرار شد.");
        previousSnapshot = nextData;
        return;
    }

    const oldSensors = previousSnapshot.sensors || {};
    const newSensors = nextData.sensors || {};
    const oldDevices = previousSnapshot.actuators || {};
    const newDevices = nextData.actuators || {};

    const oldTemperature = numberOrNull(oldSensors.temperature);
    const newTemperature = numberOrNull(newSensors.temperature);
    if (oldTemperature !== null && newTemperature !== null && oldTemperature < 30 && newTemperature >= 30) {
        appendEvent("افزایش دمای گلخانه", "دمای داخل به ۳۰ درجه یا بیشتر رسیده است.", true);
    }

    const oldSoil = numberOrNull(oldSensors.soilMoisture);
    const newSoil = numberOrNull(newSensors.soilMoisture);
    if (oldSoil !== null && newSoil !== null && oldSoil > 30 && newSoil <= 30) {
        appendEvent("کاهش رطوبت خاک", "رطوبت خاک به آستانه تعریف‌شده رسیده است.", true);
    }

    const names = { fan: "فن تهویه", pump: "پمپ آبیاری", growLight: "چراغ رشد" };
    Object.keys(names).forEach((key) => {
        if (typeof oldDevices[key] === "boolean" &&
            typeof newDevices[key] === "boolean" &&
            oldDevices[key] !== newDevices[key]) {
            appendEvent(
                "تغییر وضعیت " + names[key],
                names[key] + (newDevices[key] ? " روشن شد." : " خاموش شد.")
            );
        }
    });

    previousSnapshot = nextData;
}

/* به‌روزرسانی شمارنده هشدارهای فعلی */
function updateAlertCount(sensors) {
    const temperature = numberOrNull(sensors.temperature);
    const soil = numberOrNull(sensors.soilMoisture);
    let count = 0;
    if (temperature !== null && temperature >= 30) count++;
    if (soil !== null && soil <= 30) count++;
    setText("alert-count", formatFa(count, 0));
}

/* به‌روزرسانی همه کارت‌ها با snapshot جدید Firebase */
function updateDashboard(data) {
    if (!data || typeof data !== "object") return;

    const sensors = data.sensors || {};
    const actuators = data.actuators || {};

    const temperature = numberOrNull(sensors.temperature);
    const humidity = numberOrNull(sensors.humidity);
    const soil = numberOrNull(sensors.soilMoisture);
    const light = numberOrNull(sensors.lightLevel);

    setText("temperature-value", formatFa(temperature));
    setText("air-humidity-value", formatFa(humidity, 0));
    setText("soil-moisture-value", formatFa(soil, 0));
    setText("light-value", formatFa(light, 0));

    setPill("temperature-status", temperature === null ? "نامشخص" : temperature >= 30 ? "دمای بالا" : "عادی",
        temperature === null ? "unknown" : temperature >= 30 ? "warning" : "normal");

    setPill("air-humidity-status", humidity === null ? "نامشخص" : "دریافت شد",
        humidity === null ? "unknown" : "normal");

    setPill("soil-moisture-status", soil === null ? "نامشخص" : soil <= 30 ? "خاک خشک" : "دریافت شد",
        soil === null ? "unknown" : soil <= 30 ? "warning" : "normal");

    setPill("light-status", light === null ? "نامشخص" : "دریافت شد",
        light === null ? "unknown" : "normal");

    setDeviceStatus("fan-status", actuators.fan);
    setDeviceStatus("pump-status", actuators.pump);
    setDeviceStatus("grow-light-status", actuators.growLight);

    appendChartPoint(temperature, humidity);
    detectChanges(data);
    updateAlertCount(sensors);
    setConnectionStatus("متصل و در حال دریافت", true);

    const badge = document.querySelector(".live-badge");
    if (badge) {
        badge.classList.add("is-live");
        setText("data-state", "داده زنده");
    }

    setText("last-update", "آخرین دریافت از کنترل‌کننده: " + tehranTime());
}

/* شروع شنود زنده Realtime Database */
function startGreenhouseListener() {
    if (stopGreenhouseListener) stopGreenhouseListener();

    const greenhouseRef = ref(database, "greenhouse");

    stopGreenhouseListener = onValue(
        greenhouseRef,
        (snapshot) => {
            const data = snapshot.val();
            if (!data) {
                setConnectionStatus("دیتابیس خالی است", true);
                setText("last-update", "مسیر greenhouse هنوز داده‌ای ندارد.");
                return;
            }
            updateDashboard(data);
        },
        (error) => {
            console.error("Firebase Realtime Database:", error);
            setConnectionStatus(
                error.code === "PERMISSION_DENIED" ? "دسترسی خواندن مجاز نیست" : "خطا در دریافت داده",
                false
            );
        }
    );
}

/* شرح فارسی کدهای وضعیت آب‌وهوا */
function weatherDescription(code) {
    const descriptions = {
        0: "آسمان صاف", 1: "عمدتاً صاف", 2: "نیمه‌ابری", 3: "ابری",
        45: "مه‌آلود", 48: "مه یخ‌زده",
        51: "نم‌نم باران", 53: "بارش ریز", 55: "بارش ریز شدید",
        61: "باران خفیف", 63: "باران متوسط", 65: "باران شدید",
        71: "برف خفیف", 73: "برف متوسط", 75: "برف شدید",
        80: "رگبار خفیف", 81: "رگبار متوسط", 82: "رگبار شدید",
        95: "رعدوبرق", 96: "رعدوبرق همراه تگرگ", 99: "رعدوبرق شدید"
    };
    return descriptions[code] || "وضعیت جوی متغیر";
}

/* دریافت مستقیم آب‌وهوای تهران؛ مستقل از دمای داخل گلخانه */
async function loadTehranWeather() {
    try {
        const response = await fetch(TEHRAN_WEATHER_URL, { cache: "no-store" });
        if (!response.ok) throw new Error("پاسخ سرویس هواشناسی: HTTP " + response.status);

        const payload = await response.json();
        if (!payload.current) throw new Error("داده جاری در پاسخ وجود ندارد.");

        const current = payload.current;
        setText("weather-temperature", formatFa(current.temperature_2m));
        setText("weather-humidity", formatFa(current.relative_humidity_2m, 0) + "٪");
        setText("weather-wind", formatFa(current.wind_speed_10m) + " km/h");
        setText("weather-rain", formatFa(current.precipitation) + " mm");
        setText("weather-description", weatherDescription(Number(current.weather_code)));
        setText("weather-updated", "Open-Meteo | آخرین دریافت: " + tehranTime());
    } catch (error) {
        console.warn("دریافت آب‌وهوای تهران ناموفق بود:", error);
        setText("weather-updated", "در دریافت اطلاعات هواشناسی خطا رخ داد.");
    }
}

/* مدیریت فرم ورود */
function showLogin(show) {
    const overlay = byId("login-overlay");
    if (overlay) overlay.hidden = !show;
}

function loginMessage(message, isError = true) {
    const node = byId("login-message");
    if (!node) return;
    node.textContent = message;
    node.style.color = isError ? "#c94b45" : "#21804e";
}

function setupLoginForm() {
    const form = byId("login-form");
    if (!form) return;

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const email = byId("login-email").value.trim();
        const password = byId("login-password").value;
        const button = byId("login-submit");

        button.disabled = true;
        button.textContent = "در حال ورود...";

        try {
            await setPersistence(auth, browserSessionPersistence);
            await signInWithEmailAndPassword(auth, email, password);
            byId("login-password").value = "";
            loginMessage("ورود موفق بود.", false);
        } catch (error) {
            console.error("خطای ورود Firebase:", error);
            const messages = {
                "auth/invalid-email": "فرمت ایمیل معتبر نیست.",
                "auth/invalid-credential": "ایمیل یا رمز عبور صحیح نیست.",
                "auth/too-many-requests": "تلاش‌های زیاد؛ کمی بعد دوباره امتحان کنید.",
                "auth/network-request-failed": "اتصال اینترنت را بررسی کنید."
            };
            loginMessage(messages[error.code] || "ورود انجام نشد؛ تنظیمات و حساب را بررسی کنید.");
        } finally {
            button.disabled = false;
            button.textContent = "ورود به پنل";
        }
    });
}

/* خروج از حساب و قطع شنونده دیتابیس */
function setupLogoutButton() {
    const button = byId("logout-button");
    if (!button) return;

    button.addEventListener("click", async () => {
        try {
            if (stopGreenhouseListener) stopGreenhouseListener();
            stopGreenhouseListener = null;
            previousSnapshot = null;
            await signOut(auth);
        } catch (error) {
            console.error("خطا هنگام خروج:", error);
        }
    });
}

/* مشاهده تغییر وضعیت احراز هویت */
function watchAuthentication() {
    onAuthStateChanged(auth, (user) => {
        if (user) {
            showLogin(false);
            setText("staff-email", user.email || "کاربر مجاز");
            byId("logout-button").hidden = false;
            setConnectionStatus("در حال اتصال به دیتابیس...", false);
            startGreenhouseListener();
        } else {
            if (stopGreenhouseListener) stopGreenhouseListener();
            stopGreenhouseListener = null;
            previousSnapshot = null;
            byId("logout-button").hidden = true;
            setText("staff-email", "کاربر مهمان");
            setConnectionStatus("ورود لازم است", false);
            showLogin(true);
        }
    });
}

/* اعتبارسنجی اولیه فایل تنظیمات */
function hasValidFirebaseConfig(config) {
    const keys = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
    return !!config && keys.every((key) => {
        const value = config[key];
        return typeof value === "string" && value.trim() &&
            !value.includes("YOUR_") &&
            !value.includes("REGION");
    });
}

/* شروع برنامه */
async function initializeNamiGarden() {
    startClock();
    setupMobileNavigation();
    createEnvironmentChart();

    loadTehranWeather();
    window.setInterval(loadTehranWeather, 10 * 60 * 1000);

    if (!hasValidFirebaseConfig(firebaseConfig)) {
        showLogin(true);
        loginMessage("فایل js/firebase-config.js را از روی نمونه بسازید و تنظیمات پروژه خود را وارد کنید.");
        setConnectionStatus("تنظیمات Firebase ناقص است", false);
        return;
    }

    try {
        const app = initializeApp(firebaseConfig);
        auth = getAuth(app);
        database = getDatabase(app);

        setupLoginForm();
        setupLogoutButton();
        watchAuthentication();
    } catch (error) {
        console.error("راه‌اندازی Firebase ناموفق بود:", error);
        showLogin(true);
        loginMessage("راه‌اندازی Firebase ناموفق بود؛ تنظیمات پروژه را بررسی کنید.");
        setConnectionStatus("خطای راه‌اندازی", false);
    }
}

initializeNamiGarden();
