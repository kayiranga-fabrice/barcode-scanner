import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import bwipjs from 'bwip-js';
import { randomUUID } from 'crypto';
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('web'));

// Endpoint to get Supabase configuration
app.get('/api/config', (req, res) => {
  res.json({
    supabaseUrl: process.env.SUPABASE_URL,
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY
  });
});

// Validate environment variables
if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Error: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set in .env file');
  process.exit(1);
}

const supabaseAdmin = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

const BUCKET = process.env.BARCODE_BUCKET || 'public-barcodes';

async function generateBarcodePng(dataString, type = 'public-barcodes') {
  const options = {
    text: dataString,
    scale: 3,
    includetext: true,
    textxalign: 'center',
    textsize: 10,
    backgroundcolor: 'FFFFFF',
    padding: 6
  };

  if (type === 'qr') {
    options.bcid = 'qrcode';
    options.scale = 4;
    options.width = 30;
    options.height = 30;
  } else {
    options.bcid = 'code128';
    options.height = 10;
  }

  return await bwipjs.toBuffer(options);
}

async function addProduct({ name, description, price }) {
  const { data: insertData, error: insertError } = await supabaseAdmin
    .from('products')
    .insert([{ name, description, price }])
    .select()
    .single();

  if (insertError) throw insertError;

  const productId = insertData.id;
  const barcodePayload = productId;

  // Generate both barcode and QR code
  const barcodeBuffer = await generateBarcodePng(barcodePayload, 'barcode');
  const qrBuffer = await generateBarcodePng(barcodePayload, 'qr');

  // Upload both codes
  const barcodeFilePath = `${productId}/${randomUUID()}_barcode.png`;
  const qrFilePath = `${productId}/${randomUUID()}_qr.png`;

  const [barcodeUpload, qrUpload] = await Promise.all([
    supabaseAdmin.storage
      .from(BUCKET)
      .upload(barcodeFilePath, barcodeBuffer, {
        contentType: 'image/png',
        upsert: true
      }),
    supabaseAdmin.storage
      .from(BUCKET)
      .upload(qrFilePath, qrBuffer, {
        contentType: 'image/png',
        upsert: true
      })
  ]);

  if (barcodeUpload.error) throw barcodeUpload.error;
  if (qrUpload.error) throw qrUpload.error;

  const { data: barcodeUrlData } = supabaseAdmin.storage
    .from(BUCKET)
    .getPublicUrl(barcodeFilePath);

  const { data: qrUrlData } = supabaseAdmin.storage
    .from(BUCKET)
    .getPublicUrl(qrFilePath);

  const barcodeUrl = barcodeUrlData.publicUrl;
  const qrUrl = qrUrlData.publicUrl;

  const { data: updated, error: updateError } = await supabaseAdmin
    .from('products')
    .update({ 
      barcode: barcodeUrl,
      qrcode: qrUrl
    })
    .eq('id', productId)
    .select()
    .single();

  if (updateError) throw updateError;

  return updated;
}

async function fetchAllProducts() {
  const { data, error } = await supabaseAdmin
    .from('products')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data;
}

async function updateProduct(id, { name, description, price }) {
  const { data: updateData, error: updateError } = await supabaseAdmin
    .from('products')
    .update({ name, description, price })
    .eq('id', id)
    .select()
    .single();

  if (updateError) throw updateError;

  // Regenerate barcode if name changed (optional)
  const pngBuffer = await generateBarcodePng(id.toString());
  const filePath = `${id}/${randomUUID()}.png`;
  
  const { error: uploadError } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(filePath, pngBuffer, {
      contentType: 'image/png',
      upsert: true
    });

  if (uploadError) throw uploadError;

  const { data: publicUrlData } = supabaseAdmin.storage
    .from(BUCKET)
    .getPublicUrl(filePath);

  const { data: updated, error: finalUpdateError } = await supabaseAdmin
    .from('products')
    .update({ barcode: publicUrlData.publicUrl })
    .eq('id', id)
    .select()
    .single();

  if (finalUpdateError) throw finalUpdateError;
  return updated;
}

async function deleteProduct(id) {
  // Delete the barcode images first
  const { data: files, error: listError } = await supabaseAdmin.storage
    .from(BUCKET)
    .list(id.toString());
    
  if (!listError && files?.length > 0) {
    const filesToRemove = files.map(f => `${id}/${f.name}`);
    const { error: deleteStorageError } = await supabaseAdmin.storage
      .from(BUCKET)
      .remove(filesToRemove);
      
    if (deleteStorageError) throw deleteStorageError;
  }

  // Then delete the product record
  const { error: deleteError } = await supabaseAdmin
    .from('products')
    .delete()
    .eq('id', id);

  if (deleteError) throw deleteError;
  return { success: true, id };
}

// Demo runner
// API Routes
app.post('/api/products', async (req, res) => {
  try {
    const product = await addProduct(req.body);
    res.json(product);
  } catch (error) {
    console.error('Error adding product:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/products', async (req, res) => {
  try {
    const products = await fetchAllProducts();
    res.json(products);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('products')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (error) throw error;
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/products/:id', async (req, res) => {
  try {
    const product = await updateProduct(req.params.id, req.body);
    res.json(product);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/products/:id', async (req, res) => {
  try {
    const result = await deleteProduct(req.params.id);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Export endpoints
app.get('/api/export/csv', async (req, res) => {
  try {
    const products = await fetchAllProducts();
    const csvData = stringify(products, {
      header: true,
      columns: {
        id: 'ID',
        name: 'Product Name',
        description: 'Description',
        price: 'Price',
        barcode: 'Barcode URL',
        qrcode: 'QR Code URL',
        created_at: 'Created At'
      }
    });
    
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=products.csv');
    res.send(csvData);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Health check endpoint — verifies server is running and Supabase can be reached
app.get('/api/health', async (req, res) => {
  const result = { server: true };
  try {
    const { data, error } = await supabaseAdmin.from('products').select('id').limit(1);
    if (error) {
      result.supabase = { ok: false, error: error.message || error };
    } else {
      result.supabase = { ok: true, rows: (data || []).length };
    }
  } catch (err) {
    result.supabase = { ok: false, error: err.message || String(err) };
  }

  res.json(result);
});

// Test endpoint to create a demo product
app.post('/api/test/create-demo', async (req, res) => {
  try {
    const demoProduct = await addProduct({
      name: 'Demo Product',
      description: 'This is a demo product to test the system',
      price: 19.99
    });
    res.json(demoProduct);
  } catch (error) {
    console.error('Error creating demo product:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/export/print/:id', async (req, res) => {
  try {
    const { data: product, error } = await supabaseAdmin
      .from('products')
      .select('*')
      .eq('id', req.params.id)
      .single();
    
    if (error) throw error;
    if (!product) throw new Error('Product not found');

    // Generate a print-friendly HTML page
    const html = `
      <!DOCTYPE html>
      <html>
        <head>
          <title>Print Barcodes - ${product.name}</title>
          <style>
            @media print {
              .no-print { display: none; }
              .page-break { page-break-after: always; }
            }
            .container { padding: 20px; text-align: center; }
            .barcode-container { margin: 20px 0; }
            img { max-width: 300px; }
            h1 { margin-bottom: 10px; }
            .price { font-size: 1.2em; font-weight: bold; }
          </style>
        </head>
        <body>
          <div class="container">
            <h1>${product.name}</h1>
            <div class="price">$${Number(product.price).toFixed(2)}</div>
            <p>${product.description || ''}</p>
            
            <div class="barcode-container">
              <h2>Barcode</h2>
              <img src="${product.barcode}" alt="Barcode">
            </div>
            
            <div class="barcode-container page-break">
              <h2>QR Code</h2>
              <img src="${product.qrcode}" alt="QR Code">
            </div>
            
            <button class="no-print" onclick="window.print()">Print</button>
            <button class="no-print" onclick="window.close()">Close</button>
          </div>
        </body>
      </html>
    `;
    
    res.send(html);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Start the server
const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);

  // Optionally create a demo product if the environment explicitly requests it.
  // Avoid creating on by default to prevent noise when Supabase is temporarily unreachable.
  if (process.env.CREATE_DEMO === 'true') {
    try {
      const { data: products } = await supabaseAdmin.from('products').select('*').limit(1);
      if (!products || products.length === 0) {
        const demoProduct = await addProduct({
          name: 'Demo Product',
          description: 'This is a demo product to test the system',
          price: 19.99,
        });
        console.log('Demo product created:', demoProduct);
      }
    } catch (error) {
      console.error('Error creating demo product (suppressed):', error?.message || error);
    }
  } else {
    console.log('CREATE_DEMO not enabled — skipping demo product creation.');
  }
});

// Demo command support
if (process.argv[2] === 'demo') {
  (async () => {
    const p = await addProduct({
      name: 'Wireless Mouse',
      description: 'Ergonomic 2.4Ghz',
      price: 24.99
    });
    console.log('Inserted & updated product:', p);
    const products = await fetchAllProducts();
    console.table(products.map(pr => ({ id: pr.id, name: pr.name, price: pr.price, barcode: pr.barcode })));
  })().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

