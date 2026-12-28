/**
 * Structured data for search engines (P5-01): one `<script type="application/ld+json">`,
 * escaped so no value can close the script element.
 */
export function JsonLd({ data }: { data: object | object[] }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  )
}
