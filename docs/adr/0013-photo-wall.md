# ADR-0013: Photo wall (guest uploads with approval)

- **Status:** Accepted
- **Date:** 2026-12-07
- **Deciders:** Owen

## Context

Guests should see photos of the couple, and of themselves with the couple. They should also be
able to add their own. Photos must stay private to invited households. Guest uploads need the
couple's approval before anyone else sees them, and phone photos often carry the exact place they
were taken. This was planned for v2.0 and is brought forward.

## Decision

- **Where it shows:**
  - A **Photo wall** module of tilted polaroids in a staggered grid. It has an "Add your photos"
    sheet, a full-screen viewer and "Show more". Admin can move, rename or hide it like any module,
    and it starts hidden.
  - A **clothesline** of up to 7 random approved photos hangs under the tent in the hero while the
    wall is shown.
  - A **corkboard** in the game's tent shows the same photos.
- **Storage:** image bytes go in object storage, never in Postgres or git.
  - Staging and production each have their own **private R2 bucket**, managed by Terraform
    (`wedding-photos-staging`, `wedding-photos`), with a bucket-scoped token made by hand.
  - Without `PHOTOS_S3_*` (local, tests, PR previews), photos go to a directory on a named
    volume.
  - Object keys are server-generated (`<uuid>/full.webp`, `<uuid>/thumb.webp`). Clients reach
    S3 only through `aws4fetch` (SigV4) inside the api.
- **Processing** with `sharp`, one image at a time, in the api:
  - Honour the EXIF rotation, then **drop all metadata** (GPS, camera, dates).
  - Keep only a 1600px and a 480px WebP; the original is never stored.
  - 15 MB per upload, a 50-megapixel decode limit, and only image formats are accepted.
  - The api's memory limit rises to 384 MB for headroom.
- **Access:**
  - Every list and image response is household- or admin-gated and sent `private, no-store`.
  - Guests see approved photos plus their own household's pending ones, never hidden ones and
    never another household's pending ones.
  - The credit shown is the household greeting (or the couple's chosen credit); no household ids.
  - The guest routes return 404 while the module is hidden.
- **Moderation:**
  - Guest uploads start `pending`. Admin → Photos approves, hides, edits the caption or deletes
    (deleting removes the files too).
  - The couple's uploads are approved at once.
  - Each household can upload 20 photos a day and can delete its own.
  - Deleting a household deletes its photo files.
  - Admin actions are audited.

## Alternatives considered

| Option                         | Why not                                                                                                     |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Public bucket / R2 public URLs | Anyone with a link could view photos; no per-household gate.                                                |
| Signed (presigned) URLs to R2  | Links work for anyone until they expire and get shared; the API path is simple and enough for this traffic. |
| Direct browser → R2 uploads    | Would skip the metadata strip and resize, and needs CORS + a token on the client.                           |
| Keep originals                 | Larger, and carries location data we promise to remove.                                                     |
| `@aws-sdk/client-s3`           | Much heavier than `aws4fetch` for four calls (put/get/delete).                                              |
| Photos as a page background    | Hard to read over, heavy on mobile data; the clothesline gives the feel instead.                            |

## Consequences

- One migration (0009: `photos`) and two dependencies in the api (`sharp`, `aws4fetch`).
- Images are re-downloaded on each visit (`no-store`, per the household-gated rule); thumbnails
  are small (~30 KB).
- R2's free tier (10 GB, free egress) covers roughly 25,000 photos at these sizes.
- Photos on a PR preview's volume go away when the preview is torn down.
- Setup per environment: run Infra (plan → apply) to create the bucket, create a bucket-scoped
  token, then set `PHOTOS_S3_ENDPOINT` / `PHOTOS_S3_BUCKET` (vars) and
  `PHOTOS_S3_ACCESS_KEY_ID` / `PHOTOS_S3_SECRET_ACCESS_KEY` (secrets).
