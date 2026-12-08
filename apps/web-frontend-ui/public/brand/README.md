# Ragson brand assets

The brand is one violet bowler hat and the word `ragson` in Poppins SemiBold (600, tracking -0.02em). The app serves this folder at `/brand/...`. Every wordmark is drawn as outlines, so no file needs the Poppins font.

## Rules

- **Lockup.** The brim stands on the baseline of the word. The hat is two x-heights tall. The gap between the hat and the word is half an x-height.
- **One hat in the logo.** Two hats appear only in the files in `motion/`, as two clean solid silhouettes (violet is contender A, white is contender B).
- **Colours.** Signal Violet `#b6abff` and white on dark grounds; Deep Violet `#4b3fb0` and Obsidian `#0e0f11` on light grounds; Obsidian alone on violet. Never Live Wire, Circuit Teal or Signal Coral in the brand.
- **Clear space.** Keep a free space around a logo equal to the height of the brim.
- **Do not** rotate, stretch, outline or recolour the hat, add a second hat to a static logo, or set the word in another font.

## Files

| Folder | File | Use |
|---|---|---|
| `logo/` | `ragson-logo-horizontal-{on-dark,on-light,on-violet,white,black,current-color}.svg` | The full-width logo: headers, the sign-in screen, docs. PNG at 1200 px wide for the first four colours |
| `logo/` | `ragson-logo-stacked-{on-dark,on-light,on-violet,white,black}.svg` | The hat above the word, for narrow spaces. PNG at 800 px wide |
| `logo/` | `ragson-logo-square-{dark,light,violet}.svg` | The stacked logo on a square ground: avatars, profile images. PNG at 400 and 1024 px |
| `logo/` | `ragson-mark{,-on-light,-white,-black,-current-color}.svg` | The hat alone. `current-color` takes the colour of the text around it. PNG at 512 px for violet, on-light and white |
| `logo/` | `ragson-mark-simple.svg` | The hat without the band line, for sizes under 24 px |
| `logo/` | `ragson-wordmark-{white,black,current-color}.svg` | The word alone, where the hat is already on screen |
| `icons/` | `favicon.svg` | The favicon. It is Deep Violet on a light browser theme and violet on a dark one |
| `icons/` | `favicon.ico`, `favicon-{16,32,48}.png` | The favicon for browsers that do not read SVG: the simple hat on an Obsidian tile |
| `icons/` | `apple-touch-icon.png` (180 px) | iOS home screen |
| `icons/` | `icon-{192,512}.png`, `icon-maskable-512.png` | The web manifest. The maskable icon keeps the hat inside the safe zone |
| `icons/` | `app-icon{,-violet,-light}.svg` | App icons on a rounded tile, for desktop apps and store listings |
| `social/` | `og-image.png` (1200 x 630), `og-image.svg` | The link preview (Open Graph and Twitter card) |
| `social/` | `avatar-400.png` | Profile images on other sites |
| `markers/` | `contender-{a,b}{,-on-light}.svg` | One hat per contender, for legends and tables: violet is A, white is B |
| `motion/` | `loader-{merge,duel,swap,fill,trace,pulse}.svg` | Animated loaders with two hats. They stop when the system asks for reduced motion |
| `patterns/` | `pattern-hats.svg` | A faint 240 x 200 tile for backgrounds |
| | `site.webmanifest` | The web app manifest, linked from `index.html` |

## Loaders

| File | Motion | Use |
|---|---|---|
| `loader-merge.svg` | The two hats meet, become one and part | Experiment runs, app start |
| `loader-duel.svg` | The hats hop in turn | Judging answers, comparing contenders |
| `loader-swap.svg` | The hats change places | Re-score and re-rank |
| `loader-fill.svg` | Two grey hats fill with colour from the brim | Long work, such as an index build |
| `loader-trace.svg` | A violet line runs around one grey hat | Inline: buttons and table rows |
| `loader-pulse.svg` | The two hats move apart and back | Small slots |

The app plays them through `shared/ui/Loader` (and above `shared/ui/ProgressBar`) in every loading state; `DESIGN.md` section 7, "Loading", says which one goes where.

## Notes

- `og:image` in `index.html` is a path. Sites that read link previews need a full URL, so set the origin when the app has a public address.
- `apps/web-frontend-ui/public/favicon.ico` is a copy of `icons/favicon.ico`, because browsers ask for `/favicon.ico` without a link.
