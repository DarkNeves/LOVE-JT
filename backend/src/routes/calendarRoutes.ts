import { Router } from 'express';
import {
  checkRefreshToken,
  updateRefreshToken,
  fetchRefreshToken,
  fetchUpcomingEvents,
  createEvent,
} from '../controllers/calendarController';

const router = Router();

router.get('/events', fetchUpcomingEvents);
router.get('/', checkRefreshToken);
router.put('/', updateRefreshToken);
router.get('/token', fetchRefreshToken);
router.post('/', createEvent);

export default router;
