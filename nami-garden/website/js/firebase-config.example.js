/*
 * نمونه تنظیمات Firebase Web App
 *
 * برای اجرای محلی:
 * 1. این فایل را در همین پوشه با نام firebase-config.js کپی کنید.
 * 2. مقادیر Web App را از Firebase Console > Project settings > General بردارید.
 * 3. فایل واقعی firebase-config.js در .gitignore قرار دارد و commit نمی‌شود.
 *
 * این فایل فقط تنظیمات عمومی برنامه وب را دارد.
 * رمز عبور کاربر، توکن ورود و کلید خصوصی سرویس را اینجا قرار ندهید.
 */

export const firebaseConfig = {
    apiKey: "YOUR_FIREBASE_WEB_API_KEY",
    authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
    databaseURL: "https://YOUR_DATABASE_NAME.REGION.firebasedatabase.app",
    projectId: "YOUR_PROJECT_ID",
    appId: "YOUR_FIREBASE_WEB_APP_ID"
};
