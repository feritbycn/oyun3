# Derinlik

Türkçe, dikey ekranlı, çevrimdışı bir eşleştirme ve kurtarma oyunu. 30 bölüm, dört bölge. Sütunları boşalt, moloz aksın, pres madenciye ulaşmadan kapı açılsın.

## Oynamak

`app/src/main/assets/index.html` dosyasını güncel Chrome veya Edge ile aç. `game.js` aynı klasörde kalmalı.

- Komşu taşı kaydır ya da sırayla iki taşa dokun. Aynı taştan üç veya daha fazlası kırılır.
- Işıklı oklar dört tahliye sütununu gösterir. Bölümün istediği sayıda sütunu tamamen boşalt.
- Kazma, seçili taşın satırını kırar. Çelik kelepçe ilk eşleşmede sökülür.
- Açılan bölümler cihazda saklanır.

## 2.0 ile gelenler

- Gerçek insan oranlarında, iskeletli madenci: ten, sakal, göz, ekose gömlek, reflektörlü yelek ve baret. Kapıyı iter, kameraya bakar, kurtulunca yumruğunu kaldırır.
- Blender Cycles ile render edilmiş maden, kapı, matkaplı pres ve değerli taşlar.
- Çarpışmalı moloz fiziği: taş parçaları boşalan hücrelere dolar, açılan sütundan akar.
- Uzun telefon ekranlarını dolduran yerleşim. Zayıf cihazda çözünürlük ve gölge kendiliğinden düşer.

## Geliştirmek

Node.js 22 ile proje kökünde:

```
npm ci
npm test
npm run build
```

| Dosya | İçerik |
| --- | --- |
| `src/main.js` | Sahne, kontroller, bölüm akışı |
| `src/rules.mjs` | Tahta kuralları; süre, renk, kelepçe ve hedef sayıları |
| `src/rubble.mjs` | Moloz fiziği |
| `src/hero.mjs`, `src/pose.mjs` | Madenci modeli ve hareketleri |
| `assets/` | Modeller, dokular, render edilmiş görseller |
| `tools/` | Bu varlıkları üreten Python ve Blender betikleri |

`npm run build` tüm varlıkları `game.js` içine gömer. `test.mjs` her bölümü 20 tahtada otomatik hamlelerle bitirir; süreyi ve oyuncu becerisini denemez.

## Android

Her gönderimde GitHub Actions test, derleme ve debug APK adımlarını çalıştırır. APK, iş akışının **Derinlik-Android** çıktısındadır. Yerelde JDK 17, Android SDK 35 ve Gradle 8.9 ile `gradle :app:assembleDebug` kullan. Yayın sürümü için kendi imzanı eklemen gerekir.

## Lisanslar

Kullanılan açık kaynaklar için [LICENSES.md](LICENSES.md) dosyasına bak.
