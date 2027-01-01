/**
 * The strings readers see, in Arabic. Client components of the public site import these and
 * never `./ar`: that one adds the admin's, several times as many, and a bundler keeps an object
 * whole, so every reader would download them (P5-02; eslint.config.mjs holds the line).
 */
export const ar = {
  site: {
    name: 'موسوعة مُواكب عربي العلمية',
    latinName: 'Muakepedia',
    description: 'موسوعة علمية عربية تنتظم مقالاتها في شجرة تصنيف معرفي.',
    provenance: ['مقالات بأقلام متخصصين', 'مراجعة تحريرية', 'تصدر عن مُواكب عربي'],
    publisher: 'تصدر عن مُواكب عربي',
    /** The publisher's name as citations give it. */
    publisherName: 'مُواكب عربي',
  },
  a11y: {
    skipToContent: 'انتقل إلى المحتوى',
    /** The mark's link: opens with the name it shows, so a spoken command matches it. */
    home: (name: string) => `${name}، الصفحة الرئيسة`,
  },
  theme: {
    darkMode: 'الوضع الداكن',
  },
  nav: {
    main: 'أقسام الموسوعة',
    menu: 'القائمة',
    footer: 'صفحات الموسوعة',
  },
  footer: {
    pages: 'الأقسام',
    contact: 'التواصل',
    email: 'البريد',
    phone: 'الهاتف',
    address: 'العنوان',
    socials: 'حساباتنا',
    licence: 'المقالات منشورة بترخيص المشاع الإبداعي',
    /** The feed of new articles (P5-01). */
    rss: 'تابِع الجديد عبر RSS',
  },
  search: {
    open: 'البحث في الموسوعة',
    label: 'ابحث في الموسوعة',
    placeholder: 'مصطلح، أو موضوع، أو رمز مدخل',
    placeholderShort: 'ابحث في الموسوعة',
    submit: 'بحث',
    pageTitle: 'البحث',
    /** The page title with the words searched for. */
    titleFor: (q: string) => `البحث عن «${q}»`,
    hint: 'ابحث بالمصطلح العربي أو بالاسم الإنجليزي أو برمز المدخل، مثل MAK-NSC.',
    unavailable: 'البحث غير متاح الآن. جرّب بعد قليل، أو تصفّح شجرة التصنيف.',
    browseTree: 'تصفّح شجرة التصنيف',
    /** «١٢ نتيجة» with Arabic number agreement. */
    results: (n: number) => {
      const d = new Intl.NumberFormat('ar-u-nu-arab').format(n)
      if (n === 0) return 'لا نتائج'
      if (n === 1) return 'نتيجة واحدة'
      if (n === 2) return 'نتيجتان'
      const mod = n % 100
      return mod >= 3 && mod <= 10 ? `${d} نتائج` : `${d} نتيجة`
    },
    resultsFor: 'عن',
    capped: 'يُعرض أول ألف نتيجة؛ أضف كلمة أو اختر مجالًا لتضييق البحث.',
    none: (q: string) => (q ? `لم نجد مدخلًا يطابق «${q}».` : 'لا مداخل بهذه المحددات.'),
    noneHints: [
      'تحقق من كتابة الكلمة، أو جرّب مرادفًا أو الاسم الإنجليزي.',
      'استعمل كلمات أقل أو أعمّ.',
    ],
    clearFilters: 'إزالة المحددات',
    filters: 'تضييق النتائج',
    facets: {
      kind: 'النوع',
      domain: 'المجال',
      field: 'الحقل',
      level: 'مستوى المقالة',
    },
    all: 'الكل',
    kinds: { article: 'مقالة', concept: 'مصطلح', node: 'مدخل تصنيفي' },
    kindsPlural: { article: 'المقالات', concept: 'المصطلحات', node: 'مداخل التصنيف' },
    pages: 'صفحات النتائج',
    previous: 'السابق',
    next: 'التالي',
    /** Both numbers already in Arabic-Indic digits. */
    pageOf: (page: string, total: string) => `الصفحة ${page} من ${total}`,
    suggestions: 'اقتراحات',
    /** Announced to screen readers as suggestions arrive. */
    suggestionsCount: (n: number) => {
      const d = new Intl.NumberFormat('ar-u-nu-arab').format(n)
      if (n === 0) return 'لا اقتراحات'
      if (n === 1) return 'اقتراح واحد'
      if (n === 2) return 'اقتراحان'
      const mod = n % 100
      return mod >= 3 && mod <= 10 ? `${d} اقتراحات` : `${d} اقتراحًا`
    },
    allResults: (q: string) => `كل النتائج عن «${q}»`,
  },
  home: {
    domainsHeading: 'مجالات المعرفة',
    /** `version` already in Arabic-Indic digits. */
    domainsNote: (version: string) => `شجرة التصنيف المعرفي، الإصدار ${version}`,
    featuredHeading: 'مقالات مختارة',
    featuredNote: 'يختارها المحررون',
    latestHeading: 'أحدث المقالات',
    latestNote: 'بحسب تاريخ النشر',
    publishedOn: 'نُشرت في',
  },
  /** The public classification tree page (P3-03). */
  treePage: {
    nav: 'شجرة التصنيف',
    title: 'شجرة التصنيف المعرفي',
    intro:
      'تنتظم مقالات الموسوعة في شجرة من خمسة مستويات، من المجال المعرفي إلى الموضوع الدقيق. لكل مدخل فيها رمز ثابت لا يتغير.',
    /** Added to the introduction once an article is counted in the tree. */
    introCounts: 'وإلى جانب كل مدخل عدد المقالات المنشورة فيه وفيما تحته.',
    /** `version` and `count` already in Arabic-Indic digits. */
    summary: (version: string, domains: string, nodes: string) =>
      `الإصدار ${version}، ${domains}، ${nodes}`,
    pending: 'شجرة التصنيف قيد الاعتماد، وتظهر هنا حين تعتمد القيادة العلمية إصدارها الأول.',
    filterLabel: 'تصفية الشجرة',
    filterPlaceholder: 'اسم مدخل، أو مرادف، أو رمز',
    expandAll: 'توسيع الكل',
    collapseAll: 'طي الكل',
    treeLabel: 'مداخل شجرة التصنيف',
    results: 'نتائج التصفية',
    noMatch: (q: string) => `لا مدخل يطابق «${q}».`,
    matches: (n: string) => `النتائج: ${n}`,
    within: 'ضمن',
    /** The disclosure beside a node's name, which opens its branches. */
    toggle: (name: string) => `فروع ${name}`,
  },
  /** The A–Z index (P3-14). */
  azPage: {
    nav: 'الفهرس',
    title: 'الفهرس الألفبائي',
    intro:
      'مقالات الموسوعة المنشورة مرتّبة بحروف الهجاء. تُفهرس المقالة بأول حرف من عنوانها بعد «ال» التعريف، فمقالة «الخلية» في حرف الخاء.',
    letters: 'حروف الفهرس',
    other: 'أخرى',
    /** The group of titles that open with no Arabic letter. */
    otherHeading: 'عناوين بغير حرف عربي',
    /** A letter in the strip with no entries yet. */
    noEntries: 'لا مقالات بعد',
    backToLetters: 'إلى الحروف',
    /** A strip letter's link name: «حرف الباء، ٣ مقالات». */
    letterLink: (letter: string, count: string) => `${letter}، ${count}`,
    empty: 'لم تُنشر مقالات بعد، ويمتلئ الفهرس كلما نُشرت مقالة.',
    homeHeading: 'الفهرس الألفبائي',
    homeLink: 'الفهرس كاملًا',
  },
  /** The authors and each author's page (P3-15). */
  authorPage: {
    nav: 'المؤلفون',
    title: 'المؤلفون',
    intro: 'كتّاب مقالات الموسوعة المنشورة، مرتّبين بحروف الهجاء. لكلٍّ منهم صفحة بنبذته ومقالاته.',
    empty: 'لم تُنشر مقالات بعد، ويظهر هنا كاتب كل مقالة حين تُنشر.',
    /** The count line: «٣ مؤلفين». */
    authors: (n: number) => {
      const d = new Intl.NumberFormat('ar-u-nu-arab').format(n)
      if (n === 1) return 'مؤلف واحد'
      if (n === 2) return 'مؤلفان'
      const mod = n % 100
      if (mod >= 3 && mod <= 10) return `${d} مؤلفين`
      return `${d} مؤلفًا`
    },
    trail: 'المسار',
    bio: 'نبذة',
    articles: 'المقالات',
    orcid: 'ORCID',
    /** The page's description when the profile has no bio. */
    description: (name: string) => `${name}: نبذته ومقالاته في موسوعة مُواكب عربي العلمية.`,
    /** The byline card's link to the page. */
    pageLink: 'صفحة المؤلف',
  },
  /** The about page and its team (P3-16). */
  aboutPage: {
    nav: 'عن الموسوعة',
    /** The page's description when the about text has no introduction. */
    description: 'موسوعة مُواكب عربي العلمية: رسالتها ومنهجها وفريق العمل فيها.',
    /** Before the about text or any team member is published. */
    pending: 'يظهر هنا تعريف الموسوعة ورسالتها وفريق العمل فيها حين يُنشر.',
  },
  /** The policies page and the foundational documents (P3-17). */
  policyPages: {
    nav: 'السياسات والمنهج',
    title: 'السياسات والمنهج',
    intro:
      'الوثائق التي تحكم عمل الموسوعة: كيف تختار موضوعاتها، وكيف تُكتب مقالاتها وتُراجَع وتُصحَّح، وملخصات قرارات انتقاء ملفاتها البحثية.',
    description:
      'السياسة التحريرية والعلمية والإطار النظري لموسوعة مُواكب عربي العلمية، وملخصات قرارات انتقاء الملفات البحثية.',
    documents: 'الوثائق',
    /** Before any document is published. */
    pending: 'تُنشر وثائق الموسوعة هنا بعد اعتمادها.',
    selections: 'قرارات الانتقاء',
    selectionsNote: 'ملخص كل قرار باختيار ملف بحثي',
    trail: 'مسار الصفحة',
    version: (label: string) => `الإصدار ${label}`,
    effective: (date: string) => `ساري منذ ${date}`,
    selectedOn: (date: string) => `اعتُمد الانتقاء في ${date}`,
    pdf: 'تنزيل نسخة PDF',
    pdfSize: (size: string) => `(${size})`,
    print: 'اطبع أو احفظ',
    versions: 'سجل الإصدارات',
    current: 'هذا الإصدار',
    printSource: 'موسوعة مُواكب عربي العلمية',
  },
  /** The contact page (P3-18). */
  /** The not-found, error and archived-article pages (P3-19). */
  errorPages: {
    notFound: {
      title: 'الصفحة غير موجودة',
      body: 'لم نجد صفحة بهذا العنوان. ربما تغيّر الرابط أو كُتب خطأً. ابحث في الموسوعة، أو ابدأ من أحد الروابط أدناه.',
    },
    error: {
      title: 'تعذّر عرض الصفحة',
      body: 'حدث خطأ من جهتنا أثناء تحضير هذه الصفحة، وليس في ما فعلته. أعد المحاولة بعد قليل، أو ابحث في الموسوعة.',
      retry: 'إعادة المحاولة',
      reference: 'رمز الخطأ',
      referenceHint: 'اذكره إن راسلتنا بشأن هذا الخطأ.',
    },
    tombstone: {
      label: 'مقالة مؤرشفة',
      title: (title: string) => `${title} — مقالة مؤرشفة`,
      body: 'أُرشفت هذه المقالة ولم تعد من مواد الموسوعة، فرُفع نصها ونسخها من الموقع. يبقى عنوانها هنا كي لا ينقطع رابط يشير إليها.',
      node: 'كانت ضمن',
      search: 'ابحث عن موضوعها في الموسوعة',
    },
    ways: 'طرق أخرى',
    home: 'الصفحة الرئيسية',
  },
  contactPage: {
    nav: 'اتصل بنا',
    title: 'اتصل بنا',
    intro:
      'لأسئلتكم وملاحظاتكم على الموسوعة ومقالاتها، تواصلوا مع هيئة التحرير عبر القنوات الرسمية.',
    /** The introduction while no channel is set: says what the page is for, promises none. */
    introPending:
      'هنا تُعلَن قنوات التواصل مع هيئة التحرير، لأسئلتكم وملاحظاتكم على الموسوعة ومقالاتها.',
    /** No channel set, but the form is open (P4-03). */
    introForm:
      'لأسئلتكم وملاحظاتكم على الموسوعة ومقالاتها، راسلوا هيئة التحرير أو أحد أعضاء الفريق من النموذج أدناه.',
    description: 'القنوات الرسمية للتواصل مع موسوعة مُواكب عربي العلمية وهيئة تحريرها.',
    channels: 'القنوات الرسمية',
    /** Before the Super Admin sets any channel in the site settings. */
    noChannels: 'لم تُعلَن قنوات التواصل الرسمية بعد.',
    email: 'البريد الإلكتروني',
    phone: 'الهاتف',
    address: 'العنوان',
    socials: 'حساباتنا',
    /** The form (shown once Turnstile is configured; P4-03 receives it). */
    write: 'راسلنا',
    writeNote: 'تصل رسالتك إلى من تختار، ولا يُنشر بريدك',
    to: 'إلى',
    office: 'هيئة التحرير',
    members: 'أعضاء الفريق',
    member: (name: string, role: string | null) => (role ? `${name}، ${role}` : name),
    name: 'الاسم',
    yourEmail: 'بريدك الإلكتروني',
    emailHint: 'للرد عليك فقط. لا يُنشر ولا يُعطى لأحد.',
    subject: 'الموضوع',
    message: 'الرسالة',
    send: 'أرسل الرسالة',
    sending: 'جارٍ الإرسال…',
    sent: 'وصلت رسالتك. شكرًا لك، وسنرد عليك على بريدك.',
    sendFailed: 'تعذّر إرسال الرسالة. حاول مرة أخرى بعد قليل.',
    /** Refusals from the endpoint (P4-03), each named. */
    limited: 'أُرسلت من هذا الاتصال رسائل كثيرة في وقت قصير. حاول مرة أخرى لاحقًا.',
    invalid: 'لم تُقبل الرسالة. راجع الحقول ثم أعد الإرسال.',
    recipientGone: 'لم يعد من اخترته يستقبل الرسائل. اختر هيئة التحرير أو عضوًا آخر.',
    verify: 'التحقق من الإرسال',
    verifyPending: 'انتظر اكتمال التحقق أدناه، ثم أرسل.',
    verifyFailed: 'لم يكتمل التحقق. أعد المحاولة.',
    verifyUnavailable: 'تعذّر تحميل التحقق. تحقّق من اتصالك ثم أعد تحميل الصفحة.',
    allRequired: 'كل الحقول مطلوبة.',
    required: 'هذا الحقل مطلوب.',
    invalidEmail: 'اكتب بريدًا إلكترونيًا صحيحًا، مثل \u2066name@example.com\u2069.',
    tooLong: (max: string) => `النص أطول من ${max} حرف.`,
    recipient: 'اختر من تراسل.',
    /** A member's link on the about page, with their name for screen readers. */
    writeTo: 'مراسلة',
    writeToLabel: (name: string) => `مراسلة ${name}`,
  },
  /** The newsletter (P4-05): the forms, its page and its emails. */
  newsletter: {
    nav: 'النشرة',
    title: 'نشرة الموسوعة',
    description:
      'اشترك في نشرة موسوعة مُواكب عربي العلمية لتصلك المقالات الجديدة والمراجَعة وأخبار الموسوعة.',
    intro:
      'تصلك على بريدك المقالات الجديدة والمراجَعة وأخبار الموسوعة. يُطلب تأكيد الاشتراك من بريدك، ويمكنك إلغاؤه متى شئت من رابط في كل رسالة.',
    /** The footer's and home's short line over the form. */
    pitch: 'المقالات الجديدة والمراجَعة على بريدك.',
    heading: 'النشرة',
    email: 'بريدك الإلكتروني',
    emailHint: 'نرسل إليه رابط التأكيد. لا يُنشر ولا يُعطى لأحد.',
    send: 'اشترك',
    sending: 'جارٍ الإرسال…',
    sent: 'أرسلنا إلى بريدك رابطًا لتأكيد الاشتراك. افتحه خلال سبعة أيام، وإن لم تجده فانظر في البريد غير المرغوب فيه.',
    required: 'اكتب بريدك الإلكتروني.',
    invalidEmail: 'اكتب بريدًا إلكترونيًا صحيحًا، مثل \u2066name@example.com\u2069.',
    tooLong: 'البريد أطول مما يُقبل.',
    limited: 'أُرسلت من هذا الاتصال طلبات كثيرة في وقت قصير. حاول مرة أخرى لاحقًا.',
    invalid: 'لم يُقبل الطلب. راجع البريد ثم أعد المحاولة.',
    failed: 'تعذّر الاشتراك الآن. حاول مرة أخرى بعد قليل.',
    verify: 'التحقق من الطلب',
    verifyPending: 'انتظر اكتمال التحقق، ثم اشترك.',
    verifyFailed: 'لم يكتمل التحقق. أعد المحاولة.',
    verifyUnavailable: 'تعذّر تحميل التحقق. تحقّق من اتصالك ثم أعد تحميل الصفحة.',
    /** While Turnstile or Resend is not configured, the page says so and offers no form. */
    closed: 'الاشتراك في النشرة غير متاح بعد.',
    /** Following an email's link: a button, then what it came to. */
    confirmTitle: 'تأكيد الاشتراك',
    confirmText: 'اضغط الزر لتأكيد اشتراك بريدك في نشرة الموسوعة.',
    confirmAction: 'أكّد الاشتراك',
    confirmed: 'تأكّد اشتراكك. أرسلنا إليك رسالة ترحيب فيها رابط إلغاء الاشتراك.',
    unsubscribeTitle: 'إلغاء الاشتراك',
    unsubscribeText: 'اضغط الزر لإيقاف رسائل النشرة إلى بريدك.',
    unsubscribeAction: 'ألغِ الاشتراك',
    unsubscribed: 'أُلغي اشتراكك، ولن تصلك رسائل النشرة بعد الآن. يمكنك الاشتراك من جديد متى شئت.',
    working: 'جارٍ التنفيذ…',
    linkInvalid: 'هذا الرابط غير صالح، أو حلّ محله رابط أحدث. اطلب الاشتراك من جديد إن أردت.',
    linkExpired: 'انتهت صلاحية هذا الرابط. اطلب الاشتراك من جديد ليصلك رابط آخر.',
    linkFailed: 'تعذّر إتمام الطلب الآن. حاول مرة أخرى بعد قليل.',
    subscribeAgain: 'اطلب الاشتراك',
    home: 'إلى الصفحة الرئيسية',
    /** The emails (src/newsletter/mail.ts). */
    mail: {
      greeting: 'مرحبًا،',
      confirmSubject: 'أكّد اشتراكك في نشرة موسوعة مُواكب عربي العلمية',
      confirmPreview: 'خطوة واحدة لتأكيد اشتراكك في النشرة.',
      confirmBody:
        'طُلب اشتراك هذا البريد في نشرة موسوعة مُواكب عربي العلمية. لن يصلك منها شيء حتى تؤكد الاشتراك من الرابط أدناه، وهو صالح سبعة أيام.',
      confirmAction: 'تأكيد الاشتراك',
      confirmFooter: 'إن لم تطلب الاشتراك فتجاهل هذا البريد، ولن يصلك غيره ولن يُحفظ بريدك.',
      welcomeSubject: 'تأكّد اشتراكك في نشرة موسوعة مُواكب عربي العلمية',
      welcomeBody:
        'شكرًا لك. تأكّد اشتراكك في النشرة، وستصلك المقالات الجديدة والمراجَعة وأخبار الموسوعة. يمكنك إلغاء الاشتراك متى شئت من الرابط أدناه أو من أي رسالة من النشرة.',
      unsubscribeAction: 'إلغاء الاشتراك',
      welcomeFooter: 'وصلك هذا البريد لأنك أكدت اشتراكك في نشرة الموسوعة.',
    },
  },
  /** A classification node's public page (P3-04). */
  nodePage: {
    trail: 'مسار التصنيف',
    levels: {
      L1: 'مجال',
      L2: 'حقل',
      L3: 'علم أو تخصص',
      L4: 'فرع تخصصي',
      L5: 'موضوع',
    },
    /** `version` already in Arabic-Indic digits. */
    release: (version: string) => `الإصدار ${version}`,
    archived:
      'هذا المدخل مؤرشف: خرج من الشجرة المعتمدة، ويبقى رمزه وصفحته لتظل الإحالات إليه صالحة.',
    definition: 'التعريف',
    source: 'المصدر',
    synonyms: 'مرادفات',
    alternatesEn: 'أسماء إنجليزية أخرى',
    scope: 'النطاق',
    includes: 'يدخل ضمنه',
    excludes: 'لا يدخل ضمنه',
    children: 'الفروع',
    links: 'روابط معرفية',
    linksNote: 'صلات هذا المدخل بمداخل من فروع أخرى',
    linkedFrom: 'مداخل ترتبط به',
    articles: 'المقالات',
    articlesNote: 'مصنفة في هذا المدخل',
    related: 'مقالات ذات صلة',
    relatedNote: 'مصنفة في مداخل أخرى وترتبط به',
    sources: 'المصادر',
  },
  /** Counts in Arabic text: Arabic-Indic digits and number agreement. */
  counts: {
    /** Arabic-Indic numerals for counts in Arabic text. */
    number: (n: number) => new Intl.NumberFormat('ar-u-nu-arab').format(n),
    /** «مقالة واحدة · مقالتان · ٣ مقالات · ١١ مقالة» (Arabic number agreement). */
    articles: (n: number) => {
      const d = new Intl.NumberFormat('ar-u-nu-arab').format(n)
      if (n === 1) return 'مقالة واحدة'
      if (n === 2) return 'مقالتان'
      const mod = n % 100
      return mod >= 3 && mod <= 10 ? `${d} مقالات` : `${d} مقالة`
    },
    /** «مجال واحد · مجالان · ٧ مجالات · ١١ مجالًا». */
    domains: (n: number) => {
      const d = new Intl.NumberFormat('ar-u-nu-arab').format(n)
      if (n === 1) return 'مجال واحد'
      if (n === 2) return 'مجالان'
      const mod = n % 100
      return mod >= 3 && mod <= 10 ? `${d} مجالات` : `${d} مجالًا`
    },
    /** The tree's nodes, as readers know them: «مدخل واحد · مدخلان · ٥ مداخل · ١٢ مدخلًا». */
    nodes: (n: number) => {
      const d = new Intl.NumberFormat('ar-u-nu-arab').format(n)
      if (n === 1) return 'مدخل واحد'
      if (n === 2) return 'مدخلان'
      const mod = n % 100
      return mod >= 3 && mod <= 10 ? `${d} مداخل` : `${d} مدخلًا`
    },
  },
  /** Article levels (Doc 1 §9.2, table 11). */
  articleLevels: {
    A: 'A تأصيلي رئيسي',
    B: 'B تخصصي',
    C: 'C فرعي',
    D: 'D مصطلحي ومرجعي',
  },
  /** The public article page (P2-10 renderer, P3-05 page). */
  article: {
    figure: (n: number) => `الشكل ${n}:`,
    table: (n: number) => `الجدول ${n}:`,
    source: 'المصدر:',
    footnote: (n: number) => `الهامش ${n}`,
    backToText: (n: number) => `العودة إلى موضع الهامش ${n} في النص`,
    backToCitation: 'العودة إلى موضع الاستشهاد بهذا المرجع في النص',
    /** `n` already in Arabic-Indic digits, as the link shows it. */
    backToCitationN: (n: string) => `العودة إلى الموضع ${n} من مواضع الاستشهاد بهذا المرجع`,
    /** The citation and note leaves (P3-09). */
    gloss: {
      reference: 'المرجع',
      note: (n: number) => `الهامش ${new Intl.NumberFormat('ar-u-nu-arab').format(n)}`,
      toReferences: 'في قائمة المراجع',
      toNotes: 'في الهوامش',
      copy: 'نسخ المرجع',
    },
    footnotes: 'الهوامش',
    /** Names an equation wide enough to scroll. */
    equation: 'معادلة',
    references: 'المراجع',
    archived: 'نسخة مؤرشفة',
    originalDead: '(الرابط الأصلي لا يعمل)',
    infobox: 'بطاقة تعريفية',
    summary: 'الموجز',
    contents: 'المحتويات',
    /** «كلمة واحدة»، «كلمتان»، «٣ كلمات»، «٤٥ كلمة» (Arabic plural rules). */
    words: (n: number) => {
      const digits = new Intl.NumberFormat('ar-u-nu-arab').format(n)
      switch (new Intl.PluralRules('ar').select(n)) {
        case 'one':
          return 'كلمة واحدة'
        case 'two':
          return 'كلمتان'
        case 'few':
          return `${digits} كلمات`
        default:
          return `${digits} كلمة`
      }
    },
    readingTime: (minutes: number) =>
      minutes <= 1
        ? 'دقيقة قراءة'
        : minutes === 2
          ? 'دقيقتا قراءة'
          : `${new Intl.NumberFormat('ar-u-nu-arab').format(minutes)} ${minutes <= 10 ? 'دقائق' : 'دقيقة'} قراءة`,
  },
  /** The article's own page (P3-05): breadcrumbs, byline cards, meta strip. */
  articlePage: {
    trail: 'موضع المقالة في التصنيف',
    byline: 'بقلم',
    and: '، ',
    aboutAuthor: (name: string) => `نبذة عن ${name}`,
    orcid: 'ORCID',
    code: 'الرمز',
    level: 'المستوى',
    version: 'الإصدار',
    versionLink: (v: string) => `الإصدار ${v} (رابط ثابت)`,
    published: 'نُشرت',
    reviewed: 'آخر مراجعة',
    review: 'المراجعة',
    reviewLevels: {
      external: 'تحكيم خارجي',
      specialist: 'مراجعة متخصصة',
      terminology: 'تدقيق مصطلحي مزدوج',
      editorial: 'مراجعة تحريرية',
      none: 'دون مراجعة مكتملة',
    },
    reviewDue: 'حان موعد مراجعتها الدورية',
    reading: 'القراءة',
  },
  /** What closes the article: its links, credits and disclosures, versions (P3-10). */
  articleApparatus: {
    links: 'صلات المقالة',
    relations: {
      broader: 'مقالات أعمّ',
      narrower: 'مقالات أخصّ',
      related: 'مقالات ذات صلة',
    },
    crossLinks: (type: string) => `صلات ${type} في الشجرة`,
    dossier: 'الملف البحثي',
    relatedDossiers: 'ملفات ذات صلة',
    terms: 'المصطلحات',
    credits: 'الإسهام والإفصاح',
    editor: 'المحرر العلمي',
    reviewers: 'المراجعة',
    reviewKinds: {
      editorial: 'تحرير علمي',
      internal: 'مراجعة داخلية',
      specialist: 'مراجعة متخصصة',
      external: 'تحكيم خارجي',
      terminology: 'تدقيق مصطلحي',
    },
    coi: 'تعارض المصالح',
    coiNone: 'لم يُعلن المؤلفون ولا المحرر ولا المراجعون عن تعارض في المصالح.',
    aiUse: 'استعمال الذكاء الاصطناعي',
    acknowledgements: 'شكر وتقدير',
    licence: 'الترخيص',
    licenceText: 'تُنشر المقالة بترخيص المشاع الإبداعي، النسبة والمشاركة بالمثل',
    feedback: 'ملاحظاتك',
    feedbackLink: 'أبلغ عن خطأ أو أرسل ملاحظة',
    feedbackSubject: (code: string) => `ملاحظة على المقالة ${code}`,
    versions: 'سجل الإصدارات',
    version: (v: string) => `الإصدار ${v}`,
    current: 'هذا الإصدار',
    changeKinds: {
      first: 'النشر الأول',
      minor: 'تصحيح طفيف',
      substantial: 'تصحيح جوهري',
      restore: 'إعادة نص سابق',
    },
    notice: 'إشعار تصحيح',
    noticeIn: (v: string, date: string) =>
      `صُحّحت هذه المقالة تصحيحًا جوهريًا في الإصدار ${v}، ${date}.`,
    restoredIn: (v: string, date: string) => `أُعيد في الإصدار ${v}، ${date}، نصٌّ سابق لهذه المقالة.`,
    noticeHistory: 'سجل الإصدارات',
  },
  /** The article's action bar and its leaves (P3-06). */
  articleActions: {
    label: 'أدوات المقالة',
    close: 'إغلاق',
    copy: 'نسخ',
    copied: 'تم النسخ',
    copyFailed: 'تعذّر النسخ. حدّد النص وانسخه يدويًا.',
    cite: 'استشهد',
    citeTitle: 'الاستشهاد بهذه المقالة',
    citeFormats: 'صيغة الاستشهاد',
    formats: {
      apa: 'APA 7',
      chicago: 'Chicago',
      mla: 'MLA',
      bibtex: 'BibTeX',
      ris: 'RIS',
    },
    houseStyle: 'أسلوب الموسوعة',
    citeVersion: (v: string) =>
      `يحيل الاستشهاد إلى الإصدار ${v} بنصه الثابت، فلا يتغير ما يشير إليه إذا حُدِّثت المقالة.`,
    share: 'شارك',
    linkCopied: 'تم نسخ رابط المقالة',
    display: 'العرض',
    displayTitle: 'خيارات العرض',
    textSize: 'حجم النص',
    textSizes: { normal: 'عادي', large: 'كبير', larger: 'أكبر', largest: 'الأكبر' },
    contrast: 'التباين',
    contrasts: { normal: 'عادي', more: 'عالٍ' },
    displayNote: 'يسري اختيارك على صفحات الموسوعة كلها، ويُحفظ في هذا المتصفح.',
    print: 'اطبع أو احفظ',
    printSource: 'من موسوعة مُواكب عربي العلمية',
    printVersion: (v: string) => `الإصدار ${v}`,
    printAddress: 'الرابط الثابت:',
    suggest: 'اقترح تعديلًا',
    suggestTitle: 'ملاحظة على المقالة',
    kindLegend: 'نوع الملاحظة',
    kinds: { suggestion: 'اقتراح تعديل', correction: 'بلاغ عن خطأ', complaint: 'شكوى' },
    /** What happens to each kind (Doc 2 §9.1, §14.2). */
    intro: {
      suggestion:
        'يصل اقتراحك إلى المحرر العلمي المسؤول عن هذا الفرع، ويراجعه قبل أي تعديل. لتقترح تعديلًا على عبارة بعينها، حدّدها في النص قبل فتح هذه النافذة.',
      correction:
        'يصل بلاغك إلى المحرر العلمي المسؤول عن هذا الفرع فيتحقق منه. يُصحَّح الخطأ الجوهري بإصدار جديد وإشعار ظاهر بسببه. حدّد العبارة الخاطئة في النص قبل فتح هذه النافذة إن أمكن.',
      complaint:
        'تصل الشكوى إلى المشرف العام وتُحفظ بسرية، وينظر فيها من لم يشارك في القرار المعترض عليه متى أمكن.',
    },
    quoted: 'النص المحدَّد',
    removeQuote: 'إزالة النص المحدَّد',
    name: 'الاسم',
    email: 'البريد الإلكتروني',
    emailHint: 'لنخبرك بما انتهت إليه ملاحظتك. لا يُنشر.',
    message: { suggestion: 'الاقتراح', correction: 'الخطأ وصوابه', complaint: 'الشكوى' },
    messageHint: {
      suggestion: 'ما الذي ينبغي تعديله، ولماذا؟ اذكر مصدرك إن وُجد.',
      correction: 'ما الخطأ، وما صوابه؟ اذكر مصدرك إن وُجد.',
      complaint: 'موضوع الشكوى وأسبابها، وما تطلبه.',
    },
    send: { suggestion: 'أرسل الاقتراح', correction: 'أرسل البلاغ', complaint: 'أرسل الشكوى' },
    sending: 'جارٍ الإرسال…',
    sent: 'وصلت ملاحظتك. شكرًا لك.',
    sendFailed: 'تعذّر الإرسال. حاول مرة أخرى بعد قليل.',
    limited: 'أُرسلت من هذا الاتصال ملاحظات كثيرة في وقت قصير. حاول مرة أخرى لاحقًا.',
    verify: 'التحقق من الإرسال',
    verifyPending: 'انتظر اكتمال التحقق أدناه، ثم أرسل.',
    verifyFailed: 'لم يكتمل التحقق. أعد المحاولة.',
    verifyUnavailable: 'تعذّر تحميل التحقق. تحقّق من اتصالك ثم أعد فتح النافذة.',
    allRequired: 'كل الحقول مطلوبة.',
    required: 'هذا الحقل مطلوب.',
    invalidEmail: 'اكتب بريدًا إلكترونيًا صحيحًا، مثل \u2066name@example.com\u2069.',
    tooLong: (max: string) => `النص أطول من ${max} حرف.`,
  },
  articleVersion: {
    pageTitle: (title: string, version: string) => `${title} — الإصدار ${version}`,
    version: (v: string) => `الإصدار ${v}`,
    publishedOn: (date: string) => `نُشر في ${date}`,
    current: 'الإصدار الحالي',
    earlier: 'إصدار سابق',
    goCurrent: (v: string) => `اقرأ الإصدار الحالي ${v}`,
    corrections: 'تصحيحات جوهرية بعد هذا الإصدار',
    correctionIn: (v: string) => `في الإصدار ${v}`,
  },
} as const
