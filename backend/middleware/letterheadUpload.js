// Multer instance for a hospital's final-bill letterhead
// (POST /hospitals/:id/letterhead). PNG / JPG header image or a PDF; files
// land in uploads/letterheads/ and the hospital row stores the path.
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const dir = path.join(__dirname, '..', 'uploads', 'letterheads');
const ALLOWED = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.pdf': 'application/pdf' };

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, `${req.params.id}-${Date.now()}${path.extname(file.originalname).toLowerCase()}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (ALLOWED[path.extname(file.originalname).toLowerCase()]) cb(null, true);
  else cb(new Error('Letterhead must be a PNG, JPG or PDF file'), false);
};

module.exports = multer({ storage, fileFilter, limits: { fileSize: 10 * 1024 * 1024 } });
module.exports.LETTERHEAD_TYPES = ALLOWED;
