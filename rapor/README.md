# NYXA · Düzeltme takibi

Bu ekran, ekibinizin kaydettiği düzeltme işlerini ve kapanış belgelerini raporlar. Ana Python uygulamasından bağımsızdır. Nmap çıktısı okumaz, hedeflere bağlanmaz ve güvenlik açığı değerlendirmesi yapmaz.

## İlk rapor

1. **index.html** dosyasını tarayıcıda açın. Çevrimdışı kullanım için kurulum gerekmez.
2. **Örnek raporu incele** ile altı kurgusal kaydı görün. Kendi çalışmanızı başlatmak için **Yeni rapor** seçeneğini kullanın.
3. **Kayıt ekle** ile iş başlığını girin. Kod otomatik önerilir. Önceliği ve durumu seçin. Varsa sorumlu, hedef tarih, sonraki adım ve kapanış belgesinin referansını yazın. Satıra tıklayarak düzenleyin.
4. **Karar notu hazırla** ile kendi önerinizi ve takip sorunuzu girin. **Rapora ekle** ile kaydedin. Kayıtlar veya rapor tarihi değiştiğinde eski not çıkarılır.
5. **Raporu görüntüle** üzerinden metni kopyalayın, TXT veya Markdown indirin ya da tarayıcıdan yazdırın. Yazdırma ekranında destekleniyorsa PDF olarak kaydedebilirsiniz. Arama ve filtreler yalnızca listeyi etkiler.
6. **JSON kaydet** ile düzenlenebilir bir kopya indirin. Sekmeyi kapatmadan dosyayı kontrol edin. **JSON aç** ile devam edin. Otomatik kayıt yoktur. İndirilen dosyalar düz metindir.

## Rapor kuralları

- Rapor tarihini başlık yanındaki kalemden değiştirebilirsiniz. Kayıtlı JSON açılırken o dosyanın tarihi korunur.
- Rapor gününden önce teslim edilmesi gereken açık işler gecikmiş sayılır. Yaklaşan teslimler bugünü ve sonraki yedi takvim gününü kapsar. Tarihsiz işler iki grubun dışında kalır.
- Kapalı işlerde bir kanıt referansı aranır. Eksikse kaynak durum korunur ve iş raporda onay bekleyen açık kayıt olarak sayılır. Referansın girilmesi, belgenin içeriğini doğrulamaz.
- Kapanış oranı, referansla kapatılan kayıtların tüm kayıtlara oranıdır. Öncelikler kayıtlardan gelir. İşler gecikme, öncelik ve hedef tarih sırasıyla gösterilir.
- Örnek dosyalar [JSON](ornekler/ornek.json), [TXT](ornekler/rapor.txt) ve [Markdown](ornekler/rapor.md) biçimindedir. UTF-8 JSON dosyası en çok 2 MB ve 500 kayıt içerebilir. Tekrarlanan kodlar ve tanınmayan alanlar reddedilir.

## İsteğe bağlı yerel editör

Node.js 22 veya üzeri, çalışan yerel Ollama ve kurulu bir yerel sohbet modeli gerektirir. Ek npm paketi, bulut hesabı ve API anahtarı gerekmez. Yalnızca yerel kullanım için yapılandırılmış bir model seçin. Varsayılan model `qwen3.5:9b` olarak ayarlıdır. Başka bir yerel modeli seçmek için `NYXA_MODEL` ortam değişkenini kullanabilirsiniz.

Bu klasörde bir terminal açıp aşağıdaki komutu çalıştırın.

```text
node yerel.js
```

Terminalde yazan yerel adresi açın. Mevcut kayıtlarınızı aktarmak için önce JSON kaydedip yeni sekmede açın. **Karar notu hazırla → Yerel taslak oluştur** seçeneğini kullanın. Oturumu bitirmek için terminalde Ctrl+C kullanın.

- Talimatlar ve modele gidecek sayılar ekranda incelenebilir. Yalnızca toplu sayaçlar gönderilir. Rapor adı, ekip adları, kayıt metinleri ve belge referansları isteğe eklenmez.
- Yerel editör isteği yalnızca `127.0.0.1:11434` üzerindeki Ollama hizmetine iletir. Uygulama model indirmez ve Ollama başlatmaz.
- Modelin iki kısa metin üretmesi beklenir. Taslağı okuyup gerekiyorsa düzeltin. Raporun sayısal bölümlerini uygulama hesaplar. Taslak alınamazsa elle not girebilir ve raporu indirebilirsiniz.

## Testler

Bu klasörde `node --test` komutunu çalıştırın. Model yanıtları test sırasında taklit edilir. Yerel sunucu testleri geçici bir geri döngü bağlantısı kullanır.
