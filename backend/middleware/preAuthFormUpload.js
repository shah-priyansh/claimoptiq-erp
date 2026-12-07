// Multer instance for an insurer / TPA's blank cashless pre-auth form
// (POST /insurance/:id/preauth-form, POST /tpa/:id/preauth-form). PDF only;
// files land in uploads/preauth-forms/ and the master row stores the path.
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const dir = path.join(__dirname, '..', 'uploads', 'preauth-forms');

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    cb(null, `${req.params.id}-${Date.now()}.pdf`);
  },
});

const fileFilter = (req, file, cb) => {
  const isPdf = path.extname(file.originalname).toLowerCase() === '.pdf' || file.mimetype === 'application/pdf';
  if (isPdf) cb(null, true);
  else cb(new Error('Only PDF files are allowed'), false);
};

module.exports = multer({ storage, fileFilter, limits: { fileSize: 20 * 1024 * 1024 } });
