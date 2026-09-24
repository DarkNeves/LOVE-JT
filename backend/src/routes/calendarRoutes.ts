import { Router } from 'express';
import {
  checkRefreshToken,
  updateRefreshToken,
  fetchUpcomingEvents,
  createEvent,
  updateCalendarEvent,
  deleteCalendarEvent,
} from '../controllers/calendarController';

const router = Router();

router.get('/events', fetchUpcomingEvents);
router.patch('/events/:eventId', updateCalendarEvent);
router.delete('/events/:eventId', deleteCalendarEvent);
router.get('/', checkRefreshToken);
router.put('/', updateRefreshToken);
router.post('/', createEvent);

export default router;
