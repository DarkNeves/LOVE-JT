import { Router } from 'express';
import {
  createRoomTrack,
  getRoomTrack,
  updateRoomTrack,
  deleteRoomTrack,
  deleteRoomTrackByRoomId,
  searchTracks,
  playTrack,
  pausePlayback,
  skipToNext,
  skipToPrevious,
  setVolume,
  getAuthUrl,
  exchangeCodeForToken,
} from '../controllers/spotifyController';
import { authMiddleware } from '../middleware/auth';

const router = Router();

router.use(authMiddleware);

router.get('/auth/url', getAuthUrl);
router.post('/auth/callback', exchangeCodeForToken);

router.post('/room', createRoomTrack);
router.get('/room/:user_id', getRoomTrack);
router.put('/room/:user_id', updateRoomTrack);
router.delete('/room/:user_id', deleteRoomTrack);
router.delete('/room/delete/:room_id', deleteRoomTrackByRoomId);
router.get('/search', searchTracks);

router.post('/play', playTrack);
router.post('/pause', pausePlayback);
router.post('/next', skipToNext);
router.post('/previous', skipToPrevious);
router.post('/volume', setVolume);

export default router;
