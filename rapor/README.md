# NYXA · Düzeltme takibi

Bu ekran, ekibinizin kaydettiği düzeltme işlerini ve kapanış belgelerini raporlar. Ana Python uygulamasından bağımsızdır. Nmap çıktısı okumaz, hedeflere bağlanmaz ve güvenlik açığı değerlendirmesi yapmaz.

## İlk rapor

1. **index.html** dosyasını tarayıcıda açın. Çevrimdışı kullanım için kurulum gerekmez.
2. **Örnek raporu incele** ile altı kurgusal kaydı görün. Kendi çalışmanızı başlatmak için **Yeni rapor** seçeneğini kullanın.
3. **Kayıt ekle** ile iş başlığını girin. Kod otomatik önerilir. Önceliği ve durumu seçin. Varsa sorumlu, hedef tarih, sonraki adım ve kapanış belgesinin referansını yazın. Satıra tıklayarak düzenleyin.
4. Standart raporu doğrudan görüntüleyebilir veya aşağıdaki yerel sunucu üzerinden **Ollama ile tam rapor** seçeneğini kullanabilirsiniz. Kısa toplantı notu için **Karar notu hazırla** işlevi de kullanılabilir.
5. **Raporu görüntüle** üzerinden metni kopyalayın, TXT veya Markdown indirin ya da tarayıcıdan yazdırın. Yazdırma ekranında destekleniyorsa PDF olarak kaydedebilirsiniz. Arama ve filtreler yalnızca listeyi etkiler.
6. **JSON kaydet** ile düzenlenebilir bir kopya indirin. Sekmeyi kapatmadan dosyayı kontrol edin. **JSON aç** ile devam edin. Otomatik kayıt yoktur. İndirilen dosyalar düz metindir.

## Rapor kuralları

- Rapor tarihini başlık yanındaki kalemden değiştirebilirsiniz. Kayıtlı JSON açılırken o dosyanın tarihi korunur.
- Rapor gününden önce teslim edilmesi gereken açık işler gecikmiş sayılır. Yaklaşan teslimler bugünü ve sonraki yedi takvim gününü kapsar. Tarihsiz işler iki grubun dışında kalır.
- Kapalı işlerde bir kanıt referansı aranır. Eksikse kaynak durum korunur ve iş raporda onay bekleyen açık kayıt olarak sayılır. Referansın girilmesi, belgenin içeriğini doğrulamaz.
- Kapanış oranı, referansla kapatılan kayıtların tüm kayıtlara oranıdır. Öncelikler kayıtlardan gelir. İşler gecikme, öncelik ve hedef tarih sırasıyla gösterilir.
- Örnek dosyalar [JSON](ornekler/ornek.json), [TXT](ornekler/rapor.txt) ve [Markdown](ornekler/rapor.md) biçimindedir. En çok 500 kayıt yüklenebilir. UTF-8 JSON boyut sınırı temel kayıtlar için 2 MB, tam raporla birlikte 12 MB'dır. Tekrarlanan kodlar ve tanınmayan alanlar reddedilir.

## İsteğe bağlı yerel editör

Node.js 22 veya üzeri, çalışan yerel Ollama ve kurulu bir yerel sohbet modeli gerektirir. Ek npm paketi, bulut hesabı ve API anahtarı gerekmez. Yalnızca yerel kullanım için yapılandırılmış bir model seçin. Varsayılan model `qwen3.5:9b` olarak ayarlıdır. Başka bir yerel modeli seçmek için `NYXA_MODEL` ortam değişkenini kullanabilirsiniz.

Bu klasörde bir terminal açıp aşağıdaki komutu çalıştırın.

```text
node yerel.js
```

Terminalde yazan yerel adresi açın. Mevcut kayıtlarınızı aktarmak için önce JSON kaydedip yeni sekmede açın. Oturumu bitirmek için terminalde Ctrl+C kullanın.

### Tam rapor hazırlama

1. **Ollama ile tam rapor → Tam raporu oluştur** seçeneğini kullanın. Üretim boyunca sekmeyi açık tutun. Ekran, üzerinde çalışılan bölümü gösterir.
2. Model yönetici özetini, takvimi, yönetim gündemini, kayıt kalitesini ve yöntemi yazar. Her düzeltme için durum değerlendirmesi ve izleme önerisi hazırlar. Taslağın tamamı bittikten sonra aynı model beş genel bölümü ve her kaydı kaynak bilgileriyle yeniden karşılaştırır. Tarihler, sorumlular, belge referansları ve sayısal göstergeler doğrudan kayıtlardan alınır.
3. Taslakta her bölümü düzenleyebilirsiniz. Özellikle kayıtlarda bulunmayan neden, taahhüt veya tamamlanma iddialarını kontrol edin. **Kaydet ve görüntüle** ile raporu önizleyin. Kaydettikten sonra **Tam raporu düzenle** ile tekrar açabilirsiniz.
4. Metinleri ve kaynak veriyi saklamak için **JSON kaydet** seçeneğini kullanın. Kayıtlar veya rapor tarihi arayüzde değiştirildiğinde eski değerlendirme çıkarılır. JSON dosyasını elle değiştirirseniz değerlendirmeyi yeniden üretin.

Ollama'ya yalnızca iş başlığı, varsa planlanan sonraki adım ve izlemeyle ilgili durum bilgileri gider. Rapor adı, kayıt kodu, sorumlu adı, kesin tarihler ve belge referansı alanları modele iletilmez. Başlık ve adım metinlerindeki özel bilgiler otomatik ayıklanmaz. Kayıtların tamamı raporu hazırlayan yerel Node.js sunucusuna iletilir. Sunucu bunları diske yazmaz.

Toplam kelime sınırı yoktur. Altı kayıt için sekiz yazım ve on bir inceleme adımı bulunur. Taslak bölümüne dört, inceleme bölümüne beş dakika ayrılır. Uygun olmayan alanlar bir kez daha denenir. İptal veya hata halinde eksik metin kaydedilmez. Önceki rapor korunur.

**İlk taslakla karşılaştır** bağlantısı, incelemede değişen metinlerin önceki halini kaydetmeden önce gösterir. JSON dosyasında yalnızca son metin ve incelenen/değişen alan sayıları saklanır. Bu sayılar düzeltilen hata sayısını göstermez. Model anlam hatalarını gözden kaçırabilir. İnceleme, gerçek belgelerin doğrulanması anlamına gelmez.

### Kısa karar notu

**Karar notu hazırla → Yerel taslak oluştur** seçeneği, rapora ayrıca bir karar önerisi ve takip sorusu ekler.

- Talimatlar ve modele gidecek sayılar ekranda incelenebilir. Yalnızca toplu sayaçlar gönderilir. Rapor adı, ekip adları, kayıt metinleri ve belge referansları isteğe eklenmez.
- Yerel editör isteği yalnızca `127.0.0.1:11434` üzerindeki Ollama hizmetine iletir. Uygulama model indirmez ve Ollama başlatmaz.
- Uygulama sayımlardan karar ve soru konularını seçer. Yalnızca ilgili konuların sayılarını modele iletir. Önce gecikmeler ve sorumlu eksikleri ele alınır. Tamamı kapanmış kayıtlarda konu belge arşividir.
- Her istekte bağlam uzunluğu 2048, toplu işlem boyutu 128 olarak ayarlanır. Bu ayarlar yalnızca modülün istekleri için geçerlidir. İlk yükleme, sonraki isteklerden daha uzun sürebilir.
- Modelin iki kısa metin üretmesi beklenir. Biçim ve bazı süre ifadeleri denetlenir. Uygun olmayan metin için bir kez daha taslak istenir. İki denemenin toplam süre sınırı iki dakikadır. Denetimler bütün dil ve anlam hatalarını yakalayamaz. Taslağı okuyup gerekiyorsa düzeltin.
- Raporun sayısal bölümlerini uygulama hesaplar. Taslak alınamazsa elle not girebilir ve raporu indirebilirsiniz.

## Gerçek modelle hazırlanan örnekler

Altı kurgusal iş için `qwen3.5:9b` ile üretilmiş tam raporları karşılaştırabilirsiniz. JSON sürümlerini tarayıcıya yükleyerek metni ve kayıtları birlikte inceleyin.

| Sürüm | TXT | Markdown | JSON |
|---|---|---|---|
| Gözden geçirilmiş tam rapor | [Oku](ornekler/tam-rapor.txt) | [Aç](ornekler/tam-rapor.md) | [Düzenle](ornekler/tam-rapor.json) |
| Yerel modelin taslağı | [Oku](ornekler/tam-rapor-qwen35.txt) | [Aç](ornekler/tam-rapor-qwen35.md) | [Düzenle](ornekler/tam-rapor-qwen35.json) |

Kurgusal altı kaydın karar önerisi ve takip sorusunu yerel `qwen3.5:9b` modeli oluşturdu. [TXT raporunu](ornekler/ollama-qwen35.txt) veya [Markdown sürümünü](ornekler/ollama-qwen35.md) açabilirsiniz. Düzenlemek için **JSON aç** ile [notu içeren örnek kaydı](ornekler/ollama-qwen35.json) seçin.

## Testler

Bu klasörde `node --test` komutunu çalıştırın. Model yanıtları test sırasında taklit edilir. Yerel sunucu testleri geçici bir geri döngü bağlantısı kullanır.
