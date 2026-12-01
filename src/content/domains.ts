/**
 * Level-1 domains of classification tree v0.1
 * (docs/reference/classification-methodology.pdf, §6). Static until the
 * ClassificationNodes collection lands (P1); codes are immutable.
 */
export const domains = [
  { code: 'MAK-NSC', name: 'العلوم الرياضية والطبيعية' },
  { code: 'MAK-ENG', name: 'العلوم الهندسية والتقنية' },
  { code: 'MAK-CIS', name: 'علوم الحوسبة والمعلومات' },
  { code: 'MAK-HMS', name: 'العلوم الصحية والطبية' },
  { code: 'MAK-HSS', name: 'العلوم الإنسانية والاجتماعية' },
  { code: 'MAK-LAS', name: 'علوم اللغة والآداب' },
  { code: 'MAK-ELS', name: 'العلوم البيئية والحياتية' },
] as const
