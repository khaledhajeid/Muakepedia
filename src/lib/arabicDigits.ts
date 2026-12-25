const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩'

/**
 * Arabic text with its digits set as Arabic-Indic (DESIGN.md: Arabic-Indic digits in
 * Arabic text), the decimal point between digits as «٫» («الإصدار 0.1» → «الإصدار ٠٫١»).
 * Text with any Latin letter is left as written: a reference in a Latin script keeps its
 * own numbers (P3-21).
 */
export function arabicDigits(text: string): string {
  if (/[A-Za-z]/.test(text)) return text
  return text.replace(/(\d)\.(?=\d)/g, '$1٫').replace(/\d/g, (d) => ARABIC_INDIC[Number(d)])
}
