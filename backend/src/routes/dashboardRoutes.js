import { Router } from 'express';
import { getDashboardOverview } from '../controllers/dashboardController.js';
import { requireAuth, requireRegisteredUser } from '../middleware/auth.js';

const router = Router();

router.use(requireAuth, requireRegisteredUser);
router.get('/overview', getDashboardOverview);

export default router;
