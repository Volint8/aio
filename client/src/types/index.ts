export interface User {
    id: string;
    email: string;
    name: string;
    role: 'USER' | 'ADMIN' | 'TEAM_LEAD' | 'MEMBER';
}

export interface Organization {
    id: string;
    name: string;
}

export interface Task {
    id: string;
    title: string;
    description?: string;
    status: 'CREATED' | 'IN_PROGRESS' | 'IN_REVIEW' | 'COMPLETED' | 'DONE' | 'ON_HOLD' | 'CANCELLED';
    priority: 'LOW' | 'MEDIUM' | 'HIGH';
    dueDate?: string;
    assigneeId?: string;
}

export interface Comment {
    id: string;
    content: string;
    taskId: string;
    userId: string;
    createdAt: string;
    user: User;
}

export interface Attachment {
    id: string;
    type: 'FILE' | 'LINK';
    filePath?: string;
    fileName?: string;
    fileType?: string;
    url?: string;
    taskId: string;
    createdAt: string;
}

export interface WorkSubmission {
    id: string;
    taskId: string;
    userId: string;
    description?: string;
    submittedAt: string;
    status: 'PENDING' | 'REVIEWED' | 'APPROVED' | 'REJECTED';
    reviewNotes?: string;
    reviewedAt?: string;
    reviewedBy?: string;
    user?: User;
}

export interface ActivityLog {
    id: string;
    taskId: string;
    userId?: string;
    action: string;
    description: string;
    metadata?: Record<string, unknown> | null;
    createdAt: string;
    user?: User;
}

/** What a failed API call carries, as the pages read it. */
export type ApiError = {
    message?: string;
    response?: { status?: number; data?: { error?: string | { message?: string } } };
};

/** The server's error message from a failed API call, if it sent one. */
export const apiErrorText = (err: ApiError | null | undefined): string | undefined => {
    const e = err?.response?.data?.error;
    return typeof e === 'string' ? e : e?.message;
};
