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
  // allergens
  "मूंगफली": "moongphali", "मूँगफली": "moongphali", "दूध": "doodh", "दही": "dahi", "घी": "ghee", "मक्खन": "makhan",
  "अंडा": "anda", "अंडे": "ande", "गेहूं": "gehun", "गेहूँ": "gehun", "मैदा": "maida", "सोया": "soya", "काजू": "kaju",
  "बादाम": "badam", "झींगा": "jhinga", "मछली": "machhli", "तिल": "til",
  // common dishes, so search finds them
  "समोसा": "samosa", "समोसे": "samosa", "डोसा": "dosa", "इडली": "idli", "बिरयानी": "biryani", "पनीर": "paneer", "दाल": "dal",
  "थाली": "thali", "चाय": "chai", "रोटी": "roti", "नान": "naan", "पराठा": "paratha", "छोले": "chole", "भटूरे": "bhature",
  "राजमा": "rajma", "चावल": "chawal", "खिचड़ी": "khichdi", "पाव": "pav", "भाजी": "bhaji", "गुलाब": "gulab", "जामुन": "jamun",
  "लस्सी": "lassi", "मोमो": "momos", "मोमोज": "momos", "चिकन": "chicken", "मटन": "mutton", "मिठाई": "mithai", "मीठा": "meetha",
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
    .replace(DEVANAGARI_RUN, (w) => WORDS[w] ?? w);
}
