import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

type Kind = 'text' | 'list' | 'year' | 'authority' | 'node' | 'formula'
type Row = {
  key: string
  label: string
  kind: Kind
  authority?: 'mesh' | 'wikidata' | 'chebi' | 'pubchem' | 'ncbiTaxon' | 'gbif'
  required?: boolean
  hint?: string
}
const wikidata: Row = { key: 'wikidata', label: 'معرّف Wikidata', kind: 'authority', authority: 'wikidata' }

const STARTER_TEMPLATES: { name: string; description: string; fields: Row[] }[] = [
  {
    name: 'مفهوم علمي',
    description: 'مفهوم أو مصطلح علمي: حقله، وما هو أعم منه وأدق، ومن صاغه، وتطبيقاته.',
    fields: [
      { key: 'field', label: 'المجال العلمي', kind: 'node' },
      { key: 'broader', label: 'المفهوم الأعم', kind: 'text' },
      { key: 'narrower', label: 'مفاهيم أدق', kind: 'list' },
      { key: 'coinedBy', label: 'صاحب المصطلح', kind: 'text' },
      { key: 'coinedIn', label: 'سنة ظهوره', kind: 'year' },
      { key: 'mesh', label: 'معرّف MeSH', kind: 'authority', authority: 'mesh' },
      wikidata,
      { key: 'applications', label: 'التطبيقات', kind: 'list' },
    ],
  },
  {
    name: 'كائن حي',
    description: 'نوع أو مجموعة من الكائنات الحية: اسمه العلمي وموضعه في التصنيف الحيوي وموطنه.',
    fields: [
      {
        key: 'scientificName',
        label: 'الاسم العلمي',
        kind: 'text',
        required: true,
        hint: 'بالحروف اللاتينية كما في المراجع، مثل Phoenix dactylifera.',
      },
      { key: 'rank', label: 'المرتبة التصنيفية', kind: 'text' },
      { key: 'family', label: 'الفصيلة', kind: 'text' },
      { key: 'describedBy', label: 'أول من وصفه', kind: 'text' },
      { key: 'describedIn', label: 'سنة الوصف', kind: 'year' },
      { key: 'habitat', label: 'الموطن', kind: 'list' },
      { key: 'ncbiTaxon', label: 'معرّف NCBI Taxonomy', kind: 'authority', authority: 'ncbiTaxon' },
      { key: 'gbif', label: 'معرّف GBIF', kind: 'authority', authority: 'gbif' },
      wikidata,
    ],
  },
  {
    name: 'مركّب كيميائي',
    description: 'مادة كيميائية: صيغتها واسمها النظامي وخصائصها ومعرّفاتها في قواعد البيانات.',
    fields: [
      { key: 'formula', label: 'الصيغة الكيميائية', kind: 'formula', required: true },
      { key: 'iupacName', label: 'الاسم النظامي (IUPAC)', kind: 'text' },
      { key: 'molarMass', label: 'الكتلة المولية', kind: 'text', hint: 'مع الوحدة، مثل 18.015 g/mol.' },
      { key: 'discoveredBy', label: 'مكتشفه', kind: 'text' },
      { key: 'discoveredIn', label: 'سنة الاكتشاف', kind: 'year' },
      { key: 'pubchem', label: 'معرّف PubChem', kind: 'authority', authority: 'pubchem' },
      { key: 'chebi', label: 'معرّف ChEBI', kind: 'authority', authority: 'chebi' },
      { key: 'uses', label: 'الاستعمالات', kind: 'list' },
    ],
  },
  {
    name: 'مرض أو حالة صحية',
    description: 'مرض أو حالة صحية: تخصصه وأسبابه وأعراضه وعلاجه.',
    fields: [
      { key: 'specialty', label: 'التخصص الطبي', kind: 'node' },
      { key: 'causes', label: 'الأسباب', kind: 'list' },
      { key: 'symptoms', label: 'الأعراض', kind: 'list' },
      { key: 'treatment', label: 'العلاج', kind: 'list' },
      { key: 'mesh', label: 'معرّف MeSH', kind: 'authority', authority: 'mesh' },
      wikidata,
    ],
  },
  {
    name: 'عالِم أو شخصية علمية',
    description: 'شخص أسهم في العلم: حقله وسنوات حياته وأبرز إسهاماته.',
    fields: [
      { key: 'field', label: 'المجال العلمي', kind: 'node' },
      { key: 'born', label: 'سنة الميلاد', kind: 'year' },
      { key: 'died', label: 'سنة الوفاة', kind: 'year' },
      { key: 'knownFor', label: 'أبرز إسهاماته', kind: 'list' },
      wikidata,
    ],
  },
]

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_infobox_templates_fields_kind" AS ENUM('text', 'list', 'year', 'authority', 'node', 'formula');
  CREATE TYPE "public"."enum_infobox_templates_fields_authority" AS ENUM('mesh', 'wikidata', 'chebi', 'pubchem', 'ncbiTaxon', 'gbif', 'lcsh');
  CREATE TABLE "infobox_templates_fields" (
  	"_order" integer NOT NULL,
  	"_parent_id" integer NOT NULL,
  	"id" varchar PRIMARY KEY NOT NULL,
  	"label" varchar NOT NULL,
  	"key" varchar NOT NULL,
  	"kind" "enum_infobox_templates_fields_kind" DEFAULT 'text' NOT NULL,
  	"authority" "enum_infobox_templates_fields_authority",
  	"required" boolean DEFAULT false,
  	"hint" varchar
  );
  
  CREATE TABLE "infobox_templates" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"description" varchar,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  DELETE FROM "articles_infobox";
  ALTER TABLE "articles_infobox" ADD COLUMN "key" varchar;
  ALTER TABLE "articles" ADD COLUMN "infobox_template_id" integer;
  ALTER TABLE "_articles_v_version_infobox" ADD COLUMN "key" varchar;
  ALTER TABLE "_articles_v" ADD COLUMN "version_infobox_template_id" integer;
  ALTER TABLE "classification_nodes" ADD COLUMN "infobox_template_id" integer;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "infobox_templates_id" integer;
  ALTER TABLE "infobox_templates_fields" ADD CONSTRAINT "infobox_templates_fields_parent_id_fk" FOREIGN KEY ("_parent_id") REFERENCES "public"."infobox_templates"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "infobox_templates_fields_order_idx" ON "infobox_templates_fields" USING btree ("_order");
  CREATE INDEX "infobox_templates_fields_parent_id_idx" ON "infobox_templates_fields" USING btree ("_parent_id");
  CREATE UNIQUE INDEX "infobox_templates_name_idx" ON "infobox_templates" USING btree ("name");
  CREATE INDEX "infobox_templates_updated_at_idx" ON "infobox_templates" USING btree ("updated_at");
  CREATE INDEX "infobox_templates_created_at_idx" ON "infobox_templates" USING btree ("created_at");
  ALTER TABLE "articles" ADD CONSTRAINT "articles_infobox_template_id_infobox_templates_id_fk" FOREIGN KEY ("infobox_template_id") REFERENCES "public"."infobox_templates"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "_articles_v" ADD CONSTRAINT "_articles_v_version_infobox_template_id_infobox_templates_id_fk" FOREIGN KEY ("version_infobox_template_id") REFERENCES "public"."infobox_templates"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "classification_nodes" ADD CONSTRAINT "classification_nodes_infobox_template_id_infobox_te_b7997f80_fk" FOREIGN KEY ("infobox_template_id") REFERENCES "public"."infobox_templates"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_infobox_templates_fk" FOREIGN KEY ("infobox_templates_id") REFERENCES "public"."infobox_templates"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "articles_infobox_template_idx" ON "articles" USING btree ("infobox_template_id");
  CREATE INDEX "_articles_v_version_version_infobox_template_idx" ON "_articles_v" USING btree ("version_infobox_template_id");
  CREATE INDEX "classification_nodes_infobox_template_idx" ON "classification_nodes" USING btree ("infobox_template_id");
  CREATE INDEX "payload_locked_documents_rels_infobox_templates_id_idx" ON "payload_locked_documents_rels" USING btree ("infobox_templates_id");
  ALTER TABLE "articles_infobox" DROP COLUMN "label";
  ALTER TABLE "_articles_v_version_infobox" DROP COLUMN "label";`)
  // Starter templates (P2-08), for the Super Admin to adjust. Inline, so later changes to the
  // app's code never change what this migration wrote.
  for (const template of STARTER_TEMPLATES) {
    await payload.create({ collection: 'infobox-templates', data: template, req })
  }
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "infobox_templates_fields" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "infobox_templates" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "infobox_templates_fields" CASCADE;
  DROP TABLE "infobox_templates" CASCADE;
  ALTER TABLE "articles" DROP CONSTRAINT IF EXISTS "articles_infobox_template_id_infobox_templates_id_fk";
  
  ALTER TABLE "_articles_v" DROP CONSTRAINT IF EXISTS "_articles_v_version_infobox_template_id_infobox_templates_id_fk";
  
  ALTER TABLE "classification_nodes" DROP CONSTRAINT IF EXISTS "classification_nodes_infobox_template_id_infobox_te_b7997f80_fk";
  
  ALTER TABLE "payload_locked_documents_rels" DROP CONSTRAINT IF EXISTS "payload_locked_documents_rels_infobox_templates_fk";
  
  DROP INDEX IF EXISTS "articles_infobox_template_idx";
  DROP INDEX IF EXISTS "_articles_v_version_version_infobox_template_idx";
  DROP INDEX IF EXISTS "classification_nodes_infobox_template_idx";
  DROP INDEX IF EXISTS "payload_locked_documents_rels_infobox_templates_id_idx";
  ALTER TABLE "articles_infobox" ADD COLUMN "label" varchar;
  ALTER TABLE "_articles_v_version_infobox" ADD COLUMN "label" varchar;
  ALTER TABLE "articles_infobox" DROP COLUMN "key";
  ALTER TABLE "articles" DROP COLUMN "infobox_template_id";
  ALTER TABLE "_articles_v_version_infobox" DROP COLUMN "key";
  ALTER TABLE "_articles_v" DROP COLUMN "version_infobox_template_id";
  ALTER TABLE "classification_nodes" DROP COLUMN "infobox_template_id";
  ALTER TABLE "payload_locked_documents_rels" DROP COLUMN "infobox_templates_id";
  DROP TYPE "public"."enum_infobox_templates_fields_kind";
  DROP TYPE "public"."enum_infobox_templates_fields_authority";`)
}
