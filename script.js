// Lyric script conversion.
//   toRoman(text)         — native script -> Latin letters (offline). Indic scripts, Cyrillic, Greek, Hangul, Kana.
//   toNative(lines, lang) — Latin letters -> native script (online, Google Input Tools), line by line.
//   nativeAlt(...)        — looks on LRCLIB for a version of the song that is already in the native script.
'use strict';

// ───────── helpers ─────────
const LANGS = [   // [code, label, script test]
  ['hi', 'Hindi (हिन्दी)', /[ऀ-ॿ]/], ['mr', 'Marathi (मराठी)', /[ऀ-ॿ]/], ['ne', 'Nepali (नेपाली)', /[ऀ-ॿ]/],
  ['bn', 'Bengali (বাংলা)', /[ঀ-৿]/], ['pa', 'Punjabi (ਪੰਜਾਬੀ)', /[਀-੿]/], ['gu', 'Gujarati (ગુજરાતી)', /[઀-૿]/],
  ['ta', 'Tamil (தமிழ்)', /[஀-௿]/], ['te', 'Telugu (తెలుగు)', /[ఀ-౿]/], ['kn', 'Kannada (ಕನ್ನಡ)', /[ಀ-೿]/],
  ['ml', 'Malayalam (മലയാളം)', /[ഀ-ൿ]/], ['ur', 'Urdu (اردو)', /[؀-ۿ]/], ['ar', 'Arabic (العربية)', /[؀-ۿ]/],
  ['fa', 'Persian (فارسی)', /[؀-ۿ]/], ['ru', 'Russian (Русский)', /[Ѐ-ӿ]/], ['el', 'Greek (Ελληνικά)', /[Ͱ-Ͽ]/],
  ['ja', 'Japanese (日本語)', /[぀-ヿ一-鿿]/], ['ko', 'Korean (한국어)', /[가-힯]/],
];
const letters = (s) => (s.match(/\p{L}/gu) || []);
const isLatinLine = (s) => { const l = letters(s); return !l.length || l.filter((c) => /[A-Za-zÀ-ɏ]/.test(c)).length / l.length > .6; };

// ───────── native -> roman ─────────
const IND_BLOCKS = [0x0900, 0x0980, 0x0A00, 0x0A80, 0x0B00, 0x0B80, 0x0C00, 0x0C80, 0x0D00];
const SCHWA_DROP = new Set([0x0900, 0x0A00, 0x0A80]);          // Hindi / Marathi / Nepali, Punjabi, Gujarati drop short 'a'
const IV = { 0x04: 'a', 0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0A: 'oo', 0x0B: 'ri', 0x0C: 'li', 0x0D: 'e', 0x0E: 'e', 0x0F: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au' };
const CONS = { 0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng', 0x1A: 'ch', 0x1B: 'chh', 0x1C: 'j', 0x1D: 'jh', 0x1E: 'ny', 0x1F: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n', 0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n', 0x2A: 'p', 0x2B: 'ph', 0x2C: 'b', 0x2D: 'bh', 0x2E: 'm', 0x2F: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'l', 0x35: 'v', 0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h' };
const MATRA = { 0x3E: 'aa', 0x3F: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri', 0x44: 'ri', 0x45: 'e', 0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4A: 'o', 0x4B: 'o', 0x4C: 'au' };
const NUKTA_PRE = { 0x58: 'q', 0x59: 'kh', 0x5A: 'g', 0x5B: 'z', 0x5C: 'r', 0x5D: 'rh', 0x5E: 'f', 0x5F: 'y' };   // precomposed (Devanagari)
const NUKTA_MOD = { k: 'q', kh: 'kh', g: 'g', j: 'z', ph: 'f', d: 'r', dh: 'rh' };


// Common Hindi / Urdu-origin words with the spelling people actually use when writing Hindi in English letters
const HI_DICT = {
  'हम': 'hum', 'तुम': 'tum', 'तू': 'tu', 'तुझे': 'tujhe', 'मुझे': 'mujhe', 'मैं': 'main', 'मै': 'main', 'मेरा': 'mera', 'मेरी': 'meri', 'मेरे': 'mere',
  'तेरा': 'tera', 'तेरी': 'teri', 'तेरे': 'tere', 'हमारा': 'hamara', 'हमारी': 'hamari', 'हमारे': 'hamare', 'तुम्हारा': 'tumhara', 'तुम्हारी': 'tumhari', 'तुम्हारे': 'tumhare',
  'तुम्हें': 'tumhe', 'हमें': 'humein', 'उसे': 'use', 'उसका': 'uska', 'उसकी': 'uski', 'उसके': 'uske', 'उन': 'un', 'उनके': 'unke', 'इसे': 'ise', 'इसका': 'iska', 'इसकी': 'iski',
  'है': 'hai', 'हैं': 'hain', 'हूँ': 'hoon', 'हूं': 'hoon', 'था': 'tha', 'थी': 'thi', 'थे': 'the', 'हो': 'ho', 'होगा': 'hoga', 'होगी': 'hogi', 'हुआ': 'hua', 'हुई': 'hui', 'हुए': 'hue',
  'को': 'ko', 'का': 'ka', 'की': 'ki', 'के': 'ke', 'में': 'mein', 'से': 'se', 'पर': 'par', 'पे': 'pe', 'ने': 'ne', 'तक': 'tak', 'लिए': 'liye', 'बिना': 'bina', 'साथ': 'saath',
  'और': 'aur', 'या': 'ya', 'तो': 'toh', 'भी': 'bhi', 'ही': 'hi', 'जो': 'jo', 'जब': 'jab', 'तब': 'tab', 'कब': 'kab', 'कहाँ': 'kahaan', 'कहां': 'kahaan', 'क्यों': 'kyun', 'क्या': 'kya',
  'कैसे': 'kaise', 'कैसा': 'kaisa', 'कौन': 'kaun', 'कुछ': 'kuch', 'सब': 'sab', 'सभी': 'sabhi', 'बस': 'bas', 'अब': 'ab', 'फिर': 'phir', 'यहाँ': 'yahaan', 'यहां': 'yahaan', 'वहाँ': 'wahaan',
  'ये': 'ye', 'यह': 'yeh', 'वो': 'woh', 'वह': 'woh', 'इस': 'is', 'उस': 'us', 'एक': 'ek', 'दो': 'do', 'तीन': 'teen', 'नहीं': 'nahin', 'नही': 'nahi', 'ना': 'na', 'मत': 'mat', 'सा': 'sa', 'सी': 'si',
  'दिल': 'dil', 'दिन': 'din', 'रात': 'raat', 'आज': 'aaj', 'कल': 'kal', 'आँख': 'aankh', 'आँखें': 'aankhein', 'आंखें': 'aankhein', 'आंखों': 'aankhon', 'प्यार': 'pyaar', 'इश्क़': 'ishq', 'इश्क': 'ishq', 'मोहब्बत': 'mohabbat',
  'जान': 'jaan', 'जिंदगी': 'zindagi', 'ज़िंदगी': 'zindagi', 'ज़िन्दगी': 'zindagi', 'जिन्दगी': 'zindagi', 'दुनिया': 'duniya', 'दुनियां': 'duniya', 'ख़ुदा': 'khuda', 'रब': 'rab', 'ख़्वाब': 'khwab', 'सपना': 'sapna', 'सपने': 'sapne',
  'याद': 'yaad', 'यादें': 'yaadein', 'बात': 'baat', 'बातें': 'baatein', 'वक़्त': 'waqt', 'वक्त': 'waqt', 'पल': 'pal', 'रास्ता': 'raasta', 'राह': 'raah', 'मंज़िल': 'manzil', 'सफ़र': 'safar', 'सफर': 'safar',
  'दर्द': 'dard', 'ग़म': 'gham', 'गम': 'gham', 'ख़ुशी': 'khushi', 'खुशी': 'khushi', 'आँसू': 'aansu', 'हँसी': 'hansi', 'चेहरा': 'chehra', 'नज़र': 'nazar', 'नजर': 'nazar', 'नज़रें': 'nazrein', 'होंठ': 'honth',
  'मन': 'man', 'मेहरबां': 'meherbaan', 'यार': 'yaar', 'दोस्त': 'dost', 'माँ': 'maa', 'पापा': 'papa', 'बाबा': 'baba', 'भाई': 'bhai', 'बहन': 'behen', 'सजना': 'sajna', 'साजन': 'saajan', 'बालम': 'balam', 'सनम': 'sanam',
  'चाँद': 'chaand', 'चांद': 'chaand', 'तारे': 'taare', 'आसमान': 'aasmaan', 'ज़मीन': 'zameen', 'हवा': 'hawa', 'बारिश': 'baarish', 'बादल': 'baadal', 'धूप': 'dhoop', 'सुबह': 'subah', 'शाम': 'shaam', 'पानी': 'paani',
  'जाना': 'jaana', 'जाऊँ': 'jaaun', 'जा': 'ja', 'जाए': 'jaaye', 'आना': 'aana', 'आ': 'aa', 'आजा': 'aaja', 'आओ': 'aao', 'चल': 'chal', 'चलो': 'chalo', 'देख': 'dekh', 'देखो': 'dekho', 'सुन': 'sun', 'सुनो': 'suno',
  'कह': 'kah', 'कहो': 'kaho', 'बोल': 'bol', 'बोलो': 'bolo', 'कर': 'kar', 'करना': 'karna', 'करता': 'karta', 'करती': 'karti', 'करते': 'karte', 'करूँ': 'karoon', 'दे': 'de', 'दो': 'do', 'दिया': 'diya', 'ले': 'le', 'लो': 'lo',
  'रहा': 'raha', 'रही': 'rahi', 'रहे': 'rahe', 'रहना': 'rehna', 'रहूँ': 'rahoon', 'चाहिए': 'chahiye', 'चाहता': 'chahta', 'चाहती': 'chahti', 'पता': 'pata', 'मिला': 'mila', 'मिली': 'mili', 'मिल': 'mil', 'लगा': 'laga', 'लगे': 'lage',
  'बहुत': 'bahut', 'थोड़ा': 'thoda', 'ज़रा': 'zara', 'जरा': 'zara', 'ज़्यादा': 'zyada', 'कितना': 'kitna', 'इतना': 'itna', 'उतना': 'utna', 'सारा': 'saara', 'सारी': 'saari', 'पूरा': 'poora', 'अकेला': 'akela', 'अकेली': 'akeli',
  'अच्छा': 'accha', 'अच्छी': 'acchi', 'सच': 'sach', 'झूठ': 'jhooth', 'नया': 'naya', 'नई': 'nayi', 'पुराना': 'purana', 'हसीन': 'haseen', 'ख़ूबसूरत': 'khoobsurat', 'खूबसूरत': 'khoobsurat', 'दीवाना': 'deewana', 'दीवानी': 'deewani',
  'ओ': 'o', 'हाय': 'haye', 'अरे': 'arre', 'ओए': 'oye', 'वाह': 'waah', 'हाँ': 'haan', 'हां': 'haan', 'जी': 'ji', 'सुन': 'sun', 'रे': 're', 'री': 'ri',
};
const hiLookup = (w) => HI_DICT[w.normalize('NFC')] || HI_DICT[w.normalize('NFC').replace(/[\u093C]/g, '')];

function indicWord(chars, base) {
  // 1) split into syllables: { c: consonant string|'' , v: vowel string|null (null = inherent a) , explicit }
  const syl = []; let out = ''; const flush = () => {};
  let i = 0;
  const off = (ch) => ch.codePointAt(0) - base;
  while (i < chars.length) {
    const ch = chars[i], o = off(ch);
    if (o >= 0x15 && o <= 0x39 || (base === 0x0900 && NUKTA_PRE[o])) {
      let c = (base === 0x0900 && NUKTA_PRE[o]) ? NUKTA_PRE[o] : CONS[o];
      if (base === 0x0B80 && o === 0x34) c = 'zh';
      i++;
      if (chars[i] && off(chars[i]) === 0x3C) { c = NUKTA_MOD[c] || c; i++; }
      let v = null, explicit = false;
      // conjuncts: consonant + virama + consonant
      while (chars[i] && off(chars[i]) === 0x4D) {
        i++;
        const n = chars[i] && off(chars[i]);
        if (n >= 0x15 && n <= 0x39) {
          let c2 = CONS[n]; i++;
          if (chars[i] && off(chars[i]) === 0x3C) { c2 = NUKTA_MOD[c2] || c2; i++; }
          if (c === 'j' && c2 === 'ny') c = 'gy'; else c += c2;      // ज्ञ → gy
          v = null;
        } else { v = ''; explicit = true; break; }                   // virama at end / before non-consonant: no vowel
      }
      if (v === null && chars[i] && MATRA[off(chars[i])] !== undefined) { v = MATRA[off(chars[i])]; explicit = true; i++; }
      syl.push({ c, v, explicit, sign: '' });
    } else if (IV[o] !== undefined) {
      syl.push({ c: '', v: IV[o], explicit: true, sign: '' }); i++;
    } else if (o === 0x01 || o === 0x02) { if (syl.length) syl[syl.length - 1].sign += 'n'; else out += 'n'; i++; }
    else if (o === 0x03) { if (syl.length) syl[syl.length - 1].sign += 'h'; i++; }
    else if (o === 0x3C || o === 0x4D || o === 0x3D) { i++; }       // stray nukta / virama / avagraha
    else if (o >= 0x66 && o <= 0x6F) { syl.push({ c: '', v: String(o - 0x66), explicit: true, sign: '' }); i++; }
    else if (o === 0x64 || o === 0x65) { i++; }
    else { syl.push({ c: '', v: ch, explicit: true, sign: '' }); i++; }
  }
  // 2) schwa deletion (Hindi-like scripts): drop final 'a'; drop medial 'a' in a VC·CV pattern, working right to left
  const drop = SCHWA_DROP.has(base);
  const keep = syl.map((s) => !s.explicit && s.c);                    // true = has inherent 'a'
  if (drop) {
    for (let k = syl.length - 1; k >= 0; k--) {
      if (!keep[k]) continue;
      if (k === syl.length - 1) { if (syl.length > 1 && !syl[k].sign) keep[k] = false; else if (syl.length > 1) keep[k] = false; continue; }
      const next = syl[k + 1], prev = syl[k - 1];
      const nextHasVowel = next.explicit && next.v !== '' || keep[k + 1];
      const prevHasVowel = prev && (prev.explicit && prev.v !== '' || keep[k - 1]);
      if (k > 0 && nextHasVowel && prevHasVowel && !syl[k].sign && !prev.sign) keep[k] = false;
    }
  }
  let r = out;
  syl.forEach((s, k) => { r += s.c + (s.explicit ? s.v : keep[k] ? 'a' : '') + s.sign; });
  return r;
}

const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', і: 'i', ї: 'yi', є: 'ye', ґ: 'g' };
const GRK = { α: 'a', β: 'v', γ: 'g', δ: 'd', ε: 'e', ζ: 'z', η: 'i', θ: 'th', ι: 'i', κ: 'k', λ: 'l', μ: 'm', ν: 'n', ξ: 'x', ο: 'o', π: 'p', ρ: 'r', σ: 's', ς: 's', τ: 't', υ: 'y', φ: 'f', χ: 'ch', ψ: 'ps', ω: 'o', ά: 'a', έ: 'e', ή: 'i', ί: 'i', ό: 'o', ύ: 'y', ώ: 'o', ϊ: 'i', ϋ: 'y' };
const HG_I = ['g', 'kk', 'n', 'd', 'tt', 'r', 'm', 'b', 'pp', 's', 'ss', '', 'j', 'jj', 'ch', 'k', 't', 'p', 'h'];
const HG_V = ['a', 'ae', 'ya', 'yae', 'eo', 'e', 'yeo', 'ye', 'o', 'wa', 'wae', 'oe', 'yo', 'u', 'wo', 'we', 'wi', 'yu', 'eu', 'ui', 'i'];
const HG_F = ['', 'k', 'k', 'k', 'n', 'n', 'n', 't', 'l', 'k', 'm', 'p', 'l', 'l', 'p', 'l', 'm', 'p', 'p', 't', 't', 'ng', 't', 't', 'k', 't', 'p', 't'];
const KANA = (() => {
  const t = {}; const set = (rows, cons) => rows.forEach((k, i) => { if (k) t[k] = cons[i]; });
  const V = ['a', 'i', 'u', 'e', 'o'];
  const rows = { '': 'あいうえお', k: 'かきくけこ', g: 'がぎぐげご', s: 'さしすせそ', z: 'ざじずぜぞ', t: 'たちつてと', d: 'だぢづでど', n: 'なにぬねの', h: 'はひふへほ', b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ', m: 'まみむめも', r: 'らりるれろ' };
  for (const [c, str] of Object.entries(rows)) [...str].forEach((k, i) => { t[k] = c + V[i]; });
  Object.assign(t, { や: 'ya', ゆ: 'yu', よ: 'yo', わ: 'wa', を: 'o', ん: 'n', し: 'shi', ち: 'chi', つ: 'tsu', ふ: 'fu', じ: 'ji', ぢ: 'ji', づ: 'zu', ぁ: 'a', ぃ: 'i', ぅ: 'u', ぇ: 'e', ぉ: 'o' });
  return t;
})();
const SMALL = { ゃ: 'ya', ゅ: 'yu', ょ: 'yo' };
function kanaRoman(s) {
  s = s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));       // katakana -> hiragana
  let out = '', dbl = false;
  const chars = [...s];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c === 'っ') { dbl = true; continue; }
    if (c === 'ー') { const m = out.match(/[aiueo]$/); if (m) out += m[0]; continue; }
    let r = KANA[c];
    if (r === undefined) { out += c; continue; }
    if (SMALL[chars[i + 1]]) {                                                                   // きゃ → kya, しゃ → sha
      const y = SMALL[chars[i + 1]]; i++;
      r = /^(sh|ch|j)i$/.test(r) ? r.slice(0, -1) + y.slice(1) : r.slice(0, -1) + y;
    }
    if (dbl) { out += r[0] === 'c' ? 't' : r[0]; dbl = false; }
    out += r;
  }
  return out;
}

function toRoman(text) {
  // Indic: split into words so schwa deletion works per word
  let res = text.replace(/[ऀ-෿]+/g, (w) => {
    const base = IND_BLOCKS.find((b) => w.codePointAt(0) >= b && w.codePointAt(0) < b + 0x80);
    if (base === undefined) return w;
    if (base === 0x0900) { const d = hiLookup(w); if (d) return d; }
    return indicWord([...w], base);
  });
  res = res.replace(/[Ѐ-ӿ]/g, (c) => { const r = CYR[c.toLowerCase()]; return r === undefined ? c : (c !== c.toLowerCase() ? r.charAt(0).toUpperCase() + r.slice(1) : r); });
  res = res.replace(/[Ͱ-Ͽ]/g, (c) => { const r = GRK[c.toLowerCase()]; return r === undefined ? c : (c !== c.toLowerCase() ? r.charAt(0).toUpperCase() + r.slice(1) : r); });
  res = res.replace(/[가-힣]+/g, (w) => [...w].map((c) => {
    const n = c.codePointAt(0) - 0xAC00; return HG_I[Math.floor(n / 588)] + HG_V[Math.floor((n % 588) / 28)] + HG_F[n % 28];
  }).join(''));
  res = res.replace(/[぀-ヿ]+/g, kanaRoman);
  return res.replace(/\s+/g, ' ').trim();
}

// ───────── roman -> native (online) ─────────
async function googleLine(text, lang) {
  const url = `https://inputtools.google.com/request?text=${encodeURIComponent(text)}&itc=${lang}-t-i0-und&num=1&cp=0&cs=1&ie=utf-8&oe=utf-8&app=demopage`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Lyrik/1.0' } });
    if (!r.ok) return null;
    const j = await r.json();
    const cand = j && j[0] === 'SUCCESS' && j[1] && j[1][0] && j[1][0][1] && j[1][0][1][0];
    return cand || null;
  } catch (_) { return null; }
}
async function toNative(lines, lang) {
  const out = lines.map((l) => ({ ...l }));
  const todo = out.map((l, i) => i).filter((i) => out[i].text.trim() && isLatinLine(out[i].text));
  let ok = 0, next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const i = todo[next++];
      const clean = out[i].text.replace(/[(){}\[\]"“”.,!?;:]/g, ' ').replace(/\s+/g, ' ').trim();
      if (!clean) continue;
      const r = await googleLine(clean, lang);
      if (r) {
        out[i].text = r; ok++;
        if (out[i].words) {                                    // keep word-level timing when the word count still matches
          const parts = r.split(/\s+/).filter(Boolean);
          if (parts.length === out[i].words.length) out[i].words = out[i].words.map((w, k) => ({ ...w, text: parts[k] }));
          else delete out[i].words;
        }
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return ok ? out : null;                                                  // null = could not convert (offline?)
}

// ───────── look for a ready-made native-script version on LRCLIB ─────────
async function nativeAlt(fetchJson, t, title, artist, lang) {
  const test = (LANGS.find((l) => l[0] === lang) || [])[2]; if (!test) return null;
  const q = (o) => new URLSearchParams(o).toString();
  for (const params of [{ track_name: title, artist_name: artist }, { q: `${title} ${artist}` }, { track_name: title }]) {
    const list = await fetchJson(`https://lrclib.net/api/search?${q(params)}`);
    if (!Array.isArray(list)) continue;
    const hit = list.filter((x) => x.syncedLyrics && !x.instrumental && test.test(x.syncedLyrics)
      && (!t.duration || Math.abs((x.duration || 0) - t.duration) <= 4))
      .sort((a, b) => Math.abs(a.duration - t.duration) - Math.abs(b.duration - t.duration))[0];
    if (hit) return hit.syncedLyrics;
  }
  return null;
}

module.exports = { LANGS, isLatinLine, toRoman, toNative, nativeAlt };
