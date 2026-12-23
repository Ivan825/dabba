/**
 * Every major script of India, read by code into the Hinglish the safety rules already understand
 * (see hindi.ts for Devanagari, Bengali and Tamil). Genie's model reads all of these languages on
 * its own; this is for the rules that must not depend on a model: is this a yes, "no peanuts",
 * "under ₹300", "in 30 minutes". Each script gets its digits and a fixed list of words; anything
 * not in the list is left as it is, for the model to read. Lists are deliberately small and
 * conservative: a word is mapped only where its meaning is not in doubt.
 */
type Script = {
  name: string;
  /** Letters and marks of the script, to find its words. */
  run: RegExp;
  /** The script's own digit zero; digits are zero … zero + 9. */
  zero?: number;
  words: Record<string, string>;
  /** Multi-word phrases, replaced before single words. */
  phrases?: [string, string][];
};

const SCRIPTS: Script[] = [
  {
    name: "Telugu",
    run: /[\u0C00-\u0C7F]+/g,
    zero: 0x0c66,
    words: {
      "అవును": "haan", "సరే": "theek", "ఓకే": "okay", "హా": "haan",
      "వద్దు": "nahi", "లేదు": "nahi", "కాదు": "nahi", "కానీ": "but",
      "ఆర్డర్": "order", "చేయి": "karo", "చేయండి": "karo", "పెట్టు": "kar do", "పెట్టండి": "kar do",
      "లోపు": "ke andar", "లోపల": "ke andar", "కంటే": "se", "తక్కువ": "kam", "రూపాయలు": "rs", "రూపాయల": "rs", "రూ": "rs",
      "రూపాయల్లోపు": "rs ke andar", "నిమిషాలు": "min", "నిమిషాల్లో": "min mein", "నిమిషాల": "min",
      "వేరుశెనగ": "moongphali", "వేరుశనగ": "moongphali", "పల్లీలు": "moongphali", "పాలు": "doodh", "గుడ్డు": "anda",
      "రొయ్యలు": "jhinga", "చేప": "machhli", "శాకాహారం": "veg", "శాకాహారి": "veg", "వెజ్": "veg",
    },
  },
  {
    name: "Kannada",
    run: /[\u0C80-\u0CFF]+/g,
    zero: 0x0ce6,
    words: {
      "ಹೌದು": "haan", "ಸರಿ": "theek", "ಓಕೆ": "okay",
      "ಬೇಡ": "nahi", "ಇಲ್ಲ": "nahi", "ಆದರೆ": "but",
      "ಆರ್ಡರ್": "order", "ಮಾಡಿ": "karo", "ಮಾಡು": "karo",
      "ಒಳಗೆ": "ke andar", "ಗಿಂತ": "se", "ಕಡಿಮೆ": "kam", "ರೂಪಾಯಿ": "rs", "ರೂ": "rs", "ನಿಮಿಷ": "min", "ನಿಮಿಷದಲ್ಲಿ": "min mein",
      "ಕಡಲೆಕಾಯಿ": "moongphali", "ಶೇಂಗಾ": "moongphali", "ನೆಲಗಡಲೆ": "moongphali", "ಹಾಲು": "doodh", "ಮೊಟ್ಟೆ": "anda",
      "ಸೀಗಡಿ": "jhinga", "ಮೀನು": "machhli", "ಸಸ್ಯಾಹಾರಿ": "veg", "ಸಸ್ಯಾಹಾರ": "veg",
    },
  },
  {
    name: "Malayalam",
    run: /[\u0D00-\u0D7F]+/g,
    zero: 0x0d66,
    words: {
      "അതെ": "haan", "ശരി": "theek", "ഓക്കേ": "okay",
      "വേണ്ട": "nahi", "ഇല്ല": "nahi", "പക്ഷേ": "but", "പക്ഷെ": "but",
      "ഓർഡർ": "order", "ചെയ്യൂ": "karo", "ചെയ്യുക": "karo",
      "ഉള്ളിൽ": "ke andar", "താഴെ": "ke neeche", "കുറവ്": "kam", "രൂപ": "rs", "രൂപയ്ക്ക്": "rs", "മിനിറ്റ്": "min",
      "മിനിറ്റിനുള്ളിൽ": "min ke andar",
      "നിലക്കടല": "moongphali", "കപ്പലണ്ടി": "moongphali", "പാൽ": "doodh", "മുട്ട": "anda", "ചെമ്മീൻ": "jhinga",
      "മീൻ": "machhli", "സസ്യാഹാരം": "veg", "സസ്യാഹാരി": "veg", "വെജ്": "veg",
    },
  },
  {
    name: "Gujarati",
    run: /[\u0A80-\u0AFF]+/g,
    zero: 0x0ae6,
    words: {
      "હા": "haan", "હાં": "haan", "બરાબર": "theek", "ઠીક": "theek",
      "ના": "na", "નહીં": "nahi", "નથી": "nahi", "પણ": "but",
      "ઓર્ડર": "order", "કરો": "karo", "દો": "do",
      "અંદર": "andar", "ની": "ke", "થી": "se", "ઓછું": "kam", "ઓછા": "kam", "રૂપિયા": "rs", "રૂ": "rs", "મિનિટ": "min", "મિનિટમાં": "min mein",
      "મગફળી": "moongphali", "સીંગ": "moongphali", "દૂધ": "doodh", "ઈંડા": "anda", "ઇંડા": "anda", "ઝીંગા": "jhinga",
      "માછલી": "machhli", "શાકાહારી": "veg",
    },
  },
  {
    name: "Gurmukhi (Punjabi)",
    run: /[\u0A00-\u0A7F]+/g,
    zero: 0x0a66,
    words: {
      "ਹਾਂ": "haan", "ਜੀ": "ji", "ਠੀਕ": "theek",
      "ਨਹੀਂ": "nahi", "ਨਾ": "na", "ਨਾਂ": "na", "ਪਰ": "but", "ਪਰੰਤੂ": "but",
      "ਆਰਡਰ": "order", "ਕਰੋ": "karo", "ਕਰ": "kar", "ਦਿਓ": "do", "ਦੇਵੋ": "do",
      "ਅੰਦਰ": "andar", "ਦੇ": "ke", "ਤੋਂ": "se", "ਘੱਟ": "kam", "ਰੁਪਏ": "rs", "ਰੁਪਈਏ": "rs", "ਮਿੰਟ": "min", "ਮਿੰਟਾਂ": "min", "ਵਿੱਚ": "mein",
      "ਮੂੰਗਫਲੀ": "moongphali", "ਦੁੱਧ": "doodh", "ਆਂਡਾ": "anda", "ਅੰਡਾ": "anda", "ਅੰਡੇ": "ande", "ਝੀਂਗਾ": "jhinga",
      "ਮੱਛੀ": "machhli", "ਸ਼ਾਕਾਹਾਰੀ": "veg",
    },
  },
  {
    name: "Odia",
    run: /[\u0B00-\u0B7F]+/g,
    zero: 0x0b66,
    words: {
      "ହଁ": "haan", "ହଉ": "theek", "ଠିକ୍": "theek",
      "ନା": "na", "ନାହିଁ": "nahi", "କିନ୍ତୁ": "but",
      "ଅର୍ଡର": "order", "କର": "karo", "କରନ୍ତୁ": "karo",
      "ଭିତରେ": "ke andar", "କମ୍": "kam", "ଟଙ୍କା": "rs", "ମିନିଟ୍": "min", "ମିନିଟରେ": "min mein",
      "ଚିନାବାଦାମ": "moongphali", "ବାଦାମ": "nuts", "ଦୁଧ": "doodh", "ଅଣ୍ଡା": "anda", "ଚିଙ୍ଗୁଡ଼ି": "jhinga", "ମାଛ": "machhli", "ନିରାମିଷ": "veg",
    },
  },
  {
    name: "Perso-Arabic (Urdu, Kashmiri, Sindhi)",
    run: /[\u0600-\u06FF]+/g,
    words: {
      "ہاں": "haan", "جی": "ji", "ٹھیک": "theek", "بالکل": "bilkul",
      "نہیں": "nahi", "مت": "mat", "نا": "na", "لیکن": "but", "مگر": "but",
      "آرڈر": "order", "کرو": "karo", "کریں": "karo", "دو": "do", "دیں": "do",
      "اندر": "andar", "کے": "ke", "سے": "se", "کم": "kam", "نیچے": "neeche", "روپے": "rs", "روپیہ": "rs", "روپئے": "rs", "منٹ": "min", "میں": "mein",
      "دودھ": "doodh", "انڈا": "anda", "انڈے": "ande", "جھینگا": "jhinga", "مچھلی": "machhli", "ویج": "veg", "سبزی": "veg",
    },
    phrases: [["مونگ پھلی", "moongphali"], ["سبزی خور", "veg"]],
  },
];

/** Digits that only appear in numbers: Ol Chiki (Santali), Meitei Mayek (Manipuri), Arabic-Indic. */
const DIGIT_ONLY = [0x1c50, 0xabf0, 0x0660, 0x06f0];

/** The words added to Devanagari for Marathi, Nepali and Konkani (Hindi's are in hindi.ts). */
export const DEVANAGARI_EXTRA: Record<string, string> = {
  "होय": "haan", "नको": "nahi", "नाही": "nahi", "पर्दैन": "nahi", "चाहिँदैन": "nahi", "पण": "but", "तर": "but",
  "आत": "andar", "भित्र": "andar", "च्या": "ke", "पेक्षा": "se", "रुपयांच्या": "rs ke", "रुपयांत": "rs mein", "मिनिटांत": "min mein", "मिनेटमा": "min mein",
  // Nepali बदाम is peanuts, so it is read as both nut kinds.
  "शेंगदाणे": "moongphali", "शेंगदाणा": "moongphali", "बदाम": "nuts", "अंडी": "ande", "कोळंबी": "jhinga", "मासे": "machhli",
  "करा": "karo", "द्या": "do", "गर्नुहोस्": "karo",
  "गुना": "guna", "दुगना": "dugna", "दुगुना": "dugna", "दोगुना": "do guna",
  "डाल": "daal", "जोड़": "jod", "कार्ट": "cart", "डब्बा": "dabba", "डब्बे": "dabba",
};

/** The words added to Bengali script for Assamese. */
export const BENGALI_EXTRA: Record<string, string> = {
  "হয়": "haan", "নালাগে": "nahi", "নহয়": "nahi", "লাগে": "chahiye", "টকা": "rs", "ভিতৰত": "ke andar", "মিনিট": "min", "মিনিটে": "min mein", "মিনিটত": "min mein",
};

/** Indian languages typed in Latin letters: Telugu, Kannada, Malayalam, Marathi words the rules should read. */
const ROMANISED: [RegExp, string][] = [
  // Spice said mildly, before the words below are rewritten: "karam kammi" (Tamil, Telugu, Kannada
  // in English letters) is "kam teekha".
  [/\b(?:karam|kaaram|khara|kharam|tikha)\s+(?:kammi|kammiya|takkuva|thakkuva|kam|kadime)\b|\b(?:kammi|takkuva)\s+(?:karam|kaaram|khara)\b/g, "kam teekha"],
  [/\b(vaddu|vaddhu|beda|bedaa|venda|vendaa|vendam|vendaam|venaam|venam|nako|nakko|nalage)\b/g, "nahi"],
  [/\b(avunu|avnu|houdu|haudu|athe|aathe)\b/g, "haan"],
  [/\b(verusenaga|verushenaga|verkadalai|verkadala|kadlekai|kadalekai|shenga|shengdana|shengdane|nilakadala|kappalandi|magfali|singdana|chinabadam)\b/g, "moongphali"],
  [/\b(paal|paalu|haalu)\b/g, "doodh"],
  [/\b(muttai|guddu|motte)\b/g, "anda"],
  [/\b(eral|royyalu|seegadi|chemmeen)\b/g, "jhinga"],
  [/\b(aamam|aama|seri|sari)\b/g, "haan"],
  [/\b(lopu|lopala|olage|ullil|bhitore|bhitare)\b/g, "ke andar"],
];

const digitsFrom = (zero: number) => new RegExp(`[${String.fromCharCode(zero)}-${String.fromCharCode(zero + 9)}]`, "g");

/** Every script above, and romanised words, into Hinglish; anything unknown is left as it is. */
export function fromIndianScripts(s: string): string {
  let t = s.normalize("NFC").replace(/[\u200C\u200D]/g, "").replace(/۔/g, ".").replace(/،/g, ",");
  for (const sc of SCRIPTS) {
    if (!sc.run.test(t)) continue;
    sc.run.lastIndex = 0;
    if (sc.zero) t = t.replace(digitsFrom(sc.zero), (d) => String(d.charCodeAt(0) - sc.zero!));
    for (const [from, to] of sc.phrases ?? []) t = t.split(from).join(to);
    t = t.replace(sc.run, (w) => sc.words[w] ?? w);
  }
  for (const zero of DIGIT_ONLY) t = t.replace(digitsFrom(zero), (d) => String(d.charCodeAt(0) - zero));
  return t;
}

/** Latin-letter words from other Indian languages; run on lowercased text. */
export function fromRomanised(s: string): string {
  return ROMANISED.reduce((t, [re, to]) => t.replace(re, to), s);
}

/** Which script a text is mostly written in, for choosing a voice. */
export const SCRIPT_LANG: [RegExp, string][] = [
  [/[\u0900-\u097F]/g, "hi-IN"],
  [/[\u0980-\u09FF]/g, "bn-IN"],
  [/[\u0A00-\u0A7F]/g, "pa-IN"],
  [/[\u0A80-\u0AFF]/g, "gu-IN"],
  [/[\u0B00-\u0B7F]/g, "or-IN"],
  [/[\u0B80-\u0BFF]/g, "ta-IN"],
  [/[\u0C00-\u0C7F]/g, "te-IN"],
  [/[\u0C80-\u0CFF]/g, "kn-IN"],
  [/[\u0D00-\u0D7F]/g, "ml-IN"],
  [/[\u0600-\u06FF]/g, "ur-IN"],
  [/[\u1C50-\u1C7F]/g, "sat-IN"],
  [/[\uABC0-\uABFF]/g, "mni-IN"],
];
