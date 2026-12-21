Build a one-page landing site for `temporary` in `site/`: a static `index.html` with one CSS file and as little JavaScript as possible. No framework and no build step. It must look good on a phone, because the demo video shows it on one.

## The story
Everyone has seen a shop door with a sign saying "Back in 5 minutes", faded by years of sun. Code is full of the same signs: "temporary workaround, remove this once the bug is fixed". The bug gets fixed. The sign stays. Temporary reads those signs every night, checks whether the bug was really fixed, tests removing the workaround, and in the morning tells you which ones can go.

The feeling we want is a small smile of recognition, then "oh, my code has these too".

## Design rules
- Light theme, warm off-white background, near-black text, one accent colour taken from the faded sign (sun-bleached red or orange). Define colours, spacing and radii as CSS variables in one place and use only those.
- Font: Inter, or the system font stack (-apple-system, BlinkMacSystemFont, "Segoe UI"). Large, confident headings, short lines.
- Hand-made over machine-perfect: the sign is an inline SVG with slightly uneven lines, a string it hangs from, and faded, uneven paint.
- Do NOT use: sticky notes or paper notes of any kind, cards in a grid, terminals, code-editor windows, charts, graphs, circuit lines or glowing gradients.
- No exclamation marks, no hype words (powerful, seamless, revolutionary, supercharge, robust). Plain, short, a little dry. Never use an em dash.
- Respect `prefers-reduced-motion`. Keep motion small: at most the sign swinging gently once on load.

## Sections, in order
1. **Hero.** The faded "Back in 5 minutes" sign hanging on a door, with a small date written on it in pen: "12 March 2019". Headline: "Nothing lasts longer than a temporary fix." Under it: "Temporary finds the workarounds in your code whose bug was fixed long ago, tests whether they are still needed, and removes the ones that are not. While you sleep." One button, "See it on GitHub", linking to https://github.com/Malaydewangan09/temporary.

2. **Real signs, still hanging.** Three real comments found in public projects, each shown as the plain comment text and under it one line in large type: how long the fix has been waiting. Use exactly this data, nothing invented:
   - np (sindresorhus/np), `source/npm/util.js`: "TODO: Remove this once npm/cli#7354 is resolved." The bug was closed on 29 April 2024.
   - seaborn (mwaskom/seaborn), `seaborn/utils.py`: "This is a workaround for an issue in matplotlib ... mwaskom/seaborn#2914". Closed on 31 July 2022.
   - ow (sindresorhus/ow), `source/predicates/predicate.ts`: "The NaN check can be removed when @sindresorhus/is is fixed ... ow#231". Closed on 13 September 2025.
   Compute "waiting for N years M months" in the browser from today's date, so it stays true. Lay these out as a hanging row of small signs or a simple list, not as cards.

3. **One night.** What happens between 11 PM and 7 AM, as a short vertical sequence with times on the left: 11:00 PM finds the signs, 11:20 checks if each bug was really fixed, 1:40 AM removes a workaround and runs the project's own tests, 3:00 Tirion writes the change and SonarQube checks it, 7:00 AM a short letter is waiting for you. If the laptop dies at 2 AM, it carries on from where it stopped.

4. **The morning letter.** A preview of the report as a short letter, not a dashboard:
   "Last night I checked 3 temporary fixes.
   1 can go. np's workaround has waited since April 2024. The tests pass without it. Review the change.
   1 is still needed. seaborn is waiting on a matplotlib bug that is still open.
   1 I could not test, so it needs you."
   Label it clearly as an example.

5. **Honest about limits.** Two or three lines: it never merges anything itself; a closed bug is not proof, so it always tests; if it cannot prove something, it says so.

6. **Footer.** "Work in progress. Built for the Night Shift hackathon with Tirion, Omega and SonarQube Cloud." Link to the repo. MIT licence.

## Also
- Add a GitHub Actions workflow that publishes `site/` to GitHub Pages on pushes to main, with actions pinned to full commit SHAs like the existing workflow.
- Exclude `site/` from nothing in SonarQube: add `site` to `sonar.sources` in `.sonarcloud.properties` so its HTML, CSS and JS are checked too.
- Check it at 375px and 1280px wide. Open it in a browser and look at it before you finish.

Do not commit or push. Tell me how to open it locally.
