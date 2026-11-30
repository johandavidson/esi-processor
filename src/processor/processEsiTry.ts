import { DomElement, getChildNodes, getEsiTagName } from '../common/dom';
import { EsiProcessorOptions } from '../common/types';
import { Request } from 'express';
import { Process } from './process';

export const ProcessEsiTry = async (tryElement: DomElement, options?: EsiProcessorOptions, req?: Request): Promise<DomElement[]> => {
    const children = getChildNodes(tryElement);
    const attemptElements = children.filter((element) => getEsiTagName(element) === 'attempt');
    const exceptElements = children.filter((element) => getEsiTagName(element) === 'except');
    if (attemptElements.length !== 1 || exceptElements.length !== 1) {
        return [];
    }

    try {
        return await Process(options, req, ...getChildNodes(attemptElements[0]));
    } catch {
        return await Process(options, req, ...getChildNodes(exceptElements[0]));
    }
};
