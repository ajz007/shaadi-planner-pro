# Video renderer

Turns wedding details into vertical MP4s (1080 × 1920, 30 fps, H.264) for WhatsApp and Instagram, using [Remotion](https://www.remotion.dev). It is separate from the web app and is not part of the deployed Docker image.

- `src/engine/` holds generic, frame-driven pieces: photo motion, petals, text reveals, light sweeps, scene fades and QR codes. None of it is wedding-specific, so other products (for example makeadreels ad reels) can reuse it.
- `src/wedding/TemplateVideo.tsx` makes the planner's videos (`template-save-the-date`, `template-invite`) from the family's own invitation design. See [Videos from the invitation design](#videos-from-the-invitation-design).
- `src/wedding/` also holds standalone sample compositions (a 15-second save-the-date and a 30-second invitation in four languages) built from the planner's SVG art in `web/src/invitation/art.tsx`.

## Run it

```sh
cd video
npm install
npm run studio                 # preview and scrub every composition at http://localhost:3000
npm run render                 # render every sample to out/*.mp4
npm run render -- invite-hindi # render one composition
npm run render -- invite-english --photo ~/couple.jpg --props my-wedding.json
npm run render -- --stills     # key frames as PNGs, for checking layouts
npm run render -- template-invite --template kerala-kasavu      # the planner video for one design
npm run render -- template-invite --template all --stills --frames 0,130,500,890   # every design
npm run deploy:lambda          # publish to AWS Lambda (see below; normally done by GitHub Actions)
```

`--props` takes a JSON file of props to override: `WeddingVideoProps` (`src/wedding/types.ts`) for the samples, a planner snapshot (`src/wedding/snapshot.ts`) for `template-*`. `--photo` uses a local couple photo.

Rendering needs headless Chrome. On Ubuntu 22.04 (including WSL) it needs these libraries first:

```sh
sudo apt-get install -y libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libxkbcommon0 libgbm1 libasound2 \
  libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libpango-1.0-0 libcairo2 libatspi2.0-0
```

## In the planner: WhatsApp videos

Organizers make videos from the **Publish** step of the invitation studio (`web/src/studio/WhatsAppVideo.tsx`). Videos come with the Family Pass. Rendering runs on **AWS Lambda** with Remotion, so there is nothing to pay for while no one is making a video.

1. **The request.** The Go app (`internal/workspace/workspace_video.go`) snapshots the *published* invitation: names, guest-visible functions and venues, design and chosen language. It starts a render of the `template-save-the-date` or `template-invite` composition through Remotion's Go SDK (`workspace_video_lambda.go`).
2. **The photo.** The couple photo isn't sent with the request. The render fetches it from the app at `/api/video-photo/<token>`, using a one-time link that stops working when the render ends. Photos are never copied into S3.
3. **The progress.** While the studio is open it polls every few seconds. Each poll asks Lambda how the render is going and records the finished file in `wedding_videos`. A render that hasn't finished after 15 minutes is marked failed.
4. **The file.** MP4s stay under `renders/` in the private `spp-video-…` S3 bucket and are deleted after 30 days.
   - Playing and downloading redirect to a 15-minute signed S3 link.
   - Sharing on a phone streams the file through the app, so the browser can hand it to WhatsApp.

One video goes to every guest, so it carries no personal RSVP link. Its last screen asks guests to reply using the link they were sent.

## Videos from the invitation design

The planner's videos mount the family's own template component, exactly as the guest page does, at phone size (360 × 640 CSS pixels, rendered at `scale: 3` for 1080 × 1920):

1. The design's closed opening screen, with a slow push-in and a tap on its `[data-open]` button. Its first frame is the thumbnail WhatsApp shows.
2. A cross-fade to the opened invitation, filmed section by section using the templates' `data-section` anchors. Each section is a shot:
   - framed for the screen, with short sections enlarged as far as their text allows;
   - a slow push-in (tall sections pan instead);
   - the elements the template marks `data-reveal` rising in as the camera reaches them;
   - the couple's names wiping in, followed by a sweep of light.

   Shots cross-fade, so the invitation is mounted twice and alternate shots use alternate copies. The couple and the functions get the most time. The RSVP form (which needs a personal link) is skipped, and the contacts section is left out so no phone numbers appear in a video that may be posted publicly. The save-the-date stops after the couple.

   Over the whole invitation drifts a background chosen from the manifest's tags: sparkles for night designs, petals for festive or romantic ones, motes of light for the rest.
3. A closing card in the design's own fonts and colours: who, when, where and how to reply.

Templates animate on wall-clock time, which video can't capture: each frame renders separately, and a render is split across several Lambdas. So the video:
- runs every template's scripts in reduced-motion mode (the `matchMedia` check), and applies its `@media (prefers-reduced-motion: reduce)` CSS except for `animation`;
- plays the templates' CSS `@keyframes` (flickering diyas, swaying tassels) on the video's clock: each frame pauses every animation and seeks it to the frame's time (`seekCssAnimations` in `src/engine/motion.tsx`), so every Lambda draws the same frame;
- runs countdowns on the same clock, from the `renderedAt` time the app sends, through `setInvitationClock` in `web/src/invitation/effects.ts`;
- finishes transitions at once; entrances are drawn by the video itself, per shot;
- seeds `Math.random` while templates mount, so scattered stars or petals match in every Lambda.

Effects a template draws on a canvas with `requestAnimationFrame` stay off in the video.

Templates set Latin display fonts on most text and load an Indic font only for a few elements. A function or name typed in Hindi, Tamil and so on falls back to system fonts, which phones have but Lambda's minimal Linux doesn't. `src/wedding/indicFonts.ts` loads Noto fonts for the scripts a wedding uses and appends them to every element's font stack, after the design's own fonts.

New templates need no video work as long as they follow `web/src/invitation/TEMPLATE-GUIDE.md`: a `[data-open]` button, reduced-motion support, and a `SectionAnchor` before each section. After adding one, check it with `npm run render -- template-invite --template <id> --stills`.

`web/src/invitation/model.ts` lists the templates with Vite's `import.meta.glob`; `glob-loader.cjs` rewrites that for Remotion's webpack.

## Deploying to AWS Lambda

Lambda runs in the app's region (`us-west-1`, where the shop bucket is). Remotion supports it, and it only adds about a second to downloads from India. All AWS resources are named `spp-video-*`.

`aws/README.md` has the one-time setup:
- a role for the function;
- a deploy user for GitHub Actions;
- two statements for the app's existing user;
- the GitHub secrets.

The IAM policies are in `aws/`.

**Deploys.** `.github/workflows/video-lambda.yml` runs `scripts/deploy-lambda.mjs` on pushes to `main` that change `video/` or the shared invitation art. The script:
- creates or updates the `spp-video-<account>-<region>` bucket: no ACLs, only `sites/` public, `renders/` deleted after 30 days;
- deploys `spp-video-render-<remotion version>`;
- uploads the compositions.

The job summary prints the `SHAADI_VIDEO_*` values for the app. Pull requests only typecheck.

To deploy by hand with the deploy user's credentials: `AWS_REGION=us-west-1 npm run deploy:lambda`.

### Cost

- There is no cost while idle.
- A render is roughly $0.01–0.02 of Lambda time. The AWS free tier (400,000 GB-seconds a month) likely covers hundreds of videos a month.
- S3 storage for 30 days of renders costs pennies.
- Check the real cost in AWS Cost Explorer after the first week.

## Indian scripts

Text is laid out by Chrome, so Devanagari, Tamil and Telugu shape correctly. Conjuncts and matras stay together, which ffmpeg's `drawtext` does not guarantee. The samples cover Hindi, Tamil and Telugu. Two rules keep this working:

- Wide letter-spacing is applied only to Latin text (`tracking` in `src/wedding/parts.tsx`), because spacing pulls Indic letters apart.
- Letter-by-letter reveals split text by grapheme, not by code point.

The Hindi, Tamil and Telugu labels in `src/wedding/samples.ts` are first drafts. A native speaker should review them before families see them.

## Numbers from the first renders

These were measured on a 16-core machine.

| Video | Render time | File size |
| --- | --- | --- |
| 30 s invitation | about 30 s | 4.4–5.2 MB |
| 15 s save-the-date | about 15 s | 2.2–2.6 MB |

Both are well under WhatsApp's 16 MB limit.

## Licence

Remotion is free for individuals and companies with up to three people. Larger companies need a company licence. Check [remotion.dev/license](https://www.remotion.dev/license) before deploying commercially.
