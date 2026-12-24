'use client'

import { ErrorView } from '@/components/site/ErrorView'

import './(frontend)/styles.css'

/**
 * The last resort (P3-19): the root layout itself failed, so this renders its own document
 * without the header and footer. The theme follows the reader's system setting (the saved
 * choice is applied by the layout's script, which didn't run).
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="ar" dir="rtl">
      <body className="bg-paper text-ink antialiased">
        <main id="main">
          <ErrorView error={error} retry={retry} />
        </main>
      </body>
    </html>
  )
}
