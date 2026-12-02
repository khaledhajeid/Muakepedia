/**
 * Arabic UI strings. All public-site copy lives here so an English UI can be
 * added post-launch without touching components.
 */
export const ar = {
  site: {
    name: 'موسوعة مُواكب عربي العلمية',
    latinName: 'Muakepedia',
    description: 'موسوعة علمية عربية تنتظم مقالاتها في شجرة تصنيف معرفي.',
    provenance: ['مقالات بأقلام متخصصين', 'مراجعة تحريرية', 'تصدر عن مُواكب عربي'],
    publisher: 'تصدر عن مُواكب عربي',
  },
  a11y: {
    skipToContent: 'انتقل إلى المحتوى',
    home: 'الصفحة الرئيسة',
  },
  theme: {
    darkMode: 'الوضع الداكن',
  },
  search: {
    open: 'البحث في الموسوعة',
    label: 'ابحث في الموسوعة',
    placeholder: 'مصطلح، أو موضوع، أو رمز مقالة',
    submit: 'بحث',
    pageTitle: 'البحث',
    pending: 'البحث في الموسوعة قيد الإعداد، وسيتاح مع نشر المقالات الأولى.',
    youSearchedFor: 'عبارة البحث:',
    backHome: 'العودة إلى الصفحة الرئيسة',
  },
  home: {
    domainsHeading: 'مجالات المعرفة',
    domainsNote: 'شجرة التصنيف المعرفي، الإصدار ٠٫١',
  },
  admin: {
    shortName: 'موسوعة مُواكب',
    titleSuffix: '— لوحة تحرير موسوعة مُواكب',
    description: 'لوحة التحرير لموسوعة مُواكب عربي العلمية.',
    panelName: 'لوحة التحرير',
    totpReset: {
      label: 'المصادقة الثنائية',
      description:
        'إذا فقد صاحب الحساب جهازه، أعد تعيين المصادقة الثنائية ليُعدّها من جديد عند دخوله التالي. تُنهى جلساته المفتوحة.',
      button: 'إعادة تعيين المصادقة الثنائية',
      confirm: 'تأكيد إعادة التعيين',
      cancel: 'إلغاء',
      done: 'أُعيد تعيين المصادقة الثنائية، وأُنهيت جلسات الحساب.',
      failed: 'تعذّرت إعادة التعيين. حدّث الصفحة وحاول مجددًا.',
    },
  },
} as const
