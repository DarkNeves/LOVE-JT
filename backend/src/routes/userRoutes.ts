import { Router } from 'express';
import { onboard, signUp, fetchUser, updateProfile } from '../controllers/userController';
import {
  addGalleryMedia,
  getProfile,
  removeGalleryMedia,
  removeProfileImage,
  setProfileImage,
} from '../controllers/profileController';

const router = Router();

// Define routes
router.post('/', signUp);
router.get('/:userId/profile', getProfile);
router.post('/:userId/profile/images/:kind', setProfileImage);
router.delete('/:userId/profile/images/:kind', removeProfileImage);
router.post('/:userId/profile/media', addGalleryMedia);
router.delete('/:userId/profile/media/:mediaId', removeGalleryMedia);
router.put('/:userId', onboard);
router.get('/:userId', fetchUser);
router.patch('/:userId', updateProfile);

export default router;
