# Apex 20

**Hemen oyna: https://halit-project.github.io/apex20/**

![Apex 20](kapak.jpg)

Tarayıcıda çalışan 3B açık tekerlekli yarış oyunu. Yirmi araç, beş pist, pit stop, yağmur, sezon modu, bölünmüş ekran ve oda koduyla çevrim içi yarış (bir yarışta en çok 20 oyuncu). Türkçe ve İngilizce.

## Oynamak

`index.html` ve `three.module.js` aynı klasörde durmalı. Oyun bir web sunucusundan açılmalıdır (dosyaya çift tıklayınca tarayıcı modülü yüklemez).

## GitHub Pages ile yayınlama

1. GitHub'da herkese açık bir depo oluştur (örneğin `apex20`).
2. Bu klasördeki üç dosyayı deponun köküne yükle.
3. Depoda **Settings → Pages** bölümünde kaynak olarak `main` dalını ve `/ (root)` klasörünü seç.
4. Birkaç dakika sonra oyun `https://KULLANICI_ADIN.github.io/apex20/` adresinde açılır.

## Yarış sunucusu

`sunucu/` klasöründeki Node.js programı çevrim içi odaları ve yarışları yürütür: oyunun kendi kodunu ekransız çalıştırır, oyuncular tarayıcıdan WebSocket ile bağlanır. Sunucu varsa yarış bir oyuncunun tarayıcısına bağlı kalmaz; biri çıksa da yarış sürer. Sunucuya ulaşılamazsa oyun tarayıcılar arası doğrudan bağlantıya döner.

- Çalıştırma: `npm install` ve ardından `npm start` (Node 20 ya da üstü). `PORT` ortam değişkeni dinlenecek portu, `MAX_ODA` aynı anda açık en çok oda sayısını belirler.
- Hızlı yarış: `POST /eslestir` oyuncuyu bekleyen bir hızlı yarış odasına koyar, yoksa yenisini kurar. İlk oyuncu gelince 45 saniyelik geri sayım başlar, her yeni oyuncuda en az 10 saniye kalır, 20 kişi olunca yarış hemen başlar. Yarış bitince oyuncular odada kalır, yeni pistle geri sayım yeniden başlar.
- Uç noktalar: `GET /durum`, `POST /oda`, `POST /eslestir`, `GET /odalar`, WebSocket `/ws`.
- Oyunun hangi sunucuyu kullanacağı `index.html` içindeki `NET_CFG.srv` değeridir. Denemek için adrese `?sunucu=https://SUNUCU_ADRESİ` eklenebilir.

## Kontroller

W/S gaz ve fren, A/D direksiyon, Shift DRS, E ERS, Q pit lastiği, C kamera, T tekrar, ESC duraklat. Ayrıntılar oyunun Ayarlar ekranında.

## Lisans notu

`three.module.js`, Three.js kütüphanesidir (MIT lisansı, telif notu dosyanın başındadır). Oyundaki takım, pilot, pist ve marka adlarının tamamı uydurmadır.
