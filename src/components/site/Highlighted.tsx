import { highlight } from '@/search/highlight'

/**
 * Text with the reader's words marked (P3-13): bold in the text's own colour, never a fill
 * (the Rubric-Only Rule). Shared by the results and the masthead's suggestions.
 */
export function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {highlight(text, terms).map((segment, i) =>
        segment.hit ? (
          <mark key={i} className="bg-transparent font-bold text-inherit">
            {segment.text}
          </mark>
        ) : (
          segment.text
        ),
      )}
    </>
  )
}
