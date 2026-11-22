# NextJob landing-page film

A 31-second silent example (sample data) shown in the landing page's film dialog.
Built with [HyperFrames](https://hyperframes.heygen.com/): HTML scenes in `compositions/`,
mounted by `index.html`. `SPEC.md` has the look, the shots and the banned defaults.

```sh
cd media/nextjob-film
npm run dev      # preview and edit
npm run check    # lint the composition
npm run render   # writes out/nextjob-how-it-works.mp4
```

After rendering, copy the file to `apps/web/public/film/nextjob-how-it-works.mp4` and
update the poster (`.jpg`, a frame at 1 s) and the two caption files
(`captions-en.vtt`, `captions-es.vtt`, `captions-ar.vtt`) in the same folder if the timing changed.
The text transcript shown beside the film is in `packages/i18n` (`marketing.json`, `flow.film.*`).

The copy on screen is the site's own demo copy (`hero.demo` and `flow.visual`); change it
in both places. The film's on-screen text is English only; Spanish and Arabic
readers get captions and a transcript in their language.
