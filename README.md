# bipostit — Bi post bırak, haberleşelim.

140 karakterlik renkli ilan ve duyuru panosu, Ekşi Sözlük tarzı `#etiket` gündemi, Reddit tarzı oylama/yorumlar, D3.js etiket yoğunluğu grafiği, kullanıcı girişi, Admin moderasyonu, canlı pano sohbeti ve özel mesajlaşma (DM) özelliklerine sahip **Next.js (App Router)** uygulaması.

## Vercel + Ortak Veritabanı Kurulumu (Upstash Redis / Supabase)

1. Vercel panelinizde **`bipostit`** projesini açın ve üstten **Storage** sekmesine gidin.
2. **Create Database → Upstash** (veya **Supabase**) seçip ücretsiz (Free) planla oluşturun ve **`bipostit`** projesine bağlayın.
   - Vercel, `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `NEXT_PUBLIC_SUPABASE_URL` ve `SUPABASE_SERVICE_ROLE_KEY` değişkenlerini projenize otomatik ekler.
   - `public.bipost_kv` tablosu ilk açılışta otomatik olarak oluşturulur (manuel SQL çalıştırmanız gerekmez).
3. **Deployments** sekmesinden son dağıtıma **Redeploy** tıklayın.
4. `https://<siteniz>.vercel.app/api/health` adresini açtığınızda `"storage": "supabase-postgres", "connected": true` çıktısını göreceksiniz.

> Yalnızca `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` anahtarlarını manuel eklemek isterseniz [supabase/schema.sql](./supabase/schema.sql) dosyasını Supabase **SQL Editor** içinde bir kez çalıştırmanız yeterlidir.

## Yerel Çalıştırma

```bash
npm install
npm run dev
```

Tarayıcıda `http://localhost:3000` adresini açın.
