// Multer instance for a hospital's logo and sign & stamp images
// (POST /hospitals/:id/logo, /hospitals/:id/sign-stamp). PNG / JPG only;
// files land in uploads/hospital-images/ and the hospital row stores the path.
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const dir = path.join(__dirname, '..', 'uploads', 'hospital-images');
const ALLOWED = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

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
  else cb(new Error('Image must be a PNG or JPG file'), false);
};

module.exports = multer({ storage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } });
module.exports.IMAGE_TYPES = ALLOWED;
