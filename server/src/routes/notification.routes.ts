import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { getPreferences, getPushConfig, sendTestPush, subscribe, unsubscribe, updatePreferences } from '../controllers/push.controller';
import { clearReadNotifications, getNotifications, markAllAsRead, markAsRead, sendAlert } from '../controllers/notification.controller';

const router = Router();

router.get('/push/config', getPushConfig);
router.post('/push/subscribe', authenticateToken, subscribe);
router.post('/push/unsubscribe', authenticateToken, unsubscribe);
router.post('/push/test', authenticateToken, sendTestPush);
router.get('/preferences', authenticateToken, getPreferences);
router.patch('/preferences', authenticateToken, updatePreferences);
router.post('/send-alert', authenticateToken, sendAlert);
router.get('/', authenticateToken, getNotifications);
router.patch('/read-all', authenticateToken, markAllAsRead);
router.delete('/read', authenticateToken, clearReadNotifications);
router.patch('/:notificationId/read', authenticateToken, markAsRead);

export default router;
