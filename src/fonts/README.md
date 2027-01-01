# Fonts

Amiri (text) and Noto Sans Arabic (labels), served from `public/fonts` and declared in
`fonts.css`. Both are under the SIL Open Font License 1.1 (`public/fonts/OFL.txt`).

Each face is cut by character range, and a browser fetches only the files a page needs:

| File                               | Holds                                            | Fetched             |
| ---------------------------------- | ------------------------------------------------ | ------------------- |
| `amiri-400`, `noto-sans-arabic`    | the Arabic block (U+0600–06FF) and the space     | always, preloaded   |
| `amiri-700`                        | the same, bold                                   | with a bold heading |
| `*-latin*`                         | Latin letters, digits, punctuation               | where a page has it |
| `*-more*`, `*-math*`, `*-symbols*` | presentation forms, other Arabic blocks, symbols | rarely              |

The Arabic block is never cut further: a letter or a mark taken from another file does not join
its neighbours.

## Alexandria and IBM Plex Sans Arabic (P6-08)

The Gates identity's faces: Alexandria (variable) for headings and IBM Plex Sans Arabic (400 and 600) for everything else. The admin uses them; the public site moves to them page by page. The
files are Fontsource's own cuts, unchanged (`@fontsource-variable/alexandria` 6.0.3,
`@fontsource/ibm-plex-sans-arabic` 6.0.1), with the character ranges those packages declare.

## Making the Amiri and Noto files

The sources are Google Fonts' own files (Amiri 1.002, Noto Sans Arabic 2.012). With fonttools
and brotli installed, for each file and its `unicode-range` in `fonts.css`:

```sh
# Noto only: keep the weights the design uses.
fonttools varLib.instancer source.woff2 wght=400:700 -o source.ttf
pyftsubset source.ttf --unicodes="U+20,U+A0,U+600-6FF,…" --layout-features='*' \
  --flavor=woff2 --output-file=public/fonts/<name>.v2.woff2
```

Browsers keep a font file for a year (`next.config.ts`), so a changed file takes a new version in
its name, in `fonts.css` and `preload.ts` too.
