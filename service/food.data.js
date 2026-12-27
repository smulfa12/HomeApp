/**
 * Daftar makanan bawaan (perkiraan gizi per porsi umum di Indonesia).
 * Sumber: angka rata-rata dari tabel komposisi pangan & label kemasan umum.
 * BUKAN hasil lab — cukup untuk catatan harian, bisa diubah pengguna (jadi "Punyaku").
 *
 * Format baris: nama|emoji|porsi|gram per porsi|kkal|protein|karbo|lemak|serat|alias (koma)
 * Bagian "BAHAN" dipakai juga untuk menghitung gizi resep dari bahannya.
 */
const MEALS = `
Nasi putih|🍚|1 piring|150|195|3.6|43|0.3|0.6|nasi
Nasi merah|🍚|1 piring|150|165|3.8|35|1.2|2.7|
Nasi goreng|🍳|1 piring|250|420|12|58|15|2|nasgor
Nasi uduk|🍚|1 piring|200|370|7|55|13|1.5|
Nasi kuning|🍚|1 piring|200|350|7|58|10|1.5|
Nasi padang|🍛|1 bungkus|400|750|30|85|32|4|nasi rendang
Nasi campur|🍛|1 piring|350|600|25|75|22|4|nasi rames
Lontong|🍙|1 buah|100|145|2.5|32|0.2|0.5|
Ketupat|🍙|1 buah|100|145|2.5|32|0.2|0.5|
Bubur ayam|🥣|1 mangkuk|350|370|15|52|11|1.5|bubur
Mie goreng|🍜|1 piring|250|480|12|62|20|3|mi goreng
Mie ayam|🍜|1 mangkuk|350|520|20|68|18|3|mi ayam
Mie instan kuah|🍜|1 bungkus|75|380|8|52|15|2|indomie kuah,mi instan
Mie instan goreng|🍜|1 bungkus|85|420|8|55|18|2|indomie goreng
Kwetiau goreng|🍝|1 piring|250|460|12|60|18|2|kwetiaw
Bihun goreng|🍝|1 piring|250|400|9|62|12|2|
Bakso kuah|🍜|1 mangkuk|350|380|22|40|14|1.5|bakso
Bakso bakar|🍢|1 tusuk|60|90|5|8|4|0.3|
Soto ayam|🍲|1 mangkuk|350|310|20|18|17|2|soto
Soto betawi|🍲|1 mangkuk|350|480|22|12|38|1|
Rawon|🍲|1 mangkuk|350|330|25|10|21|2|
Sop ayam|🍲|1 mangkuk|300|180|14|12|8|2.5|sup ayam
Sop iga|🍲|1 mangkuk|350|420|25|10|31|2|sup iga
Sop ikan|🐟|1 mangkuk|300|220|26|8|9|1.5|sup ikan
Sayur asem|🥬|1 mangkuk|250|90|3|16|1.5|4|sayur asam
Sayur lodeh|🥬|1 mangkuk|250|180|5|12|13|4|lodeh
Sayur bayam|🥬|1 mangkuk|200|50|3|8|0.5|3|bayam bening
Sayur sop|🥕|1 mangkuk|250|90|4|14|2|3.5|sop sayur
Capcay|🥦|1 piring|250|200|10|16|11|5|cap cay
Tumis kangkung|🥬|1 porsi|100|90|3|5|7|2.5|cah kangkung
Tumis buncis|🫛|1 porsi|100|90|2.5|8|6|3|
Gado-gado|🥗|1 piring|300|430|18|35|25|7|gado gado
Pecel|🥗|1 piring|250|330|13|30|18|7|
Ketoprak|🥗|1 piring|300|480|17|55|22|5|
Karedok|🥗|1 piring|200|260|10|18|17|5|
Urap|🥗|1 porsi|100|110|4|10|6|4|urap sayur
Ayam goreng paha|🍗|1 potong|100|260|21|5|17|0.2|ayam goreng
Ayam goreng dada|🍗|1 potong|120|280|30|5|15|0.2|
Ayam bakar|🍗|1 potong|100|220|24|5|11|0.2|
Ayam geprek|🍗|1 porsi|150|400|25|18|25|1|
Ayam penyet|🍗|1 porsi|150|380|26|10|26|1|
Ayam pop|🍗|1 potong|100|210|22|1|13|0|
Opor ayam|🍲|1 porsi|200|330|22|6|24|1|opor
Ayam kecap|🍗|1 porsi|150|290|24|12|16|0.5|
Fried chicken|🍗|1 potong|130|320|24|12|20|0.5|ayam krispi,kfc
Sate ayam|🍢|10 tusuk|150|400|32|15|23|1.5|sate,satay
Sate kambing|🍢|10 tusuk|150|450|30|10|32|1|
Rendang|🥩|1 potong|80|200|16|5|13|1|
Empal|🥩|1 potong|60|160|15|6|8|0|empal gepuk
Semur daging|🥩|1 porsi|150|300|22|12|18|0.5|semur
Dendeng balado|🥩|1 porsi|50|190|15|8|11|0.5|dendeng
Ikan goreng|🐟|1 ekor sedang|100|230|22|4|14|0|
Ikan bakar|🐟|1 ekor sedang|100|180|24|3|8|0|
Pecel lele|🐟|1 porsi|150|380|25|10|27|1|lele goreng
Ikan balado|🐟|1 porsi|120|230|22|6|13|1|
Pindang ikan|🐟|1 porsi|150|170|25|5|5|0.5|pindang
Udang goreng tepung|🍤|1 porsi|100|280|15|20|16|0.5|udang goreng
Cumi goreng tepung|🦑|1 porsi|100|300|14|22|17|0.5|cumi goreng,calamari
Telur ceplok|🍳|1 butir|60|110|6.5|0.5|9|0|telur mata sapi,telur goreng
Telur dadar|🍳|1 butir|65|120|7|1|10|0|dadar
Telur rebus|🥚|1 butir|55|75|6.5|0.6|5|0|
Telur balado|🥚|1 butir|70|130|7|3|10|0.3|
Telur orak-arik|🍳|1 butir|65|115|7|1|9|0|orak arik
Tempe goreng|🟫|1 potong|50|170|9|7|12|1.5|
Tempe bacem|🟫|1 potong|50|150|8|13|7|1.5|
Tempe mendoan|🟫|1 potong|60|180|7|14|11|1.5|mendoan
Tahu goreng|🧈|1 potong|50|115|6|3|9|0.5|
Tahu bacem|🧈|1 potong|50|110|5.5|10|5.5|0.5|
Tahu isi|🧈|1 buah|60|150|5|12|9|1|tahu isi goreng
Perkedel kentang|🥔|1 buah|50|120|2.5|12|7|1|perkedel
Bakwan goreng|🥟|1 buah|50|140|3|14|8|1|bakwan,bala-bala,ote-ote
Pisang goreng|🍌|1 buah|75|190|1.5|28|8|1.5|
Risoles|🥟|1 buah|60|170|5|17|9|0.8|risol
Lumpia|🥟|1 buah|60|160|5|16|8|1|
Martabak telur|🥚|1 potong|100|200|8|15|12|1|
Martabak manis|🥞|1 potong|100|350|7|45|16|1.5|terang bulan
Siomay|🥟|1 porsi|200|360|20|35|15|2|
Batagor|🥟|1 porsi|200|430|18|38|23|2|
Pempek|🐟|1 porsi|150|330|14|45|10|1|empek-empek
Cireng|🥟|5 buah|100|260|1|40|10|0.5|
Gorengan|🥟|1 buah|50|140|3|14|8|1|
Roti tawar|🍞|1 lembar|30|80|2.5|15|1|0.7|roti
Roti gandum|🍞|1 lembar|30|75|3.5|13|1|2|
Roti manis|🥐|1 buah|70|250|6|35|9|1.5|roti isi
Croissant|🥐|1 buah|60|250|5|26|14|1.5|
Donat|🍩|1 buah|60|250|4|30|13|1|donut
Pancake|🥞|1 buah|40|90|2.5|11|4|0.3|
Kue basah|🍰|1 potong|50|120|1.5|22|3|0.3|kue lapis
Klepon|🟢|5 buah|50|120|1.5|25|1.5|1|
Bolu|🍰|1 potong|50|190|3|26|8|0.4|cake,kue bolu
Brownies|🍫|1 potong|50|220|3|28|11|1|
Biskuit|🍪|3 keping|30|140|2|21|5.5|0.5|cookies,kue kering
Keripik kentang|🥔|1 bungkus kecil|30|160|2|15|10|1|chips,keripik
Kerupuk|🍘|1 genggam|20|100|0.5|13|5|0|krupuk
Kacang goreng|🥜|1 genggam|30|175|8|5|15|2.5|kacang
Oatmeal|🥣|1 mangkuk|40|150|5|27|3|4|bubur oat
Sereal + susu|🥣|1 mangkuk|30|200|7|32|5|2|sereal,cereal
Yogurt|🥛|1 cup|150|90|5|12|2.5|0|yoghurt
Salad sayur|🥗|1 mangkuk|150|80|3|10|3.5|4|salad
Sandwich|🥪|1 buah|150|330|15|35|14|3|roti lapis
Burger|🍔|1 buah|150|400|20|35|20|2|
Pizza|🍕|1 potong|100|270|11|33|10|2|
Kentang goreng|🍟|1 porsi sedang|110|340|4|44|16|4|french fries
Spaghetti|🍝|1 piring|300|480|18|65|15|4|pasta
Dimsum|🥟|4 buah|100|200|9|20|9|1|hakau
Sushi|🍣|6 potong|150|250|9|42|4|1|
Kebab|🌯|1 buah|200|450|20|45|20|3|
Pisang|🍌|1 buah|100|90|1.1|23|0.3|2.6|pisang ambon
Apel|🍎|1 buah|150|80|0.4|21|0.3|3.6|
Jeruk|🍊|1 buah|130|60|1.2|15|0.2|3|
Pepaya|🍈|1 potong|150|60|0.7|15|0.4|2.5|
Mangga|🥭|1 buah|200|120|1.6|30|0.8|3.2|
Semangka|🍉|1 potong|200|60|1.2|15|0.3|0.8|
Melon|🍈|1 potong|150|50|1.2|12|0.3|1.4|
Alpukat|🥑|½ buah|100|160|2|8.5|15|6.7|avocado
Anggur|🍇|1 genggam|100|70|0.7|18|0.2|0.9|
Salak|🍐|2 buah|100|75|0.4|20|0|0.5|
Nanas|🍍|1 potong|100|50|0.5|13|0.1|1.4|nanas segar
Jambu biji|🍐|1 buah|100|68|2.6|14|1|5.4|jambu
Buah naga|🐉|½ buah|150|90|2|20|0.6|4.5|
Stroberi|🍓|1 genggam|100|32|0.7|7.7|0.3|2|strawberry
Teh manis|🍵|1 gelas|250|90|0|23|0|0|es teh manis,es teh
Teh tawar|🍵|1 gelas|250|2|0|0.5|0|0|
Kopi hitam|☕|1 cangkir|200|5|0.3|0|0|0|kopi
Kopi hitam + gula|☕|1 cangkir|200|45|0.3|10|0|0|kopi manis
Kopi susu|☕|1 gelas|250|180|4|26|6|0|es kopi susu
Cappuccino|☕|1 cup|250|130|7|11|7|0|latte
Susu UHT|🥛|1 kotak|200|130|6.5|10|7|0|susu full cream
Susu cokelat|🥛|1 kotak|200|180|6|26|6|1|susu coklat
Susu kedelai|🥛|1 gelas|250|130|7|15|4.5|1.5|
Jus jeruk|🧃|1 gelas|250|110|1.5|26|0.5|0.5|
Jus alpukat|🥤|1 gelas|300|300|3|35|18|5|
Bubble tea|🧋|1 cup|500|350|3|65|8|0|boba
Minuman bersoda|🥤|1 kaleng|330|140|0|35|0|0|soda
Teh kemasan|🧃|1 botol|350|130|0|32|0|0|teh botol
Es campur|🍧|1 mangkuk|300|300|3|60|6|2|es buah
`;

const BAHAN = `
Beras|🌾|100 g|100|360|6.8|79|0.6|1|beras putih
Dada ayam|🍗|100 g|100|165|31|0|3.6|0|fillet ayam,ayam fillet
Paha ayam|🍗|100 g|100|210|26|0|11|0|ayam
Daging sapi|🥩|100 g|100|250|26|0|15|0|sapi,daging
Daging kambing|🥩|100 g|100|240|25|0|15|0|kambing
Daging giling|🥩|100 g|100|260|24|0|18|0|daging cincang
Ikan|🐟|100 g|100|120|20|0|4|0|ikan nila,ikan kembung,ikan tongkol,ikan dori,lele
Salmon|🐟|100 g|100|210|20|0|13|0|
Udang|🦐|100 g|100|100|21|0.5|1.5|0|
Cumi|🦑|100 g|100|90|16|3|1.5|0|cumi-cumi
Telur ayam|🥚|1 butir|55|75|6.5|0.6|5|0|telur
Tahu|🧈|100 g|100|80|8|2|4.8|0.3|
Tempe|🟫|100 g|100|190|19|9|11|1.4|
Kentang|🥔|100 g|100|77|2|17|0.1|2.2|
Ubi|🍠|100 g|100|86|1.6|20|0.1|3|ubi jalar
Singkong|🍠|100 g|100|160|1.4|38|0.3|1.8|
Jagung|🌽|1 buah|100|96|3.4|21|1.5|2.4|jagung manis
Wortel|🥕|1 buah|80|33|0.7|8|0.2|2.2|
Bayam|🥬|1 ikat|150|35|4.3|5.4|0.6|3.3|
Kangkung|🥬|1 ikat|200|40|5.2|6.2|0.4|4.2|
Kol|🥬|100 g|100|25|1.3|6|0.1|2.5|kubis
Sawi|🥬|1 ikat|200|30|3|4.4|0.4|2.4|sawi hijau,caisim,pakcoy
Brokoli|🥦|100 g|100|34|2.8|7|0.4|2.6|
Buncis|🫛|100 g|100|31|1.8|7|0.2|2.7|
Kacang panjang|🫛|100 g|100|47|2.8|8|0.4|3.4|
Labu siam|🥒|1 buah|250|48|2|11|0.3|4.3|
Terong|🍆|1 buah|200|50|2|12|0.4|6|terung
Tomat|🍅|1 buah|100|18|0.9|3.9|0.2|1.2|
Timun|🥒|1 buah|150|23|1|5.4|0.2|0.8|mentimun
Tauge|🌱|100 g|100|30|3|6|0.2|1.8|toge
Jamur|🍄|100 g|100|25|3|3.5|0.3|1.5|
Bawang merah|🧅|1 siung|5|4|0.1|0.9|0|0.1|
Bawang putih|🧄|1 siung|4|6|0.3|1.3|0|0.1|
Bawang bombay|🧅|1 buah|100|40|1.1|9|0.1|1.7|bombay
Cabai|🌶️|1 buah|5|2|0.1|0.4|0|0.1|cabe,cabai rawit,cabai merah,rawit
Minyak goreng|🫗|1 sdm|14|120|0|0|14|0|minyak
Mentega|🧈|1 sdm|14|100|0.1|0|11|0|margarin,butter
Santan|🥥|100 ml|100|230|2.3|5.5|24|0|santan kental
Gula pasir|🍬|1 sdm|12|48|0|12|0|0|gula
Gula merah|🍬|1 sdm|15|56|0|14|0|0|gula jawa,gula aren
Kecap manis|🫙|1 sdm|15|60|0.8|14|0|0|kecap
Saus tomat|🍅|1 sdm|15|15|0.2|3.5|0|0.1|saos tomat
Saus sambal|🌶️|1 sdm|15|15|0.2|3.5|0|0.2|saos sambal
Sambal|🌶️|1 sdm|15|30|0.4|2|2.5|0.5|
Mayones|🫙|1 sdm|14|95|0.1|0.1|10|0|mayonaise,mayo
Tepung terigu|🌾|100 g|100|364|10|76|1|2.7|terigu,tepung
Tepung beras|🌾|100 g|100|366|6|80|1.4|2.4|
Maizena|🌾|1 sdm|10|38|0|9|0|0|tepung maizena
Mie kering|🍜|100 g|100|370|12|72|3|3|mi kering,mi telur
Bihun|🍜|100 g|100|360|4|84|0.5|1|soun
Pasta kering|🍝|100 g|100|370|13|75|1.5|3|makaroni,spaghetti kering
Susu cair|🥛|1 gelas|200|125|6.5|9.5|6.5|0|susu
Keju|🧀|1 lembar|20|70|4.5|0.5|5.5|0|keju cheddar
Kacang hijau|🫘|100 g|100|345|23|62|1.2|16|
Kacang merah|🫘|100 g|100|335|23|60|1|15|
Kacang tanah|🥜|100 g|100|570|26|16|49|8|
Oat|🥣|100 g|100|380|13|67|6.5|10|havermut
Madu|🍯|1 sdm|21|64|0|17|0|0|
Cokelat batang|🍫|1 bar|40|215|3|24|12|2.5|coklat
Kelapa parut|🥥|100 g|100|350|3.3|15|33|9|
Garam|🧂|1 sdt|6|0|0|0|0|0|
Air|💧|100 ml|100|0|0|0|0|0|kaldu
`;

const parse = (text, raw) =>
  text
    .trim()
    .split('\n')
    .map((line) => {
      const [name, emoji, portion, g, kcal, protein, carbs, fat, fiber, alias] = line.split('|');
      return {
        id: `b:${name.toLowerCase()}`,
        name,
        emoji,
        portion,
        grams: Number(g),
        kcal: Number(kcal),
        protein: Number(protein),
        carbs: Number(carbs),
        fat: Number(fat),
        fiber: Number(fiber),
        alias: (alias || '').split(',').map((a) => a.trim().toLowerCase()).filter(Boolean),
        raw,
        builtin: true,
      };
    });

export const FOODS = [...parse(MEALS, false), ...parse(BAHAN, true)];
