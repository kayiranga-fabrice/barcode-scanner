# Barcode Product Manager

Node.js + Supabase app that stores products and generates/upload barcodes to Supabase Storage.

## Setup

1) Create a Supabase project. Create a public bucket named `barcodes`.

2) Run SQL to create the table and RLS policies:

```sql
\i supabase.sql
```

3) Configure environment:

```
copy env.sample .env
# Fill SUPABASE_URL and keys
```

4) Install deps and run:

```
npm install
npm run start -- demo
```

## Files
- `server.js`: add/fetch products, generate barcodes, upload to Storage
- `supabase.sql`: schema + policies
- `web/index.html`: browser viewer for products and barcodes

## API Usage
```js
import { addProduct, fetchAllProducts } from './server.js';
```


