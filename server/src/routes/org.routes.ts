import { Router } from 'express';
import { getMySelfReview, listSelfReviews, saveMySelfReview, submitMySelfReview } from '../controllers/selfReview.controller';
import { getMyGoals } from '../controllers/goals.controller';
import {
  checkInKeyResult, commentOnKeyResult, createKeyResult, getOkrBoard, getReviewStatus, listSignedAppraisals, signOffAppraisal, updateCycle,
} from '../controllers/leadership.controller';
import {
    getOrgs,
    createOrg,
    updateOrg,
    getOrgById,
    addMember,
    updateMemberRole,
    getOrgNameSuggestions,
    createInvite,
    listInvites,
    resendInvite,
    resendInviteById,
    deleteInvite,
    removeMember,
    reactivateMember,
    createTeam,
    getTeams,
    updateTeam,
    deleteTeam,
    listClients,
    createClient,
    updateClient,
    deleteClient,
    createOkr,
    listOkrs,
    listUserOkrs,
    updateOkr,
    deleteOkr,
    duplicateOkr,
    reviewKeyResult,
    previewAppraisal,
    generateAdvancedAppraisal,
    listAdvancedAppraisals,
    listUnfinishedAppraisalBatches,
    exportAppraisalPdf,
    exportAppraisalZip,
    deleteAppraisal,
    getAudit,
    bulkInviteMembers,
    listQuotes,
    createQuote,
    deleteQuote
} from '../controllers/org.controller';
import { authenticateToken } from '../middleware/auth.middleware';
import multer from 'multer';

const router = Router();

// Configure multer for file uploads (in-memory storage)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024 // 5MB limit
    },
    fileFilter: (req, file, cb) => {
        const allowedMimes = [
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
            'application/vnd.ms-excel', // .xls
            'text/csv' // .csv
        ];
        if (allowedMimes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Invalid file type. Only Excel and CSV files are allowed.'));
        }
    }
});

router.get('/name-suggestions', getOrgNameSuggestions);
router.get('/', authenticateToken, getOrgs);
router.post('/', authenticateToken, createOrg);
router.patch('/:id', authenticateToken, updateOrg);
router.get('/:id', authenticateToken, getOrgById);
router.get('/:id/my-goals', authenticateToken, getMyGoals);
router.get('/:id/self-review', authenticateToken, getMySelfReview);
router.put('/:id/self-review', authenticateToken, saveMySelfReview);
router.post('/:id/self-review/submit', authenticateToken, submitMySelfReview);
router.get('/:id/self-reviews', authenticateToken, listSelfReviews);
router.get('/:id/review-status', authenticateToken, getReviewStatus);
router.put('/:id/cycle', authenticateToken, updateCycle);
router.get('/:id/okr-board', authenticateToken, getOkrBoard);
router.post('/:id/key-results', authenticateToken, createKeyResult);
router.post('/:id/key-results/:keyResultId/comments', authenticateToken, commentOnKeyResult);
router.put('/:id/key-results/:keyResultId/check-in', authenticateToken, checkInKeyResult);
router.get('/:id/appraisals/signed', authenticateToken, listSignedAppraisals);
router.post('/:id/appraisals/sign-off', authenticateToken, signOffAppraisal);
router.post('/:id/members', authenticateToken, addMember);
router.patch('/:id/members/:memberId/role', authenticateToken, updateMemberRole);
router.post('/:id/invites', authenticateToken, createInvite);
router.post('/:id/invites/bulk', authenticateToken, upload.single('file'), bulkInviteMembers);
router.get('/:id/invites', authenticateToken, listInvites);
router.post('/invites/:token/resend', authenticateToken, resendInvite);
router.post('/:id/invites/:inviteId/resend', authenticateToken, resendInviteById);
router.delete('/:id/invites/:inviteId', authenticateToken, deleteInvite);
router.delete('/:id/members/:memberId', authenticateToken, removeMember);
router.post('/:id/members/reactivate', authenticateToken, reactivateMember);
router.post('/:id/teams', authenticateToken, createTeam);
router.get('/:id/teams', authenticateToken, getTeams);
router.patch('/:id/teams/:teamId', authenticateToken, updateTeam);
router.delete('/:id/teams/:teamId', authenticateToken, deleteTeam);

router.get('/:id/clients', authenticateToken, listClients);
router.post('/:id/clients', authenticateToken, createClient);
router.patch('/:id/clients/:clientId', authenticateToken, updateClient);
router.delete('/:id/clients/:clientId', authenticateToken, deleteClient);

router.post('/:id/okrs', authenticateToken, createOkr);
router.get('/:id/okrs', authenticateToken, listOkrs);
router.get('/:id/okrs/user/:userId', authenticateToken, listUserOkrs);
router.patch('/:id/okrs/:okrId', authenticateToken, updateOkr);
router.post('/:id/okrs/:okrId/duplicate', authenticateToken, duplicateOkr);
router.post('/:id/okrs/:okrId/key-results/:keyResultId/review', authenticateToken, reviewKeyResult);
router.delete('/:id/okrs/:okrId', authenticateToken, deleteOkr);

router.post('/:id/appraisals/preview', authenticateToken, previewAppraisal);
router.post('/:id/appraisals/generate', authenticateToken, generateAdvancedAppraisal);
router.get('/:id/appraisals', authenticateToken, listAdvancedAppraisals);
router.get('/:id/appraisal-batches/unfinished', authenticateToken, listUnfinishedAppraisalBatches);
router.get('/:id/appraisals/:batchId/export', authenticateToken, exportAppraisalPdf);
router.get('/:id/appraisals/:batchId/export.zip', authenticateToken, exportAppraisalZip);
router.delete('/:id/appraisals/:appraisalId', authenticateToken, deleteAppraisal);
router.get('/:id/audit', authenticateToken, getAudit);

// Quotes
router.get('/:id/quotes', authenticateToken, listQuotes);
router.post('/:id/quotes', authenticateToken, createQuote);
router.delete('/:id/quotes/:quoteId', authenticateToken, deleteQuote);

export default router;
