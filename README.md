# Aamoza VPN

> **Language / زبان:** [English](#english) · [فارسی](#فارسی)

---

## English

**Aamoza VPN** (`v1.0.0`) is a bilingual (Persian/English) control and diagnostics dashboard built for high-stability routing, real endpoint probing, CDN + port matrix scanning, live speed & throughput telemetry, interactive route mapping, and exportable client/core configurations.

### Key Features
- **Aamoza Fortress (Extreme-Stability Mode):** Standalone survival profile trading raw speed for maximum uptime using conservative MTU framing, micro-fragmentation, redundant parallel lanes, aggressive watchdog checks, and loss-triggered auto-failover.
- **Interactive World Route Map:** Vector SVG world map highlighting the active curved route and node health states across 16 international servers, paired with a regional average latency chart.
- **CDN Pool & Multi-Port Scanner:** Built-in 32+ CDN pool, multi-port matrix scanning, manual selection, bulk import, and DoH lookup.
- **Live Telemetry & Diagnostics:** Real speed test (ping, jitter, download, upload), live incoming/outgoing throughput monitor (Rx/Tx), latency history with real-time packet loss %, degraded-connection warning banner (`>300ms` or `>25%` loss), and downloadable JSON diagnostic debug reports.
- **Protocol Composer & Exports:** Tuning for Hysteria2, TUIC, and Fortress, split-tunnel rules, `aamoza://` URI & QR sharing, plus JSON, YAML, Docker Compose, and Go core module exports.
- **Customization & Resilience:** Sound feedback toggle, neon accent glow, glassmorphism border blurs, compact density mode, custom DoH/DoT DNS with live ping test, and configurable keep-alive heartbeat with Fixed / Linear / Exponential reconnect backoff.

### Local Development
```bash
npm install
npm run dev
```

### Tests, Lint & Build
```bash
npm run lint
npm test
npm run build
```

### Android APK Build via GitHub Actions
The workflow at `.github/workflows/build-android-apk.yml` automatically passes on every push to `main` / `master`:
- **Without secrets configured:** Builds and uploads an installable **Debug APK** (`aamoza-vpn-debug-apk`).
- **With signing secrets configured:** Builds and uploads a **Signed Release APK** (`aamoza-vpn-release-apk`). Pushing a version tag like `v1.0.0` automatically creates a GitHub Release with the APK attached.

### Setting Up Release Signing (Optional & Safe)
> **Security Rule:** Never commit `.jks` / `.keystore` files or passwords into the repository.

1. Generate a release keystore **locally on your computer** (pick your own strong password):
   ```bash
   keytool -genkeypair -v -keystore aamoza-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias aamoza-release
   ```
2. Convert the keystore to a single-line Base64 string:
   - **macOS / Linux:** `base64 -w 0 aamoza-release.jks` (on macOS use `base64 -i aamoza-release.jks | tr -d '\n'`)
   - **Windows PowerShell:** `[Convert]::ToBase64String([IO.File]::ReadAllBytes("aamoza-release.jks"))`
3. Add these **4 Repository Secrets** in GitHub (`Settings → Secrets and variables → Actions`):
   | Secret Name | Value |
   | --- | --- |
   | `ANDROID_KEYSTORE_BASE64` | Base64 text of `aamoza-release.jks` |
   | `ANDROID_KEYSTORE_PASSWORD` | Your keystore password |
   | `ANDROID_KEY_ALIAS` | `aamoza-release` |
   | `ANDROID_KEY_PASSWORD` | Your key password |
4. Back up `aamoza-release.jks` and your passwords securely offline so future updates can upgrade seamlessly over earlier installs.

### Browser Sandbox Note
Live ping, CDN scanning, DNS/DoH tests, speed tests, and echo throughput probes run directly through the Express backend. For OS-level tunneling on Android/desktop, run the exported JSON/YAML/Go core config on the target device.

---

## فارسی

**Aamoza VPN** (نسخه `1.0.0`) یک اپلیکیشن دوزبانه (فارسی و انگلیسی) برای پایش واقعی پینگ، اسکن گروهی CDN و پورت، تست سرعت و ترافیک زنده، نمایش نقشه تعاملی مسیرها، مدیریت پروتکل فوق‌پایدار **Aamoza Fortress** و خروجی گرفتن از کانفیگ و هسته است.

### امکانات کلیدی
- **پروتکل مستقل Aamoza Fortress:** حالت مخصوص سخت‌ترین شرایط اینترنت؛ سرعت محافظه‌کارانه اما پایداری بسیار بالا با MTU پایین، تکه‌بندی ریز بسته‌ها، مسیرهای موازی افزونه، پایش فشرده و سوییچ خودکار هنگام افت بسته.
- **نقشه تعاملی جهان و سرورها:** ۱۶ سرور بین‌المللی با نقشه تعاملی SVG، نمایش مسیر فعال و نمودار میانگین پینگ هر منطقه.
- **مخزن و اسکنر CDN + پورت:** بیش از ۳۲ آدرس داخلی CDN، اسکن هم‌زمان چند پورت، انتخاب دستی، ورود گروهی و استعلام DoH.
- **پایش زنده و عیب‌یابی:** تست سرعت واقعی، نمودار زنده دریافت/ارسال (Rx/Tx)، نمودار پینگ با درصد لحظه‌ای افت بسته، بنر هشدار افت کیفیت (بالای **300ms** یا افت بسته بالای **25%**) و خروجی گزارش عیب‌یابی JSON.
- **ترکیب پروتکل و خروجی:** تنظیمات پیشرفته Hysteria2، TUIC و Fortress، قوانین Split Tunnel، اشتراک لینک `aamoza://` با کد QR، خروجی JSON / YAML / Docker Compose و ماژول‌های هسته Go.
- **سفارشی‌سازی و پایداری:** بازخورد صوتی، درخشش نئون، افکت شیشه‌ای، چیدمان فشرده کارت‌ها، DNS سفارشی DoH/DoT همراه با تست پینگ، و ضربان پس‌زمینه (Keep-Alive) با الگوی اتصال مجدد ثابت / خطی / نمایی.

### اجرای محلی
```bash
npm install
npm run dev
```

### بررسی کد، تست و بیلد
```bash
npm run lint
npm test
npm run build
```

### ساخت خودکار APK اندروید در GitHub Actions
ورک‌فلوی `.github/workflows/build-android-apk.yml` با هر Push روی شاخه `main` یا `master` به‌صورت خودکار اجرا و سبز می‌شود:
- **بدون ثبت Secretها:** یک فایل **Debug APK** آماده نصب (`aamoza-vpn-debug-apk`) ساخته و در بخش **Artifacts** قرار می‌گیرد.
- **پس از ثبت Secretهای امضا:** یک فایل **Release APK امضاشده** (`aamoza-vpn-release-apk`) ساخته می‌شود و اگر تگ نسخه مثل `v1.0.0` بفرستید، به‌صورت خودکار در بخش **Releases** گیتهاب منتشر می‌شود.

### راهنمای امن امضای نسخه Release (اختیاری)
> **نکته امنیتی مهم:** هرگز فایل کلید (`.jks` / `.keystore`) یا رمزهای آن را داخل فایل‌های مخزن گیتهاب قرار ندهید.

1. یک فایل کلید Release **روی کامپیوتر شخصی خودتان** بسازید (یک رمز قوی انتخاب کنید):
   ```bash
   keytool -genkeypair -v -keystore aamoza-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias aamoza-release
   ```
2. فایل کلید را به متن Base64 تبدیل کنید:
   - **لینوکس:** `base64 -w 0 aamoza-release.jks`
   - **مک:** `base64 -i aamoza-release.jks | tr -d '\n'`
   - **ویندوز (PowerShell):** `[Convert]::ToBase64String([IO.File]::ReadAllBytes("aamoza-release.jks"))`
3. این **۴ نام Secret** را در بخش `Settings → Secrets and variables → Actions` مخزن گیتهاب ثبت کنید:
   | نام Secret | مقدار |
   | --- | --- |
   | `ANDROID_KEYSTORE_BASE64` | متن Base64 فایل `aamoza-release.jks` |
   | `ANDROID_KEYSTORE_PASSWORD` | رمز اصلی فایل کلید |
   | `ANDROID_KEY_ALIAS` | `aamoza-release` |
   | `ANDROID_KEY_PASSWORD` | رمز کلید |
4. حتماً از فایل `aamoza-release.jks` و رمزهایش یک نسخه پشتیبان امن خارج از گیتهاب نگه دارید تا آپدیت‌های بعدی بدون حذف نسخه قبلی روی گوشی کاربران نصب شوند.
