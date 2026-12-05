import { Router } from 'express';
import { getTasks, createTask, getTaskById, updateTask, deleteTask, duplicateTask, addComment, getStats, uploadAttachment, addLinkAttachment, getMemberStats, getTeamDistribution, deleteComment, deleteAttachment, restoreTask, submitWork, getSubmissions, reviewSubmission, getActivityTimeline, getTaskKrImpacts, upsertTaskKrImpacts } from '../controllers/task.controller';
import { authenticateToken } from '../middleware/auth.middleware';
import { uploadSingle } from '../middleware/upload.middleware';

const router = Router();

router.get('/', authenticateToken, getTasks);
router.post('/', authenticateToken, createTask);
router.get('/stats', authenticateToken, getStats);
router.get('/team-stats', authenticateToken, getMemberStats);
router.get('/team-distribution', authenticateToken, getTeamDistribution);
router.get('/:id/submissions', authenticateToken, getSubmissions);
router.get('/:id/kr-impacts', authenticateToken, getTaskKrImpacts);
router.get('/:id/activity', authenticateToken, getActivityTimeline);
router.post('/:id/submit', authenticateToken, submitWork);
router.post('/:id/submissions/:submissionId/review', authenticateToken, reviewSubmission);
router.put('/:id/kr-impacts', authenticateToken, upsertTaskKrImpacts);
router.post('/:id/restore', authenticateToken, restoreTask);
router.post('/:id/duplicate', authenticateToken, duplicateTask);
router.get('/:id', authenticateToken, getTaskById);
router.put('/:id', authenticateToken, updateTask);
router.delete('/:id', authenticateToken, deleteTask);
router.post('/:id/comments', authenticateToken, addComment);
router.delete('/comments/:commentId', authenticateToken, deleteComment);
router.post('/:id/attachments', authenticateToken, uploadSingle('file'), uploadAttachment);
router.post('/:id/attachments/link', authenticateToken, addLinkAttachment);
router.delete('/attachments/:attachmentId', authenticateToken, deleteAttachment);

export default router;
