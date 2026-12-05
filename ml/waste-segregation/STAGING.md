# Running the waste-segregation sidecar on staging

Shadow mode: the container runs next to the staging app. When the app's `WASTE_CV_URL` is set
(staging only), every new report photo is analysed in the background and admins see and review
the result; citizens see nothing new. Without `WASTE_CV_URL` (production) the feature is fully off.

The sidecar has no published port, is capped at 2 CPUs / 2 GB, runs read-only as uid 10001, and lives in its own compose project, so neither the CI staging
deploy (which overwrites `$STAGE_DIR/compose.yml`) nor this service can affect the other.

Pre-reqs on the VPS: ≥ 6 GB free disk (`df -h`), ≥ 2.5 GB free RAM (`free -h`).

## 1. Build the image (dev machine)

```bash
cd ml/waste-segregation
TAG=$(date +%Y%m%d)-$(git rev-parse --short HEAD)
docker build -t waste-cv:$TAG .
```

`artifacts/head.*` and `calibration.json` are baked in (they are gitignored, which is why
we build locally and not in CI for now). SigLIP 2 weights are baked in too: the container
never downloads at runtime.

## 2. Ship it to the VPS (no registry needed)

```bash
docker save waste-cv:$TAG | gzip | ssh <user>@<staging-host> 'gunzip | docker load'
```

~1.8 GB over the wire.

## 3. Start it (on the VPS)

```bash
cd $STAGE_DIR && mkdir -p waste-cv/out && cd waste-cv
# copy deploy/stage/waste-cv/compose.yml here (scp from the repo)
grep -E '^(UPLOADS_DIR|DOCKER_NETWORK)=' ../.env > .env    # reuse the app's values
echo "WASTE_CV_TAG=<TAG>" >> .env
sudo chown 10001 out                                        # container user writes reports here
docker compose up -d
docker compose ps        # wait for "healthy" (~30-60 s: model load)
docker compose logs --tail=50
```

## 4. Test

From the VPS host (the service is only on the docker network, so call it from inside it):

```bash
# health
docker exec waste-cv-staging python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/health').read().decode())"

# can the APP container reach it? (this is the URL the integration will use)
docker exec prisehat-pulse-staging wget -qO- http://waste-cv:8000/health

# one real staging photo
docker exec waste-cv-staging python scripts/predict.py /uploads/waste/<file>.jpg

# batch review of real staging reports -> HTML sheet
docker exec waste-cv-staging python scripts/predict.py /uploads/waste --limit 100 --html /out/review.html
scp <user>@<staging-host>:$STAGE_DIR/waste-cv/out/review.html .    # open locally
```

What to check in `review.html`:

| Check | Pass bar for moving on to integration |
|---|---|
| Real waste photos flagged `is_waste` | ≥ 95% |
| Obviously wrong primary stream (wet vs dry) | ≤ 15% |
| Sanitary / special-care / C&D false alarms | ≤ 5% of photos |
| Suggested category matches what the citizen picked | note the rate; no bar yet |

Also watch resources while the batch runs: `docker stats waste-cv-staging prisehat-pulse-staging`
(expect ~0.6 GB RAM, ~2.2 s/photo on 2 CPUs; app latency should not move).

## 5. Turn on the app integration (staging only)

The app code ships in the normal image (merge to `main` -> CI deploys staging). It stays inert
until the staging app's env has the flag:

```bash
cd $STAGE_DIR
echo 'WASTE_CV_URL=http://waste-cv:8000' >> .env    # staging .env only - never prod
docker compose up -d --force-recreate               # restart the app with the new env
```

CI staging deploys only rewrite the `IMAGE_TAG` line of this `.env`, so the flag survives them.

```bash
# check: the app can reach the sidecar
docker exec prisehat-pulse-staging wget -qO- http://waste-cv:8000/health
```

On first start the app's `prisma db push` creates the new, empty `WasteAnalysis` table.

## 6. Demo script for reviewers

1. **Citizen:** on the staging site, *Report Issue* -> take/upload a garbage photo, Mumbai location,
   submit. Submission is as fast as before; nothing AI-related is shown.
2. **Admin:** sign in -> `/pulse/admin/reports`. The violet *AI waste segregation · shadow mode*
   strip shows how many reports were analysed and how often admins agreed.
3. Click **Action Workflow** on the new report. The panel shows the photo, waste / not-waste,
   streams (solid = present, dashed `?` = possible), the suggested category vs the citizen's,
   and the top materials. A just-submitted report shows *Analysing…* for a few seconds.
4. Review it: **Correct**, or **Partly / Wrong** -> tick what is really in the photo, optionally the
   right category and a note -> *Save review*. The scoreboard updates; the review is audit-logged.
5. Show the edge cases: a selfie or non-waste photo -> *No waste detected - possible invalid photo*;
   an old report -> *Run AI analysis*; stop the sidecar (`docker compose stop` in `waste-cv/`), submit
   a report -> it still saves instantly, panel shows *Analysis failed*, then start it and *Re-run*.

Older seeded reports whose photos are external URLs show *Not analysed: photo is not stored on
this server* - by design, the app never fetches arbitrary URLs.

## 7. Roll back / remove

```bash
cd $STAGE_DIR/waste-cv && docker compose down        # app is untouched
docker image rm waste-cv:<TAG>
```

Tune without rebuilding: `WASTE_MODE=zeroshot` in `.env` + `docker compose up -d`.
