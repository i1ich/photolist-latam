# AWS Architecture — PhotoList LATAM

## Overview

Region: `sa-east-1` (São Paulo) — minimum latency for LATAM.

## Flow

![Sequence of one photo analysis](analyze-sequence.svg)

- The photo goes from the browser straight to S3. The API never handles the binary.
- The cache stores what the vision model found, plus its search query. The MercadoLibre link is built
  on every request, for the requested country.
- The backend makes no calls to MercadoLibre. It only builds a link that the user opens
  (see [Why a deep-link](../README.md#why-a-deep-link-instead-of-prices-in-the-response)).
- The PWA itself is static: a private S3 bucket served through CloudFront.

The OpenAI API key lives in SSM Parameter Store (`/photolist/openai-api-key`,
SecureString) and is created out-of-band so CloudFormation never stores the secret.

## AWS Resources

| Resource | Name | Purpose |
|----------|------|---------|
| S3 Bucket | `photolist-photo-uploads` | Temporary photo storage (24h TTL) |
| DynamoDB | `photolist-results-cache` | Cache analysis results |
| Lambda | `photolist-generate-upload-url` | Generate S3 pre-signed PUT URL |
| Lambda | `photolist-analyze-photo` | Identify the item, build the MercadoLibre link, cache the result |
| API Gateway | `photolist-api` | REST API entry point (CORS enabled) |
| S3 Bucket | frontend (private) | Built PWA assets |
| CloudFront | frontend distribution | HTTPS CDN for the PWA |
| SSM Parameter | `/photolist/openai-api-key` | OpenAI key (SecureString, created out-of-band) |

## Cost Estimate (MVP, 1000 req/day)

| Service | Est. cost/month |
|---------|----------------|
| Lambda (2 functions) | ~$0 (free tier) |
| API Gateway | ~$3.50 |
| S3 storage | ~$0.01 |
| DynamoDB | ~$0 (free tier) |
| OpenAI gpt-6-luna | ~$5–15 (depends on usage) |
| **Total** | **~$10–20/month** |
