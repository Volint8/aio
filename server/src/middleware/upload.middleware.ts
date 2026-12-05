import multer from 'multer';
import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const fileFilter = (req: any, file: any, cb: any) => {
    // Accept only common document/image types
    if (file.mimetype.startsWith('image/') ||
        file.mimetype === 'application/pdf' ||
        file.mimetype === 'application/msword' ||
        file.mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
        file.mimetype === 'text/plain') {
        cb(null, true);
    } else {
        cb(new Error('INVALID_FILE_TYPE'), false);
    }
};

export const upload = multer({
    storage: storage,
    fileFilter: fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024 // 5MB limit
    }
});

/** One file under the given field, with upload problems answered as readable JSON instead of a server error. */
export const uploadSingle = (field: string) => (req: Request, res: Response, next: NextFunction) => {
    upload.single(field)(req, res, (error: unknown) => {
        if (!error) return next();
        if (error instanceof multer.MulterError) {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? 'That file is over 5 MB. Try a smaller file, or add a link instead.'
                : 'That upload did not work. Try again with one file.';
            return res.status(400).json({ error: message });
        }
        if (error instanceof Error && error.message === 'INVALID_FILE_TYPE') {
            return res.status(400).json({ error: 'Upload a PDF, Word document, text file or image.' });
        }
        return next(error);
    });
};
