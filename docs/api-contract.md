# API Contract — PhotoList LATAM

Base URL: `https://{api-id}.execute-api.sa-east-1.amazonaws.com/prod`

Every response from the Lambdas includes `Access-Control-Allow-Origin: *`, and API Gateway answers
CORS preflight (`OPTIONS`) for both routes. Errors that API Gateway produces itself, such as its 29 s
timeout (`504`), carry no CORS header, so a browser reports them as a network failure.

---

## POST /upload-url

Generate a pre-signed S3 URL to upload a photo directly from the client.

### Request

```json
{
  "contentType": "image/jpeg"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `contentType` | string | ✗ | One of `image/jpeg`, `image/png`, `image/webp`. Default: `image/jpeg`. The app always sends JPEG: it converts other formats, including HEIC where the browser can open it |

### Response `200 OK`

```json
{
  "uploadUrl": "https://{bucket}.s3.sa-east-1.amazonaws.com/uploads/{uuid}.jpg?X-Amz-...",
  "imageKey": "uploads/{uuid}.jpg",
  "expiresIn": 300
}
```

### Usage

```bash
# 1. Get upload URL
curl -X POST /upload-url -d '{"contentType":"image/jpeg"}'

# 2. Upload directly to S3 — the Content-Type MUST match the contentType above
curl -X PUT "{uploadUrl}" \
  -H "Content-Type: image/jpeg" \
  --data-binary @photo.jpg
```

> The `Content-Type` on the PUT must equal the `contentType` used to request the URL,
> otherwise S3 rejects the upload with a signature mismatch (403).

---

## POST /analyze

Identify the item in the uploaded photo and return a link to its MercadoLibre search results.

### Request

```json
{
  "imageKey": "uploads/{uuid}.jpg",
  "site": "MLU"
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `imageKey` | string | ✓ | S3 key from `/upload-url` response |
| `site` | string | ✗ | MercadoLibre site: `MLA` (AR), `MLB` (BR), `MLC` (CL), `MCO` (CO), `MLM` (MX), `MPE` (PE), `MLU` (UY), `MLV` (VE). Case-insensitive. Default: the Lambda's `ML_SITE` setting, `MLU` |

### Response `200 OK`

```json
{
  "item": {
    "name": "iPhone 13 128GB",
    "brand": "Apple",
    "category": "Celulares y Smartphones",
    "confidence": 0.92
  },
  "market": {
    "site": "MLU",
    "searchUrl": "https://listado.mercadolibre.com.uy/iphone-13-128gb",
    "currency": "",
    "priceMin": 0,
    "priceMax": 0,
    "priceMedian": 0,
    "topListings": []
  },
  "analyzedAt": "2026-06-03T17:40:00Z",
  "cachedAt": null
}
```

`brand` and `category` can be `null`. `confidence` is between 0.5 and 1.

The price fields are always empty for now: MercadoLibre only lets certified apps search its catalog
(see the README). They stay in the contract for the certified version.

`cachedAt` is non-null when the item came from the DynamoDB cache (keyed by the SHA-256 of
`imageKey`, TTL 7 days). The cache does not depend on `site`: repeat the call with the same
`imageKey` and another `site` to get that country's link without a new vision call.

The exact link and identification rules are in [spec/](../spec/README.md).

### Error Responses

| Status | Description |
|--------|-------------|
| `400` | Missing `imageKey`, invalid JSON body, unsupported `site`, or unsupported `contentType` |
| `404` | No uploaded image exists for `imageKey` (`/analyze`) |
| `422` | Item could not be identified from the image (vision confidence < 0.5, or the model named nothing searchable) |
| `502` | The vision API failed, timed out, or returned text that is not JSON |
| `500` | Internal error |

---

## Rate Limits

MVP: no application-level rate limiting. To be added post-MVP via API Gateway usage plans.
