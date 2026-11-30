import { DomElement } from '../common/dom';
import { getOuterHTML } from 'domutils';
import { Process } from './process';
import { ParseHtml } from './parseHtml';
import { EsiProcessorOptions } from '../common/types';
import { Request } from 'express';

const ProcessHtml = async (html: string, options?: EsiProcessorOptions, req?: Request): Promise<string> => {
    try {
        let _dom = await ParseHtml(html, options);
        _dom = await Process(options, req, ..._dom);
        return _parseDom(_dom);
    }
    catch (e) {
        throw e instanceof Error ? e : new Error(String(e));
    }
};

const _parseDom = (dom: DomElement[]): string => {
    return getOuterHTML(dom, { encodeEntities: false });
};

export { ProcessHtml };
