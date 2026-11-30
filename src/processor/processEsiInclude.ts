import axios from 'axios';
import urljoin from 'url-join';
import { createTextNode, DomElement, isTagNode } from '../common/dom';
import { EsiFile, EsiProcessorOptions, HttpRequestOptions } from '../common/types';
import { Process } from './process';
import { ParseHtml } from './parseHtml';
import { Request } from 'express';

const isAbsoluteHttpUrl = (url: string): boolean => {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
        return false;
    }
};

export const ProcessEsiInclude = async (esiElement: DomElement, options?: EsiProcessorOptions, req?: Request): Promise<DomElement[]> => {
    if (!isTagNode(esiElement)) {
        throw new Error('Invalid esi:include element.');
    }

    const attribs = esiElement.attribs || {};
    let content: DomElement[] | undefined;
    let failedUrl: string | undefined;
    for (const url of [attribs.src, attribs.alt]) {
        if (!url) {
            continue;
        }
        try {
            content = await _processUrl(url, options, req);
            if (content !== undefined) {
                return content;
            }
        } catch (error) {
            failedUrl = url;
        }
    }

    if (attribs.onerror && attribs.onerror.toLowerCase() === 'continue') {
        return [];
    }

    const message = failedUrl
        ? 'Couldn\'t get requested url: ' + failedUrl
        : 'Couldn\'t get requested url.';
    throw new Error(message);
};

const _processUrl = async (url: string | undefined, options?: EsiProcessorOptions, req?: Request): Promise<DomElement[] | undefined> => {
    if (!url || url === '') {
        return undefined;
    }
    if (options && options.BaseUrl && !isAbsoluteHttpUrl(url)) {
        url = urljoin(options.BaseUrl, url);
    }
    const requestOptions: HttpRequestOptions = {};
    if (options && options.Headers) {
        requestOptions['headers'] = options.Headers;
    }
    const file: EsiFile = await _request(url, requestOptions);
    if (_isJsonContentType(file.contentType)) {
        return await Process(options, req, createTextNode(file.data));
    }
    return await Process(options, req, ...await ParseHtml(file.data));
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
