/*
 * Tree v0.1 as the methodology defines it (docs/reference/classification-methodology.pdf):
 * the seven domains of Table 9 (§5), the fields of §6.1–6.7 (with MAK-TCE an L3 under
 * MAK-EEE), the §10.1 filled card for MAK-NUR, and the initial links of Table 13 (§8).
 * Every entry is "proposed" (مقترح للاعتماد); activation follows the §6 tables. Pure data,
 * so the unit tests can hold it to the tree rules before it reaches a database.
 */
import type { Activation, Level, LinkType, RelationType } from './rules'

export const V01_VERSION = '0.1'

export const V01_REASON = 'الإصدار 0.1 من منهجية التصنيف المعرفي وهندسة الشجرة'

export const V01_RELEASE_SUMMARY =
  'الإصدار التأسيسي للشجرة الموسوعية: سبعة مجالات عليا، وثلاثة وعشرون حقلاً وعلماً، وأربع عشرة علاقة معرفية أولية بين المداخل، وكلها مقترحة للاعتماد.'

const SOURCE = 'منهجية التصنيف المعرفي وهندسة الشجرة، الإصدار 0.1'

export type SeedNode = {
  code: string
  nameAr: string
  nameEn: string
  level: Level
  parent?: string
  parentRelationType?: RelationType
  activation: Activation
  synonymsAr?: string[]
  definition?: string
  definitionSource?: string
  scope?: string
  includes?: string[]
  excludes?: string[]
  justification?: string
}

export type SeedLink = { from: string; to: string; type: LinkType; note: string }

/**
 * Table 9 gives each domain its boundaries, not a definition, so they go to the scope. A
 * domain is active when at least one of its fields is.
 */
const domain = (
  code: string,
  nameAr: string,
  nameEn: string,
  scope: string,
  activation: Activation,
): SeedNode => ({ code, nameAr, nameEn, level: 'L1', activation, scope })

const field = (
  parent: string,
  code: string,
  nameAr: string,
  nameEn: string,
  activation: Activation,
  definition: string,
  card: Partial<SeedNode> = {},
): SeedNode => ({
  code,
  nameAr,
  nameEn,
  level: 'L2',
  parent,
  parentRelationType: 'genusSpecies',
  activation,
  definition,
  definitionSource: `${SOURCE}، الفصل 6`,
  ...card,
})

export const V01_NODES: readonly SeedNode[] = [
  // Table 9 (§5).
  domain(
    'MAK-NSC',
    'العلوم الرياضية والطبيعية',
    'Mathematical and Natural Sciences',
    'البنى الرياضية والظواهر الطبيعية وقوانينها. تُراجَع حدوده مع العلوم الحياتية.',
    'active',
  ),
  domain(
    'MAK-ENG',
    'العلوم الهندسية والتقنية',
    'Engineering and Technology',
    'العلوم الهندسية وتصميم الأنظمة والمنشآت والتقنيات وتطبيقاتها.',
    'active',
  ),
  domain(
    'MAK-CIS',
    'علوم الحوسبة والمعلومات',
    'Computing and Information Sciences',
    'الحوسبة والخوارزميات والبرمجيات والبيانات ونظم المعلومات؛ ويستوعب نظم المعلومات وعلوم البيانات مستقبلاً.',
    'active',
  ),
  domain(
    'MAK-HMS',
    'العلوم الصحية والطبية',
    'Health and Medical Sciences',
    'صحة الإنسان والوقاية والتشخيص والعلاج والرعاية الصحية.',
    'active',
  ),
  domain(
    'MAK-HSS',
    'العلوم الإنسانية والاجتماعية',
    'Human and Social Sciences',
    'الإنسان والمجتمع والسلوك والفكر والتاريخ والمؤسسات؛ وتُراجَع علاقته بعلوم اللغة والآداب.',
    'active',
  ),
  domain(
    'MAK-LAS',
    'علوم اللغة والآداب',
    'Language and Literary Studies',
    'اللغة نظاماً معرفياً، واللسانيات والأدب والنقد والبلاغة.',
    'active',
  ),
  domain(
    'MAK-ELS',
    'العلوم البيئية والحياتية',
    'Environmental and Life Sciences',
    'الكائنات الحية والنظم البيئية والتنوع الحيوي والعلوم الزراعية وما يتصل بها.',
    'listed',
  ),

  // §6.1
  field(
    'MAK-NSC',
    'MAK-MAT',
    'الرياضيات',
    'Mathematics',
    'active',
    'الحقل الذي يدرس البنى والكميات والأنماط والعلاقات المجردة بالاستدلال المنطقي.',
    { justification: 'يحتفظ باستقلاله التصنيفي ولا يُعدّ فرعاً من الحوسبة أو الهندسة.' },
  ),
  field(
    'MAK-NSC',
    'MAK-ENS',
    'علوم الطاقة',
    'Energy Sciences',
    'active',
    'الأسس الفيزيائية والكيميائية والحرارية والإلكترونية المرتبطة بالطاقة وتحولاتها.',
  ),

  // §6.2
  field(
    'MAK-ENG',
    'MAK-EEE',
    'الهندسة الكهربائية والإلكترونية',
    'Electrical and Electronic Engineering',
    'active',
    'الأنظمة الكهربائية والإلكترونية وتصميمها وتطبيقاتها.',
  ),
  field(
    'MAK-EEE',
    'MAK-TCE',
    'هندسة الاتصالات',
    'Telecommunications Engineering',
    'active',
    'الأنظمة والإشارات والإرسال والاستقبال والترددات والاتصالات اللاسلكية.',
    {
      level: 'L3',
      excludes: ['شبكات الحاسوب'],
      justification:
        'يتبع المدخل الهندسة الكهربائية والإلكترونية (MAK-EEE). وتُميَّز «هندسة الاتصالات» عن «شبكات الحاسوب»: فالأولى تعنى بالأنظمة والإشارات والإرسال والترددات، والثانية بالبنى والبروتوكولات والاتصال بين الأنظمة الحاسوبية. وهما مترابطان بعلاقة موضوعية وليسا تخصصاً واحداً. ولا يُستعمل «علم الاتصالات والشبكات» اسماً رئيساً لأنه يخلط بين هندسة الاتصالات وشبكات الحاسوب ونظريات الاتصال.',
    },
  ),
  field(
    'MAK-ENG',
    'MAK-ENE',
    'هندسة الطاقة',
    'Energy Engineering',
    'active',
    'تصميم أنظمة الطاقة وتحويلها وإنتاجها وتخزينها وكفاءتها.',
  ),

  // §6.3
  field(
    'MAK-CIS',
    'MAK-CSC',
    'علوم الحاسوب',
    'Computer Science',
    'active',
    'الأسس النظرية والتطبيقية للحوسبة، من الخوارزميات إلى النظم والبرمجيات.',
  ),
  field(
    'MAK-CIS',
    'MAK-DSI',
    'علوم البيانات والمعلومات',
    'Data and Information Sciences',
    'listed',
    'جمع البيانات وتنظيمها وتحليلها وإدارة المعلومات ونظمها.',
  ),

  // §6.4, with the §10.1 filled card for nursing.
  field(
    'MAK-HMS',
    'MAK-NUR',
    'علوم التمريض',
    'Nursing Sciences',
    'active',
    'حقل علمي ومهني يُعنى بدراسة الرعاية التمريضية وممارستها وتطويرها، وما يرتبط بها من معارف ومناهج ونظريات وتدخلات صحية.',
    {
      definitionSource: `${SOURCE}، الفصل 10.1`,
      scope: 'المعرفة النظرية والتطبيقية والبحثية في علوم التمريض.',
      includes: ['التمريض السريري', 'تمريض المجتمع', 'تعليم التمريض', 'إدارة التمريض'],
      excludes: ['الممارسة الطبية التشخيصية والعلاجية بوصفها اختصاصاً طبياً مستقلاً'],
      justification:
        'التمريض تخصص علمي ومهني مستقل له معارفه ومناهجه ونظرياته وممارساته البحثية، فيُعتمد «علوم التمريض» ولا يُدرج تحت «العلوم الطبية» حتى لا يُوحى بأنه فرع من الطب؛ والعلوم الطبية أوسع.',
    },
  ),
  field(
    'MAK-HMS',
    'MAK-MED',
    'العلوم الطبية',
    'Medical Sciences',
    'listed',
    'المعارف الطبية الأساسية والسريرية المتصلة بالصحة والمرض.',
  ),
  field(
    'MAK-HMS',
    'MAK-PUH',
    'الصحة العامة',
    'Public Health',
    'listed',
    'الوقاية وتعزيز الصحة وصحة السكان والنظم الصحية.',
  ),

  // §6.5
  field(
    'MAK-HSS',
    'MAK-CMS',
    'علوم الاتصال والإعلام',
    'Communication and Media Studies',
    'active',
    'دراسة الاتصال الإنساني والإعلامي ووسائله ومؤسساته وجمهوره وتأثيراته.',
    {
      justification:
        'حقل متعدد التخصصات له امتدادات إنسانية واجتماعية وتقنية، وموضعه هنا موضع أساسي لا يمنع تقاطعه مع العلوم التطبيقية.',
    },
  ),
  field(
    'MAK-HSS',
    'MAK-POS',
    'العلوم السياسية',
    'Political Science',
    'listed',
    'دراسة السلطة والدولة والنظم السياسية والسلوك السياسي.',
  ),
  field(
    'MAK-HSS',
    'MAK-INR',
    'العلاقات الدولية',
    'International Relations',
    'listed',
    'دراسة العلاقات بين الدول والفاعلين الدوليين والنظام الدولي.',
  ),
  field(
    'MAK-HSS',
    'MAK-SOC',
    'علم الاجتماع',
    'Sociology',
    'listed',
    'دراسة المجتمع وبناه ونظمه وعلاقاته وتحولاته.',
  ),
  field(
    'MAK-HSS',
    'MAK-PSY',
    'علم النفس',
    'Psychology',
    'listed',
    'الدراسة العلمية للسلوك والعمليات العقلية.',
  ),
  field(
    'MAK-HSS',
    'MAK-HIS',
    'التاريخ',
    'History',
    'listed',
    'دراسة الماضي الإنساني بمناهج التحقق والتفسير التاريخي.',
  ),
  field(
    'MAK-HSS',
    'MAK-RCS',
    'الدراسات الإقليمية والحضارية',
    'Regional and Civilizational Studies',
    'active',
    'دراسة الأقاليم والحضارات والمجتمعات من خلال تخصصات علمية متعددة.',
    {
      justification:
        'مفعّل عبر الوحدتين البحثيتين العابرتين للتخصصات: وحدة الدراسات الصينية (MAK-CSU) ووحدة الدراسات الإيرانية (MAK-IRU). ولا تُنشأ داخله فروع باسم الوحدتين؛ وتُصنَّف المواد بحسب موضعها العلمي الحقيقي (الفصل 7).',
    },
  ),

  // §6.6
  field(
    'MAK-LAS',
    'MAK-ALS',
    'علوم اللغة العربية',
    'Arabic Language Sciences',
    'active',
    'علوم العربية وفروعها بوصفها حقلاً معرفياً، لا اللغة مادة تعليمية فحسب.',
  ),
  field(
    'MAK-LAS',
    'MAK-LIN',
    'اللسانيات',
    'Linguistics',
    'listed',
    'الدراسة العلمية للغة الإنسانية وبنيتها واستعمالها.',
    {
      synonymsAr: ['الدراسات اللغوية'],
      includes: ['الدراسات اللغوية'],
      justification:
        'تُدمج «اللسانيات» و«الدراسات اللغوية» في مدخل واحد تفادياً للتكرار (قرار التوحيد ق-3).',
    },
  ),
  field(
    'MAK-LAS',
    'MAK-LIT',
    'الأدب والنقد',
    'Literature and Criticism',
    'listed',
    'دراسة النصوص الأدبية وتاريخها ونظرياتها ونقدها.',
    { justification: 'يُنشأ حقلاً مستقلاً ولا يُدمج قسراً في علوم اللغة العربية.' },
  ),

  // §6.7
  field(
    'MAK-ELS',
    'MAK-ENV',
    'العلوم البيئية',
    'Environmental Sciences',
    'listed',
    'دراسة البيئة ونظمها والتفاعل بين الإنسان والبيئة.',
  ),
  field(
    'MAK-ELS',
    'MAK-BIO',
    'العلوم البيولوجية',
    'Biological Sciences',
    'listed',
    'دراسة الكائنات الحية وبنيتها ووظائفها وتنوعها.',
  ),
  field(
    'MAK-ELS',
    'MAK-AGR',
    'العلوم الزراعية',
    'Agricultural Sciences',
    'listed',
    'دراسة الإنتاج الزراعي والنباتي والحيواني ونظمه.',
  ),
]

/** Table 13 (§8): the initial links between v0.1 entries, candidates for expert review. */
export const V01_LINKS: readonly SeedLink[] = [
  {
    from: 'MAK-MAT',
    to: 'MAK-CSC',
    type: 'foundational',
    note: 'الرياضيات أساس للحوسبة، لكنها لا تُعد فرعاً منها',
  },
  {
    from: 'MAK-MAT',
    to: 'MAK-ENS',
    type: 'foundational',
    note: 'النمذجة الرياضية للظواهر الطاقية',
  },
  {
    from: 'MAK-ENS',
    to: 'MAK-ENE',
    type: 'foundational',
    note: 'الأسس العلمية للطاقة في التطبيق الهندسي',
  },
  {
    from: 'MAK-ENE',
    to: 'MAK-ENS',
    type: 'thematic',
    note: 'قد تتداخل بعض الموضوعات، فتعالج بعلاقة متبادلة بدل دمج المدخلين',
  },
  {
    from: 'MAK-TCE',
    to: 'MAK-CSC',
    type: 'thematic',
    note: 'ترابط هندسة الاتصالات بالشبكات الحاسوبية',
  },
  {
    from: 'MAK-CSC',
    to: 'MAK-NUR',
    type: 'applied',
    note: 'تطبيقات الحوسبة في الرعاية التمريضية',
  },
  { from: 'MAK-CSC', to: 'MAK-MED', type: 'applied', note: 'تطبيقات الحوسبة في الطب' },
  { from: 'MAK-CSC', to: 'MAK-CMS', type: 'applied', note: 'الحوسبة والإعلام الرقمي' },
  { from: 'MAK-CMS', to: 'MAK-POS', type: 'thematic', note: 'الاتصال السياسي' },
  { from: 'MAK-CMS', to: 'MAK-SOC', type: 'thematic', note: 'الاتصال الجماهيري والمجتمع' },
  { from: 'MAK-ALS', to: 'MAK-LIN', type: 'thematic', note: 'اللسانيات العربية بين العلمين' },
  { from: 'MAK-ALS', to: 'MAK-LIT', type: 'thematic', note: 'البلاغة والنقد' },
  {
    from: 'MAK-RCS',
    to: 'MAK-HIS',
    type: 'thematic',
    note: 'البعد التاريخي للدراسات الإقليمية',
  },
  { from: 'MAK-RCS', to: 'MAK-INR', type: 'thematic', note: 'البعد الدولي للدراسات الإقليمية' },
]

export const V01_CODES: ReadonlySet<string> = new Set(V01_NODES.map((n) => n.code))
