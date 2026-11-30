import { Request } from 'express';

const escapeRegExp = (value: string): string => {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

export const ESIVARIABLES = {
    HTTP_ACCEPT_LANGUAGE: (req: Request, language?: string) => {
        const header = req.header('accept-language') || '';
        if (language === undefined) {
            return header;
        }
        if (!language) {
            return false;
        }
        return header.split(',').some((entry) => entry.split(';')[0].trim().toLowerCase() === language.toLowerCase());
    },
    HTTP_COOKIE: (req: Request, cookie?: string) => {
        const header = req.header('cookie') || '';
        if (cookie === undefined) {
            return header;
        }
        if (!cookie) {
            return '';
        }
        const safeCookieName = escapeRegExp(cookie);
        return header
            .replace(new RegExp(`(?:(?:^|.*;\\s*)${safeCookieName}\\s*\\=\\s*([^;]*).*$)|^.*$`), '$1');
    },
    HTTP_HOST: (req: Request, key?: string) => key === undefined ? req.header('host') || '' : '',
    HTTP_REFERER: (req: Request, key?: string) => key === undefined ? req.header('referer') || '' : '',
    HTTP_USER_AGENT: (req: Request, attribute?: string) => {
        const userAgent = req.header('user-agent') || '';
        if (attribute === undefined) {
            return userAgent;
        }
        if (!userAgent) {
            return '';
        }

        if (attribute === 'browser') {
            if (/MSIE|Trident/i.test(userAgent)) {
                return 'MSIE';
            }
            return /Mozilla|Firefox|Chrome|Safari/i.test(userAgent) ? 'MOZILLA' : 'OTHER';
        }
        if (attribute === 'version') {
            const version = userAgent.match(/(?:MSIE |rv:|Firefox\/|Chrome\/|Version\/)([\d.]+)/i)
                || userAgent.match(/Mozilla\/([\d.]+)/i);
            return version ? version[1] : '';
        }
        if (attribute === 'os') {
            if (/Windows|Win(9|NT)/i.test(userAgent)) {
                return 'WIN';
            }
            if (/Macintosh|Mac OS/i.test(userAgent)) {
                return 'MAC';
            }
            if (/Linux|X11|Unix/i.test(userAgent)) {
                return 'UNIX';
            }
            return 'OTHER';
        }
        return '';
    },
    QUERY_STRING: (req: Request, query?: string) => {
        if (query !== undefined) {
            return query && Object.prototype.hasOwnProperty.call(req.query, query) ? req.query[query] : '';
        }
        const url = req.originalUrl || req.url || '';
        const queryStart = url.indexOf('?');
        return queryStart === -1 ? '' : url.slice(queryStart + 1);
    }
};
