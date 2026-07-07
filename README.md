![Meta Competitor Ad Spy banner](./banner.png)

# GTM Ad Library

Small Node + TypeScript CLI scripts for GTM workflows on top of the SpreshApp public API.

## Setup

```bash
npm install
```

Required environment variables:

```bash
export SPRESHAPP_API_KEY=sk_sprs_xxx
```

Get your API key from:

`https://www.spreshapp.com/app/api-access`

Optional:

```bash
export SPRESHAPP_BASE_URL=https://api.spreshapp.com
export OUTPUT_DIR=./out
```

## Commands

Lead generation from a keyword:

```bash
node dist/src/cli.js lead-gen --query "electric toothbrush" --max-ads 50 --format csv
```

Competitor analysis:

```bash
node dist/src/cli.js competitor-analysis --brand "Hismile" --brand "Boka"
```

Server mode:

```bash
node dist/src/cli.js serve --port 4040
```

Example requests:

```bash
curl -X POST http://127.0.0.1:4040/lead-gen \
  -H 'content-type: application/json' \
  -d '{"query":"electric toothbrush","maxAds":25}'
```

```bash
curl -X POST http://127.0.0.1:4040/competitor-analysis \
  -H 'content-type: application/json' \
  -d '{"brands":["Hismile","Boka"],"maxAdsPerBrand":100}'
```

Set `"writeOutputs": true` in the JSON payload if you also want files written into `out/`.

## Development

```bash
npm run build
npm test
```
