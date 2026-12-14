export function canSpeak() {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speakText(text) {
  if (!canSpeak() || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const preferred =
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en-au')) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en-gb')) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en-us')) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith('en'));
    if (preferred) utterance.voice = preferred;
    utterance.lang = preferred?.lang || 'en-AU';
    utterance.rate = 0.94;
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}
