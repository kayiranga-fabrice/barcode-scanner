import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

const app = express();
app.use(cors());

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webDir = path.join(__dirname, 'web');

app.use(express.static(webDir));
app.get('/', (req, res) => res.sendFile(path.join(webDir, 'index.html')));

const PORT = process.env.FRONTEND_PORT || 3030;
app.listen(PORT, () => {
  console.log(`Frontend server running on port ${PORT}`);
});
