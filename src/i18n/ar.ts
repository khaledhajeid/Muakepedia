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
  tree: {
    levels: {
      L1: 'مجال (L1)',
      L2: 'حقل (L2)',
      L3: 'علم أو تخصص (L3)',
      L4: 'فرع تخصصي (L4)',
      L5: 'موضوع (L5)',
    },
    relationTypes: {
      genusSpecies: 'الجنس والنوع',
      wholePart: 'الكل والجزء',
      instance: 'المثال',
    },
    statuses: {
      proposed: 'مقترح',
      underReview: 'قيد المراجعة',
      approved: 'معتمد',
      archived: 'مؤرشف',
    },
    linkTypes: {
      foundational: 'تأسيسية',
      methodological: 'منهجية',
      applied: 'تطبيقية',
      thematic: 'موضوعية',
      regional: 'إقليمية',
      associative: 'ترابطية عامة',
    },
    activations: {
      active: 'مفعّل',
      listed: 'مُدرج',
    },
    errors: {
      codeFormat: 'يتكوّن الرمز من البادئة MAK- وثلاثة أحرف لاتينية كبيرة، مثل MAK-NUR.',
      codeTaken: 'هذا الرمز مستعمل لمدخل آخر. الرموز لا تتكرر ولا يعاد استعمالها.',
      codeImmutable: 'رمز المدخل ثابت لا يتغير بعد إنشائه.',
      nameTaken: 'يوجد مدخل بهذا الاسم أو بمرادف له. يُضاف الاسم البديل مرادفًا لا مدخلًا جديدًا.',
      rootHasParent: 'المجال (L1) لا يكون له أب.',
      parentRequired: 'يجب تحديد الأب الرئيس لهذا المستوى.',
      relationRequired: 'يجب تحديد نوع العلاقة بالأب.',
      levelMismatch: 'يجب أن يكون الأب في المستوى الأعلى مباشرة من مستوى المدخل.',
      parentArchived: 'لا يُضاف مدخل تحت مدخل مؤرشف.',
      cycle: 'لا يُنقل مدخل تحت نفسه أو تحت أحد فروعه.',
      levelWithChildren: 'لا يتغير مستوى مدخل له فروع.',
      archiveWithChildren: 'أرشف الفروع النشطة أولًا، أو انقلها إلى مدخل آخر.',
      approveUnderUnapproved: 'لا يُعتمد مدخل قبل اعتماد أبيه.',
      unapproveWithApproved: 'لهذا المدخل فروع معتمدة؛ أعدها إلى المراجعة أولًا.',
      minorOnly: 'صلاحية مهندس المعرفة تقتصر على الفروع (L4) والموضوعات (L5).',
      selfLink: 'لا يُربط مدخل بنفسه.',
      hierarchyLink: 'العلاقة بين مدخل وأحد أصوله أو فروعه هرمية أصلًا؛ لا تُسجَّل رابطًا معرفيًا.',
      archivedEnd: 'لا يُنشأ رابط مع مدخل مؤرشف.',
      linkExists: 'هذا الرابط مسجّل من قبل، أو مسجّل في الاتجاه المعاكس لنوع لا يقبل الاتجاهين.',
      linkEndsFixed: 'طرفا الرابط ثابتان؛ احذف الرابط وأنشئ غيره.',
      linkEndMissing: 'يجب تحديد المدخلين طرفي الرابط.',
      deleteWithLinks: 'لا يُحذف مدخل له روابط معرفية؛ يُؤرشف بدلًا من ذلك.',
      deleteWithChildren: 'لا يُحذف مدخل له فروع؛ يُؤرشف بدلًا من ذلك.',
    },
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
