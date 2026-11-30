import axios from 'axios';
import { createTextNode, DomElement, isTagNode } from '../common/dom';
import { EsiFile, EsiProcessorOptions, HttpRequestOptions } from '../common/types';
import { ProcessWithVarsScope } from './process';
import { ParseHtml } from './parseHtml';
import { Request } from 'express';
import { EsiIncludeError } from './esiIncludeError';

export const ProcessEsiInclude = async (esiElement: DomElement, options?: EsiProcessorOptions, req?: Request): Promise<DomElement[]> => {
    if (!isTagNode(esiElement)) {
        throw new Error('Invalid esi:include element.');
    }

    const attribs = esiElement.attribs || {};
    let lastError: Error | undefined;
    let failedUrl = '';
    for (const url of [attribs.src, attribs.alt]) {
        if (!url) {
            continue;
        }
        let resolvedUrl = url;
        let file: EsiFile;
        try {
            if (!/^https?:\/\//i.test(url)) {
                resolvedUrl = options && options.BaseUrl ? new URL(url, options.BaseUrl).href : new URL(url).href;
            }
            const requestOptions: HttpRequestOptions = {};
            if (options && options.Headers) {
                requestOptions.headers = options.Headers;
            }
            file = await _request(resolvedUrl, requestOptions);
        } catch (error) {
            failedUrl = resolvedUrl;
            lastError = error instanceof Error ? error : new Error(String(error));
            continue;
        }

        const fragmentOptions = { ...options, BaseUrl: resolvedUrl };
        if (_isJsonContentType(file.contentType)) {
            return await ProcessWithVarsScope(false, fragmentOptions, req, createTextNode(file.data));
        }
        return await ProcessWithVarsScope(false, fragmentOptions, req, ...await ParseHtml(file.data, fragmentOptions));
    }

    if (attribs.onerror && attribs.onerror.toLowerCase() === 'continue') {
        return [];
    }

    let message = failedUrl
        ? 'Couldn\'t get requested url: ' + failedUrl
        : 'Couldn\'t get requested url.';
    if (lastError) {
        message += ' (' + lastError.message + ')';
    }
    throw new EsiIncludeError(message);
};

const _isJsonContentType = (contentType: string): boolean => {
    return contentType.split(';')[0].trim().toLowerCase() === 'application/json';
};

const _request = async (url: string, options: HttpRequestOptions): Promise<EsiFile> => {
    try {
        const response = await axios.get<string>(url, { ...options, responseType: 'text' });
        const contentTypeHeader = response.headers['content-type'];
        const contentType = typeof contentTypeHeader === 'string'
            ? contentTypeHeader
            : Array.isArray(contentTypeHeader) && contentTypeHeader.length > 0
                ? contentTypeHeader[0]
                : '';
        return { data: response.data || '', contentType };
    } catch (error) {
        if (axios.isAxiosError(error) && error.response) {
            throw new Error('Request failed with status ' + error.response.status);
        }
        throw error instanceof Error ? error : new Error(String(error));
    }
};
