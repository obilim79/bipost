# bipost — Bi post bırak, haberleşelim.

140 karakterlik renkli ilan ve duyuru panosu, Ekşi Sözlük tarzı `#etiket` gündemi, Reddit tarzı oylama/yorumlar, D3.js etiket yoğunluğu grafiği, canlı pano sohbeti ve özel mesajlaşma (DM) özelliklerine sahip **Next.js (App Router)** uygulaması.

## Özellikler

- **140 Karakter İlan Oluşturucu**: Kategori, fiyat, konum, iletişim bilgisi, 6 farklı Post-it bant rengi, fotoğraf çekme/yükleme (otomatik sıkıştırmalı), genel dosya eki (PDF, DOC, ZIP vb.) ve dış bağlantı önizlemesi.
- **Gündem & D3.js Grafik**: İlanlardaki `#hashtag` etiketlerini otomatik sayar, sol menüde ve interaktif D3.js çubuk grafiğinde canlı olarak günceller.
- **Oylama, Yorum & Paylaşım**: Kullanıcı bazlı yukarı/aşağı oylama, açılır yorumlar, ilan bağlantısı paylaşma ve kendi ilanını silme.
- **Canlı Pano Sohbet & Özel Mesajlar (DM)**: Masaüstü sağ panel ve mobil çekmecede canlı sohbet + ilan sahiplerine özel mesaj gönderme ve **Özel Mesajlarım (DM)** kutusu.
- **Vercel'e Hazır Mimari**: Sıfır yapılandırmayla Vercel'de çalışır; kalıcı çoklu-bölge veritabanı için Vercel Marketplace'ten **Upstash Redis** bağlandığında otomatik olarak Redis'e geçer.

## Yerel Çalıştırma

```bash
npm install
npm run dev
```

Tarayıcıda `http://localhost:3000` adresini açın.

## Vercel'e Yayınlama

1. Projeyi GitHub'a gönderin ve [Vercel](https://vercel.com/new) üzerinden içe aktarın (Framework otomatik olarak **Next.js** seçilir).
2. *(Önerilen — Kalıcı Veritabanı)* Vercel proje ayarlarında **Storage → Create Database → Upstash Redis** ekleyin (`UPSTASH_REDIS_REST_URL` ve `UPSTASH_REDIS_REST_TOKEN` ortam değişkenleri otomatik tanımlanır).
3. **Deploy** butonuna tıklayın.
