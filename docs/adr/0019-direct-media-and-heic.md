# ADR-0019: Story videos straight from R2; HEIC converted in the browser

- Status: accepted
- Date: 2026-12-12

## Context

Story videos streamed through the api in 2 MB pieces: each piece re-checked the session, looked
the video up, asked R2 for its size, buffered the bytes and only then sent them on, all behind a
Cloudflare tunnel with no caching (household content is `private, no-store`). A high-bitrate
video stalled on phones. Separately, iPhone HEIC photos failed to upload: the image library's
prebuilt decoder can't read HEVC-encoded HEIF (not shipped, for patent reasons), and Chrome on
Windows hands the file over with no type, so the picker dropped it.

## Decision

- **Videos:** when photo storage is S3/R2, `/guest/story/video/:id` (and the admin preview) checks
  the household as before, then answers `302` to a presigned R2 GET link that expires in 30
  minutes, with `Cache-Control: private, no-store` and `Referrer-Policy: no-referrer`. The
  browser fetches the bytes (and seeks with ranges) from R2 directly. Local-disk storage keeps
  streaming through the api. A test proves the redirect needs a session and is never cached.
- **HEIC:** the upload sheet accepts `.heic/.heif`, and converts them to JPEG in the browser with
  `heic-to` (libheif, LGPL-3.0) loaded on demand, only when such a file is picked (about 1 MB
  gzipped, its own chunk). The server path is unchanged: it still strips all metadata and
  re-encodes to WebP.

## Consequences

- A copied video link works for at most 30 minutes; it reveals only that one video.
- The droplet no longer carries video bytes; R2 egress is free.
- Visitors who never pick a HEIC never download the decoder.
