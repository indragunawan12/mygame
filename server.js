const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(
  express.static(path.join(__dirname), {
    setHeaders: (res, filePath) => {
      if (
        filePath.endsWith('sw.js') ||
        filePath.endsWith('.html') ||
        filePath.endsWith('.js') ||
        filePath.endsWith('.mjs') ||
        filePath.endsWith('.json')
      ) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      }
    }
  })
);

app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server running at http://${HOST}:${PORT}`);
});
