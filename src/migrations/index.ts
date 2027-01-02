import * as migration_20261201_153452_initial from './20261201_153452_initial';
import * as migration_20261202_174721_p1_02_user_roles from './20261202_174721_p1_02_user_roles';
import * as migration_20261202_194239_p1_03_admin_2fa from './20261202_194239_p1_03_admin_2fa';
import * as migration_20261202_203608_p1_05_classification_nodes from './20261202_203608_p1_05_classification_nodes';
import * as migration_20261203_102911_p1_06_node_relations from './20261203_102911_p1_06_node_relations';
import * as migration_20261203_181452_p1_07_changelog_releases from './20261203_181452_p1_07_changelog_releases';
import * as migration_20261203_194501_p1_09_authors from './20261203_194501_p1_09_authors';
import * as migration_20261203_222146_p1_10_media from './20261203_222146_p1_10_media';
import * as migration_20261203_231554_p1_11_references from './20261203_231554_p1_11_references';
import * as migration_20261204_153703_p1_12_articles from './20261204_153703_p1_12_articles';
import * as migration_20261204_230526_p1_13_article_access from './20261204_230526_p1_13_article_access';
import * as migration_20261204_231406_p1_13_last_edited_by from './20261204_231406_p1_13_last_edited_by';
import * as migration_20261204_232441_p1_14_redirects from './20261204_232441_p1_14_redirects';
import * as migration_20261205_000024_p1_16_audit_log from './20261205_000024_p1_16_audit_log';
import * as migration_20261205_004856_p1_17_site_pages from './20261205_004856_p1_17_site_pages';
import * as migration_20261205_192034_p2_04_figure_media from './20261205_192034_p2_04_figure_media';
import * as migration_20261205_231625_p2_08_infobox_templates from './20261205_231625_p2_08_infobox_templates';
import * as migration_20261206_165755_p2_09_references_import from './20261206_165755_p2_09_references_import';
import * as migration_20261206_191228_p2_11_revision_requests from './20261206_191228_p2_11_revision_requests';
import * as migration_20261207_004057_p2_14_node_proposals from './20261207_004057_p2_14_node_proposals';
import * as migration_20261208_212414_p2_17_editorial_standards from './20261208_212414_p2_17_editorial_standards';
import * as migration_20261208_221223_p2_18_editorial_stage from './20261208_221223_p2_18_editorial_stage';
import * as migration_20261209_221916_p2_19_versions from './20261209_221916_p2_19_versions';
import * as migration_20261210_213623_p2_20_withdrawal from './20261210_213623_p2_20_withdrawal';
import * as migration_20261211_130316_p2_21_quality_checklist from './20261211_130316_p2_21_quality_checklist';
import * as migration_20261211_162720_p2_22_credits_disclosures from './20261211_162720_p2_22_credits_disclosures';
import * as migration_20261211_225502_p2_23_review_reports from './20261211_225502_p2_23_review_reports';
import * as migration_20261212_012827_p2_24_article_relations from './20261212_012827_p2_24_article_relations';
import * as migration_20261212_234430_p2_25_decision_log from './20261212_234430_p2_25_decision_log';
import * as migration_20261213_052005_p2_26_term_base from './20261213_052005_p2_26_term_base';
import * as migration_20261213_184512_p2_27_dossiers from './20261213_184512_p2_27_dossiers';
import * as migration_20261221_170955_p3_17_theoretical_framework from './20261221_170955_p3_17_theoretical_framework';
import * as migration_20261226_164009_p4_01_feedback from './20261226_164009_p4_01_feedback';
import * as migration_20261226_223058_p4_02_feedback_inbox from './20261226_223058_p4_02_feedback_inbox';
import * as migration_20261227_233806_p4_03_contact_messages from './20261227_233806_p4_03_contact_messages';
import * as migration_20261228_092029_p4_05_newsletter from './20261228_092029_p4_05_newsletter';
import * as migration_20261230_234942_p5_07a_quality_audit from './20261230_234942_p5_07a_quality_audit';
import * as migration_20270102_163714_p6_08_home_title from './20270102_163714_p6_08_home_title';

export const migrations = [
  {
    up: migration_20261201_153452_initial.up,
    down: migration_20261201_153452_initial.down,
    name: '20261201_153452_initial',
  },
  {
    up: migration_20261202_174721_p1_02_user_roles.up,
    down: migration_20261202_174721_p1_02_user_roles.down,
    name: '20261202_174721_p1_02_user_roles',
  },
  {
    up: migration_20261202_194239_p1_03_admin_2fa.up,
    down: migration_20261202_194239_p1_03_admin_2fa.down,
    name: '20261202_194239_p1_03_admin_2fa',
  },
  {
    up: migration_20261202_203608_p1_05_classification_nodes.up,
    down: migration_20261202_203608_p1_05_classification_nodes.down,
    name: '20261202_203608_p1_05_classification_nodes',
  },
  {
    up: migration_20261203_102911_p1_06_node_relations.up,
    down: migration_20261203_102911_p1_06_node_relations.down,
    name: '20261203_102911_p1_06_node_relations',
  },
  {
    up: migration_20261203_181452_p1_07_changelog_releases.up,
    down: migration_20261203_181452_p1_07_changelog_releases.down,
    name: '20261203_181452_p1_07_changelog_releases',
  },
  {
    up: migration_20261203_194501_p1_09_authors.up,
    down: migration_20261203_194501_p1_09_authors.down,
    name: '20261203_194501_p1_09_authors',
  },
  {
    up: migration_20261203_222146_p1_10_media.up,
    down: migration_20261203_222146_p1_10_media.down,
    name: '20261203_222146_p1_10_media',
  },
  {
    up: migration_20261203_231554_p1_11_references.up,
    down: migration_20261203_231554_p1_11_references.down,
    name: '20261203_231554_p1_11_references',
  },
  {
    up: migration_20261204_153703_p1_12_articles.up,
    down: migration_20261204_153703_p1_12_articles.down,
    name: '20261204_153703_p1_12_articles',
  },
  {
    up: migration_20261204_230526_p1_13_article_access.up,
    down: migration_20261204_230526_p1_13_article_access.down,
    name: '20261204_230526_p1_13_article_access',
  },
  {
    up: migration_20261204_231406_p1_13_last_edited_by.up,
    down: migration_20261204_231406_p1_13_last_edited_by.down,
    name: '20261204_231406_p1_13_last_edited_by',
  },
  {
    up: migration_20261204_232441_p1_14_redirects.up,
    down: migration_20261204_232441_p1_14_redirects.down,
    name: '20261204_232441_p1_14_redirects',
  },
  {
    up: migration_20261205_000024_p1_16_audit_log.up,
    down: migration_20261205_000024_p1_16_audit_log.down,
    name: '20261205_000024_p1_16_audit_log',
  },
  {
    up: migration_20261205_004856_p1_17_site_pages.up,
    down: migration_20261205_004856_p1_17_site_pages.down,
    name: '20261205_004856_p1_17_site_pages',
  },
  {
    up: migration_20261205_192034_p2_04_figure_media.up,
    down: migration_20261205_192034_p2_04_figure_media.down,
    name: '20261205_192034_p2_04_figure_media',
  },
  {
    up: migration_20261205_231625_p2_08_infobox_templates.up,
    down: migration_20261205_231625_p2_08_infobox_templates.down,
    name: '20261205_231625_p2_08_infobox_templates',
  },
  {
    up: migration_20261206_165755_p2_09_references_import.up,
    down: migration_20261206_165755_p2_09_references_import.down,
    name: '20261206_165755_p2_09_references_import',
  },
  {
    up: migration_20261206_191228_p2_11_revision_requests.up,
    down: migration_20261206_191228_p2_11_revision_requests.down,
    name: '20261206_191228_p2_11_revision_requests',
  },
  {
    up: migration_20261207_004057_p2_14_node_proposals.up,
    down: migration_20261207_004057_p2_14_node_proposals.down,
    name: '20261207_004057_p2_14_node_proposals',
  },
  {
    up: migration_20261208_212414_p2_17_editorial_standards.up,
    down: migration_20261208_212414_p2_17_editorial_standards.down,
    name: '20261208_212414_p2_17_editorial_standards',
  },
  {
    up: migration_20261208_221223_p2_18_editorial_stage.up,
    down: migration_20261208_221223_p2_18_editorial_stage.down,
    name: '20261208_221223_p2_18_editorial_stage',
  },
  {
    up: migration_20261209_221916_p2_19_versions.up,
    down: migration_20261209_221916_p2_19_versions.down,
    name: '20261209_221916_p2_19_versions',
  },
  {
    up: migration_20261210_213623_p2_20_withdrawal.up,
    down: migration_20261210_213623_p2_20_withdrawal.down,
    name: '20261210_213623_p2_20_withdrawal',
  },
  {
    up: migration_20261211_130316_p2_21_quality_checklist.up,
    down: migration_20261211_130316_p2_21_quality_checklist.down,
    name: '20261211_130316_p2_21_quality_checklist',
  },
  {
    up: migration_20261211_162720_p2_22_credits_disclosures.up,
    down: migration_20261211_162720_p2_22_credits_disclosures.down,
    name: '20261211_162720_p2_22_credits_disclosures',
  },
  {
    up: migration_20261211_225502_p2_23_review_reports.up,
    down: migration_20261211_225502_p2_23_review_reports.down,
    name: '20261211_225502_p2_23_review_reports',
  },
  {
    up: migration_20261212_012827_p2_24_article_relations.up,
    down: migration_20261212_012827_p2_24_article_relations.down,
    name: '20261212_012827_p2_24_article_relations',
  },
  {
    up: migration_20261212_234430_p2_25_decision_log.up,
    down: migration_20261212_234430_p2_25_decision_log.down,
    name: '20261212_234430_p2_25_decision_log',
  },
  {
    up: migration_20261213_052005_p2_26_term_base.up,
    down: migration_20261213_052005_p2_26_term_base.down,
    name: '20261213_052005_p2_26_term_base',
  },
  {
    up: migration_20261213_184512_p2_27_dossiers.up,
    down: migration_20261213_184512_p2_27_dossiers.down,
    name: '20261213_184512_p2_27_dossiers',
  },
  {
    up: migration_20261221_170955_p3_17_theoretical_framework.up,
    down: migration_20261221_170955_p3_17_theoretical_framework.down,
    name: '20261221_170955_p3_17_theoretical_framework',
  },
  {
    up: migration_20261226_164009_p4_01_feedback.up,
    down: migration_20261226_164009_p4_01_feedback.down,
    name: '20261226_164009_p4_01_feedback',
  },
  {
    up: migration_20261226_223058_p4_02_feedback_inbox.up,
    down: migration_20261226_223058_p4_02_feedback_inbox.down,
    name: '20261226_223058_p4_02_feedback_inbox',
  },
  {
    up: migration_20261227_233806_p4_03_contact_messages.up,
    down: migration_20261227_233806_p4_03_contact_messages.down,
    name: '20261227_233806_p4_03_contact_messages',
  },
  {
    up: migration_20261228_092029_p4_05_newsletter.up,
    down: migration_20261228_092029_p4_05_newsletter.down,
    name: '20261228_092029_p4_05_newsletter',
  },
  {
    up: migration_20261230_234942_p5_07a_quality_audit.up,
    down: migration_20261230_234942_p5_07a_quality_audit.down,
    name: '20261230_234942_p5_07a_quality_audit',
  },
  {
    up: migration_20270102_163714_p6_08_home_title.up,
    down: migration_20270102_163714_p6_08_home_title.down,
    name: '20270102_163714_p6_08_home_title'
  },
];
