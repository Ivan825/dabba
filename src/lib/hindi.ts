import { BENGALI_EXTRA, DEVANAGARI_EXTRA, fromIndianScripts, fromRomanised } from "./indic-scripts";

/**
 * Hindi in Devanagari, read by the same code as Hinglish. Genie's model understands Hindi on its
 * own, but the rules that must not depend on a model (is this a yes, "मूंगफली नहीं", "३०० के अंदर")
 * are written for Latin script. This maps Devanagari digits and a fixed list of words to their
 * usual Hinglish spellings before those rules run. Words not in the list are left as they are.
 */
const DIGITS: Record<string, string> = { "०": "0", "१": "1", "२": "2", "३": "3", "४": "4", "५": "5", "६": "6", "७": "7", "८": "8", "९": "9" };

const WORDS: Record<string, string> = {
  // yes, no, edits
  "हाँ": "haan", "हां": "haan", "हा": "haan", "जी": "ji", "ठीक": "theek", "है": "hai", "हैं": "hai",
  "कर": "kar", "करो": "karo", "करें": "karo", "करिए": "karo", "कीजिए": "karo", "दो": "do", "दीजिए": "do", "दें": "do",
  "ऑर्डर": "order", "आर्डर": "order", "चलेगा": "chalega", "बिल्कुल": "bilkul", "बिलकुल": "bilkul", "पक्का": "pakka", "सही": "sahi",
  "नहीं": "nahi", "नही": "nahi", "मत": "mat", "रुको": "ruko", "रुकिए": "ruko", "बदलो": "badlo", "हटाओ": "hatao",
  "और": "aur", "बिना": "bina", "लेकिन": "but", "पर": "but",
  "हो": "ho", "गया": "gaya", "गई": "gayi", "दिया": "diya", "कैंसल": "cancel", "प्लेस": "place",
  // limits
  "के": "ke", "की": "ki", "का": "ka", "से": "se", "अंदर": "andar", "अन्दर": "andar", "तक": "tak", "कम": "kam", "नीचे": "neeche",
  "रुपये": "rupaye", "रुपए": "rupaye", "रुपया": "rupaye", "रु": "rs", "मिनट": "min", "में": "mein", "घंटे": "ghante",
  "एलर्जी": "allergy", "शाकाहारी": "veg", "वेज": "veg", "जैन": "jain", "तीखा": "teekha", "तीखी": "teekhi", "हल्का": "halka", "जल्दी": "jaldi",
  "सस्ता": "sasta", "कुछ": "kuch", "चाहिए": "chahiye", "मुझे": "mujhe",
  // numbers said in words ("तीन सौ", "ढाई सौ", "डेढ़ हज़ार"); see readNumberWords
  "एक": "ek", "तीन": "teen", "चार": "chaar", "पाँच": "paanch", "पांच": "paanch", "छह": "chhah", "सात": "saat", "आठ": "aath",
  "नौ": "nau", "दस": "das", "डेढ़": "dedh", "ढाई": "dhai", "साढ़े": "sadhe", "सौ": "sau", "हज़ार": "hazaar", "हजार": "hazaar",
  // allergens
  "मूंगफली": "moongphali", "मूँगफली": "moongphali", "दूध": "doodh", "दही": "dahi", "घी": "ghee", "मक्खन": "makhan",
  "अंडा": "anda", "अंडे": "ande", "गेहूं": "gehun", "गेहूँ": "gehun", "मैदा": "maida", "सोया": "soya", "काजू": "kaju",
  "बादाम": "badam", "झींगा": "jhinga", "मछली": "machhli", "तिल": "til",
  // "दूध से परहेज़ / दिक्कत / तकलीफ़ है": an allergy said as a problem or an abstention
  "रसमलाई": "rasmalai", "पानी": "pani", "पूरी": "puri", "भेल": "bhel", "जीरा": "jeera", "राइस": "rice", "उपमा": "upma", "रोगन": "rogan", "जोश": "josh", "फिश": "fish", "फ्राई": "fry", "बटर": "butter", "मसाला": "masala", "मखनी": "makhani", "मक्खनी": "makhani", "वड़ा": "vada", "वडा": "vada", "नूडल्स": "noodles", "आलू": "aloo", "सांभर": "sambar", "कढ़ाई": "kadai", "टिक्का": "tikka", "कबाब": "kebab", "चाट": "chaat", "हलवा": "halwa", "खीर": "kheer",
  "भेज": "bhej", "भेजो": "bhejo", "लोग": "log", "लोगों": "logon", "हज़म": "hazam", "हजम": "hazam", "तबीयत": "tabiyat", "तबियत": "tabiyat", "खराब": "kharab", "ख़राब": "kharab", "मेरी": "meri", "मेरा": "mera", "बीमार": "bimaar", "पेट": "pet", "उल्टी": "ulti", "खुजली": "khujli",
  "परहेज़": "parhez", "परहेज": "parhez", "दिक्कत": "dikkat", "तकलीफ़": "takleef", "तकलीफ": "takleef", "होती": "hoti", "होता": "hota",
  // common dishes, so search finds them
  "समोसा": "samosa", "समोसे": "samosa", "डोसा": "dosa", "इडली": "idli", "बिरयानी": "biryani", "पनीर": "paneer", "दाल": "dal",
  "थाली": "thali", "चाय": "chai", "रोटी": "roti", "नान": "naan", "पराठा": "paratha", "छोले": "chole", "भटूरे": "bhature",
  "राजमा": "rajma", "चावल": "chawal", "खिचड़ी": "khichdi", "पाव": "pav", "भाजी": "bhaji", "गुलाब": "gulab", "जामुन": "jamun",
  "लस्सी": "lassi", "मोमो": "momos", "मोमोज": "momos", "चिकन": "chicken", "मटन": "mutton", "मिठाई": "mithai", "मीठा": "meetha",  // more dishes and dish words
  "करेले": "karela", "करेला": "karela", "प्याज": "pyaz", "प्याज़": "pyaz", "लहसुन": "lahsun", "डालना": "daalna", "डालो": "daalo", "मंचूरियन": "manchurian", "मन्चूरियन": "manchurian", "काठी": "kathi", "रोल": "roll", "दाबेली": "dabeli", "गोलगप्पे": "pani puri", "गोलगप्पा": "pani puri", "पानीपुरी": "pani puri", "ब्राउनी": "brownie", "चिक्की": "chikki", "प्रॉन": "prawn", "प्रान": "prawn", "करी": "curry", "क्रैब": "crab", "केकड़ा": "crab", "चिली": "chilli", "चिल्ली": "chilli", "लेमन": "lemon", "फ्राइड": "fried", "चाउमीन": "hakka noodles", "पिज़्ज़ा": "pizza", "पिज्जा": "pizza", "बर्गर": "burger", "सैंडविच": "sandwich", "पास्ता": "pasta", "कॉफी": "coffee", "कॉफ़ी": "coffee", "जलेबी": "jalebi", "पोहा": "poha", "तंदूरी": "tandoori", "गोश्त": "mutton", "कोरमा": "korma", "उत्तपम": "uttapam", "शेज़वान": "schezwan", "हक्का": "hakka", "कुल्फी": "kulfi", "आइसक्रीम": "ice cream", "कस्टर्ड": "custard", "केक": "cake",
};

const DEVANAGARI_RUN = /[\u0900-\u097F]+/g;

export function hasDevanagari(s: string): boolean {
  return /[\u0900-\u097F]/.test(s);
}

/** Devanagari digits and known words → Hinglish; everything else unchanged. */
export function fromDevanagari(s: string): string {
  if (!hasDevanagari(s)) return s;
  return s
    .normalize("NFC")
    .replace(/[०-९]/g, (d) => DIGITS[d])
    .replace(/।/g, ".")
    .replace(DEVANAGARI_RUN, (w) => WORDS[w] ?? DEVANAGARI_EXTRA[w] ?? w);
}

// ─── Numbers said in words, Hindi and Hinglish ─────────────────────────────

const UNITS: Record<string, number> = {
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, saat: 7, aath: 8, nau: 9, das: 10,
  dedh: 1.5, derh: 1.5, dhai: 2.5, adhai: 2.5,
};
const NUMBER_PHRASE = /\b(?:(sadhe)\s+)?(ek|do|teen|char|chaar|paanch|panch|chhe|chhah|saat|aath|nau|das|dedh|derh|dhai|adhai)\s+(sau|hazaar|hazar)\b/g;

/** "teen sau" → "300", "dhai sau" → "250", "sadhe teen sau" → "350", "do hazaar" → "2000". A bare "do" ("kar do") is left alone. */
export function readNumberWords(s: string): string {
  return s.replace(NUMBER_PHRASE, (_m, sadhe: string | undefined, unit: string, scale: string) => {
    const n = (UNITS[unit] + (sadhe ? 0.5 : 0)) * (scale === "sau" ? 100 : 1000);
    return String(Math.round(n));
  });
}

// ─── Bengali ────────────────────────────────────────────────────────────────

const BN_DIGITS: Record<string, string> = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };
const BN_WORDS: Record<string, string> = {
  "হ্যাঁ": "haan", "হ্যা": "haan", "না": "na", "কিন্তু": "but", "তবে": "but", "ঠিক": "thik", "আছে": "ache", "অর্ডার": "order", "করো": "karo", "করুন": "karo",
  "একশো": "100", "দেড়শো": "150", "দুশো": "200", "আড়াইশো": "250", "তিনশো": "300", "চারশো": "400", "পাঁচশো": "500", "হাজার": "hazaar",
  "টাকা": "rs", "টাকার": "rs", "মধ্যে": "ke andar", "নিচে": "ke neeche",
  // বাদাম is often peanuts, so it is read as both nut kinds.
  "চিনাবাদাম": "moongphali", "বাদাম": "nuts", "দুধ": "doodh", "ডিম": "anda", "চিংড়ি": "jhinga", "মাছ": "machhli", "নিরামিষ": "veg",
};
const BENGALI_RUN = /[\u0980-\u09FF]+/g;

export function fromBengali(s: string): string {
  if (!/[\u0980-\u09FF]/.test(s)) return s;
  return s
    .normalize("NFC")
    .replace(/[০-৯]/g, (d) => BN_DIGITS[d])
    .replace(BENGALI_RUN, (w) => BN_WORDS[w] ?? BENGALI_EXTRA[w] ?? w);
}

// ─── Tamil ──────────────────────────────────────────────────────────────────

const TA_DIGITS: Record<string, string> = { "௦": "0", "௧": "1", "௨": "2", "௩": "3", "௪": "4", "௫": "5", "௬": "6", "௭": "7", "௮": "8", "௯": "9" };
const TA_WORDS: Record<string, string> = {
  // yes, no, stop
  "ஆம்": "aamam", "ஆமா": "aama", "சரி": "sari", "ஓகே": "okay", "போடு": "kar do", "போடுங்க": "kar do", "ஆர்டர்": "order", "பண்ணு": "karo", "பண்ணுங்க": "karo",
  "ஆனா": "but", "ஆனால்": "but", "வேண்டாம்": "nahi", "வேணாம்": "nahi", "இல்லை": "nahi", "இல்ல": "nahi", "நிறுத்து": "ruko", "காத்திரு": "ruko", "இரு": "ruko",
  // amounts
  "நூறு": "100", "இருநூறு": "200", "முந்நூறு": "300", "முன்னூறு": "300", "நானூறு": "400", "ஐநூறு": "500", "ஆயிரம்": "hazaar",
  "ரூபாய்": "rs", "ரூபாய்க்குள்": "rs ke andar", "க்குள்": "ke andar", "குறைவாக": "ke neeche",
  // food rules
  "வேர்க்கடலை": "moongphali", "கடலை": "moongphali", "பால்": "doodh", "முட்டை": "anda", "இறால்": "jhinga", "மீன்": "machhli", "சைவம்": "veg", "அசைவம்": "nonveg",
};
const TAMIL_RUN = /[\u0B80-\u0BFF]+/g;

export function fromTamil(s: string): string {
  if (!/[\u0B80-\u0BFF]/.test(s)) return s;
  return s
    .normalize("NFC")
    .replace(/[௦-௯]/g, (d) => TA_DIGITS[d])
    .replace(TAMIL_RUN, (w) => TA_WORDS[w] ?? w);
}

/**
 * Everything Indic the code reads: Devanagari (Hindi, Marathi, Nepali, Konkani), Bengali script
 * (Bengali, Assamese), Tamil, Telugu, Kannada, Malayalam, Gujarati, Gurmukhi, Odia and Perso-Arabic
 * (Urdu, Kashmiri, Sindhi) to Hinglish, digits of every script including Ol Chiki and Meitei Mayek,
 * romanised words from those languages, then numbers said in words.
 */
export function normaliseIndic(s: string): string {
  return readNumberWords(fromRomanised(fromDevanagari(fromBengali(fromTamil(fromIndianScripts(s)))).toLowerCase()));
}


/**
 * Dozens as numbers: "a dozen" / "ek darjan" / "one dozen" → 12, "half a dozen" / "aadha darjan" → 6,
 * "two dozen" / "do darjan" / "2 dozen" → 24. Bare "dozen" counts as 12.
 */
const DOZEN = String.raw`(?:dozens?|darjan|darzan|darjen|dazan|दर्जन)`;
const DOZEN_COUNT: Record<string, number> = { a: 1, an: 1, one: 1, ek: 1, "1": 1, two: 2, do: 2, "2": 2, three: 3, teen: 3, "3": 3, four: 4, char: 4, chaar: 4, "4": 4 };
export function readDozens(s: string): string {
  return s
    .replace(new RegExp(String.raw`\b(?:half(?:\s+a)?|aadha|aadhaa|adha|aadhi)\s+${DOZEN}`, "gi"), " 6 ")
    .replace(new RegExp(String.raw`\b(a|an|one|ek|two|do|three|teen|four|char|chaar|[1-4])\s+${DOZEN}`, "gi"), (_m, n: string) => ` ${12 * DOZEN_COUNT[n.toLowerCase()]} `)
    .replace(new RegExp(String.raw`(?<![\w-])${DOZEN}(?![\w-])`, "gi"), " 12 ");
}
