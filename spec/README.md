# Core specification

This directory says what the deterministic core of PhotoList must do, as test vectors that any
language can run. If code and vectors disagree, the code is wrong until someone decides otherwise.

The core is small: choosing the marketplace, building the search link, and deciding whether the
vision model's answer is usable. Mistakes here are silent. The app still answers `200`, but the user
lands on another country's prices or on a host that does not exist.

## Vectors

One JSON object per line: `op`, `in`, `out` (`ok` or a named `err`), `tags`.

| File | Operation | Run by |
|---|---|---|
| [vectors/search_link.jsonl](vectors/search_link.jsonl) | search query + site → site + MercadoLibre URL | `SpecVectorsTest` (Java), `sites.test.ts` (site list and hosts only) |
| [vectors/identify.jsonl](vectors/identify.jsonl) | raw vision model text → item + search query | `SpecVectorsTest` (Java) |

The code under test is `MercadoLibreService` (`buildSearchLink`, `resolveSite`, `slug`),
`VisionService.parseIdentifyResult`, and `frontend/src/sites.ts`.

## Rules

**Site**
- A blank or missing site means the `ML_SITE` setting (`MLU` in production and in the vectors).
- Codes are trimmed and upper-cased. An unknown code is `UnsupportedSite`, never a guessed host.

**Slug**
- It is empty, or letters and digits joined by single hyphens.
- Accents survive, whether the input is composed (NFC) or decomposed (NFD).
- It does not depend on the server locale. Applying it twice changes nothing.

`SpecVectorsTest.slugInvariants` checks these on 50,000 generated queries with a fixed seed.

**Identification**
- Confidence below 0.5, missing, or `NaN` is `Unidentified`. Values above 1 are capped at 1.
- If the search query has no letters or digits, the name is used. If neither has any, the result is `Unidentified`.
- Text that is not JSON is `InvalidModelOutput`.

## Outcomes in HTTP and in the app

| Outcome | API status | `ErrorKind` in the frontend |
|---|---|---|
| `UnsupportedSite` | `400` | `server` (the app only offers supported sites) |
| `Unidentified` | `422` | `unidentified` |
| `InvalidModelOutput` | `502` | `server` |

## Assumptions

- `ML_SITE` itself holds a supported code. It is not validated at startup.
- MercadoLibre keeps its search hosts and URL shape. All eight hosts answered on 2026-12-22; nothing
  checks them continuously.

Not covered here: vision quality, timeouts, retries, S3, DynamoDB, and the UI. Ordinary tests cover
part of that (`AnalyzePhotoHandlerTest`, `GenerateUploadUrlHandlerTest`, `App.test.tsx`).

## Changing behavior

1. Change or add the vector first. Both CI jobs should now fail where the behavior is implemented.
2. Change the code until they pass.

Vectors are written by hand: there is no formal model (Dafny or Lean) that generates them. For a core
of this size a second implementation would cost more than it would catch. Reconsider that when price
statistics return with the certified MercadoLibre API.
