import { isAxiosError } from 'axios';

/** Message métier renvoyé par l'API, ou le texte de repli fourni. */
export const getApiErrorMessage = (error: unknown, fallback: string): string => {
    if (!isAxiosError<{ message?: string | string[] }>(error)) return fallback;
    const message = error.response?.data?.message;
    return (Array.isArray(message) ? message.join(' ') : message) || fallback;
};
