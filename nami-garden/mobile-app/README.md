# اپلیکیشن اندروید Nami Garden

## معرفی

اپلیکیشن اندروید Nami Garden با Capacitor 8 ساخته می‌شود. برنامه از کد وب موجود در پوشه `../website` استفاده می‌کند؛ بنابراین منطق رابط و اتصال Firebase بین وب و اندروید مشترک است.

## فایل‌ها

| فایل | نقش |
|---|---|
| `package.json` | وابستگی‌های Capacitor و فرمان‌های npm |
| `capacitor.config.json` | شناسه برنامه، نام و مسیر فایل‌های وب |
| `../website/` | HTML، CSS و JavaScript مشترک سایت و اپلیکیشن |

پوشه `android/` توسط فرمان `npx cap add android` ساخته می‌شود و در این ساختار خروجی محلی Capacitor است؛ فایل‌های آن در Git نادیده گرفته شده‌اند تا از روی تنظیمات پروژه قابل بازسازی باشد.

## پیش‌نیازها

- Node.js نسخه 22 یا بالاتر.
- Android Studio و Android SDK.
- JDK 21 برای زنجیره ساخت پروژه فعلی.
- گوشی اندرویدی با USB debugging یا Android Virtual Device.

## راه‌اندازی از مخزن

در ترمینال به همین پوشه بروید:

```powershell
cd nami-garden/mobile-app
npm install
npx cap add android
npx cap sync android
npx cap open android
```

فرمان `cap add android` فقط بار اول لازم است. پس از ایجاد پروژه بومی، برای انتقال تغییرات وب از این دستور استفاده کنید:

```powershell
npx cap sync android
```

برای اجرای برنامه روی شبیه‌ساز یا دستگاه متصل:

```powershell
npx cap run android
```

## ساخت APK آزمایشی

بعد از ایجاد پروژه بومی و نصب وابستگی‌های Gradle:

```powershell
cd android
.\gradlew.bat assembleDebug
```

فایل خروجی در مسیر زیر ساخته می‌شود:

`android/app/build/outputs/apk/debug/app-debug.apk`

## اتصال به Firebase

پیش از اجرای برنامه، راهنمای [وب‌سایت](../website/README.md) را برای ساخت فایل محلی `firebase-config.js` و تنظیم Authentication و Realtime Database انجام دهید. چون اپلیکیشن از همان فایل‌های وب استفاده می‌کند، تنظیمات و منطق نمایش داده مشترک است.

برای دریافت داده زنده، گوشی باید اینترنت داشته باشد و منبع داده (فعلاً Wokwi) نیز باید اطلاعات را در مسیر `greenhouse` بنویسد.

## وضعیت قابلیت‌ها

- رابط موبایل و پشتیبانی راست‌چین: پیاده‌سازی شده.
- ورود Firebase و شنود زنده دیتابیس: در کد مشترک وب پیاده‌سازی شده و به تنظیمات پروژه نیاز دارد.
- دریافت آب‌وهوای تهران: از Open-Meteo.
- اعلان پس‌زمینه با FCM: هنوز پیاده‌سازی نشده.
- تاریخچه دائمی رویدادها: هنوز پیاده‌سازی نشده.
- پاسخ واقعی Gemini: هنوز نیازمند Backend امن است.

## امنیت و انتشار

رمز کارکنان و توکن Firebase را داخل کد یا مخزن ثبت نکنید. برای انتشار عمومی APK باید برنامه با کلید امضای اختصاصی امضا شود؛ keystore و رمز آن نباید وارد Git شوند.
