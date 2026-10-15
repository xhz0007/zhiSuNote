import { Router } from 'express';
import multer from 'multer';
import { requireAuth } from '../../middleware/auth';
import { importEnexController, downloadEnexReportController } from './enex.controller';

const router = Router();

// Memory storage for ENEX parsing, with 50MB file size limit
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
});

router.post('/enex', requireAuth, upload.single('file'), importEnexController);
router.post('/report/download', requireAuth, downloadEnexReportController);
router.post('/enex/report/download', requireAuth, downloadEnexReportController);
router.post('/', requireAuth, upload.single('file'), importEnexController);

export const enexRouter = router;

