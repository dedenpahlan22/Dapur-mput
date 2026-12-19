# Cara Mengaktifkan Notifikasi Push APK (Tetap Masuk Walau Dibuang dari Recent Apps)

MputPos tetap menyimpan semua data & login Anda di Firebase saat ini (`just-yew-x5gvv`) tanpa mengubah atau menghapus data apa pun. Karena project bawaan tersebut adalah **Starter Tier** (tidak bisa diatur IAM/kunci server FCM), kita cukup membuat **1 project Firebase gratis milik Anda sendiri** khusus untuk mengirim notifikasi push (FCM).

> **Keamanan:** Jangan pernah menempel isi file JSON kunci/private key ke chat atau meng-upload-nya ke repositori GitHub. Simpan hanya di **GitHub Secrets** dan **Vercel Environment Variables**.

---

## Langkah 1 — Buat Project Firebase Gratis Khusus Push (FCM)
1. Buka [Firebase Console](https://console.firebase.google.com/) dan login dengan akun Google Anda.
2. Klik **Add project** → beri nama misalnya `mputpos-push` → nonaktifkan Analytics (boleh) → klik **Create project**.
3. Di menu kiri, buka **Build → Firestore Database** → **Create database** → pilih **Start in production mode** → pilih lokasi terdekat (misal `asia-southeast2` Jakarta) → **Enable**.
   *(Mode production otomatis menolak akses langsung dari luar — hanya server Vercel Anda yang boleh menyimpan token HP.)*

## Langkah 2 — Ambil `google-services.json` untuk APK GitHub
1. Di Project Overview (`mputpos-push`), klik ikon **Android**.
2. Isi **Android package name** persis: `com.mputpos.app`
3. Klik **Register app** → klik **Download `google-services.json`**.
4. Buka file **`google-services.json`** di HP pakai aplikasi catatan / pembuka teks → **Pilih Semua → Salin (Copy)**. *(Tidak perlu ubah ke Base64!)*
5. Buka repo GitHub Anda **`dedenpahlan22/Dapur-mput`**:
   - Masuk ke **Settings → Secrets and variables → Actions → New repository secret**
   - **Name:** `FIREBASE_GOOGLE_SERVICES_JSON`
   - **Secret:** tempel (Paste) semua isi teks `google-services.json` tadi → klik **Add secret**.

## Langkah 3 — Isi 3 Pengaturan di Vercel (Server Pengirim Push)
1. Di Firebase Console project **`mputpos-push`**, buka ikon gerigi → **Project settings → Service accounts**.
2. Klik **Generate new private key** → file JSON terunduh (simpan pribadi, jangan dishare).
3. Buka file JSON tersebut dengan teks editor, lalu salin 3 nilai ini ke **Vercel → Project Anda → Settings → Environment Variables**:
   - `FCM_PROJECT_ID` = nilai dari `"project_id"`
   - `FCM_CLIENT_EMAIL` = nilai dari `"client_email"`
   - `FCM_PRIVATE_KEY` = nilai dari `"private_key"` (termasuk `-----BEGIN PRIVATE KEY-----` sampai `-----END PRIVATE KEY-----`)
4. Klik **Save** lalu lakukan **Redeploy** di Vercel (tab **Deployments → ... → Redeploy**).

## Langkah 4 — Rebuild & Install APK Terbaru
1. Di GitHub repo **`dedenpahlan22/Dapur-mput`**, buka tab **Actions**.
2. Jalankan workflow **Build MputPos Android APK** (otomatis jalan saat push, atau klik **Run workflow**).
3. Unduh **`MputPos-debug-apk`**, ekstrak, lalu install `app-debug.apk` di HP Anda (menimpa versi lama).
4. Buka MputPos → **Pengaturan → Notifikasi Popup HP & Suara** → pastikan tertulis **Push Server (FCM) Terhubung**, lalu coba tombol **Tes Popup**.
5. Selesai! Sekarang Anda **tidak perlu mengunci MputPos di layar recent apps** — pesanan baru tetap berbunyi & muncul di layar HP walau aplikasi ditutup total.
