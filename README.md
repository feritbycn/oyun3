# Derinlik

Türkçe, dikey ekranlı, çevrimdışı bir eşleştirme ve kurtarma oyunu. 30 bölüm. Sütunları boşalt, yığın aksın, pres madenciyi sıkıştırmadan kapı açılsın.

## Oynamak

`app/src/main/assets/index.html` dosyasını güncel Chrome veya Edge ile aç. `game.js` aynı klasörde kalmalı.

- Komşu taşı kaydır ya da sırayla iki taşa dokun. Aynı taştan üç veya daha fazlası kırılır.
- Işıklı oklar dört tahliye sütununu gösterir. Bölümün istediği sayıda sütunu tamamen boşalt.
- Kazma, seçili taşın satırını kırar. Zincirli taş iki vuruşta kırılır.
- 4'lü sıra roket, L veya T bomba, 5'li sıra renk küresi verir. Dokununca patlar; iki güç takas edilirse etki büyür.
- Her kombo süre kazandırır ve presi geri iter. Üçlü ve üstü kombolar tahtaya güç düşürür.
- Açılan bölümler cihazda saklanır.

## 2.1 ile gelenler

- Bölümler sırayla dört tehditle gelir: göçük, yılan yuvası, canavar ini, örümcek istilası.
- Süre azaldıkça pres ilerler; madenci önce kapıyı iter, sonra iki duvar arasında sıkışır. Süre biterse pres kapanır ve madenci ölür (2.2).
- Kutusuz mücevherler, bomba, roket ve renk küresi; ışıma, şok dalgası ve kombo efektleri.
- Süre, renk ve hedef sayıları güçlere göre yeniden dengelendi.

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
| `src/rubble.mjs` | Kaya, yılan, canavar ve örümcek fiziği |
| `src/creatures.mjs` | Canlıların çizimi |
| `src/fx.mjs` | Patlama ve ışık efektleri |
| `src/hero.mjs`, `src/pose.mjs` | Madenci modeli ve hareketleri |
| `assets/` | Modeller, dokular, render edilmiş görseller |
| `tools/` | Bu varlıkları üreten Python ve Blender betikleri |

`npm run build` tüm varlıkları `game.js` içine gömer. `test.mjs` her bölümü 20 tahtada otomatik hamlelerle bitirir; süreyi ve oyuncu becerisini denemez. `drain.test.mjs` dört tehdidin de açılan sütunlardan takılmadan aktığını doğrular.

## Android

Her gönderimde GitHub Actions test, derleme ve debug APK adımlarını çalıştırır. APK, iş akışının **Derinlik-Android** çıktısındadır. Yerelde JDK 17, Android SDK 35 ve Gradle 8.9 ile `gradle :app:assembleDebug` kullan. Yayın sürümü için kendi imzanı eklemen gerekir.

## Lisanslar

Kullanılan açık kaynaklar için [LICENSES.md](LICENSES.md) dosyasına bak.
