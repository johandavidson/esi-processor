import { DomElement, getChildNodes } from '../common/dom';
import { EsiProcessorOptions } from '../common/types';
import { Request } from 'express';
import { ProcessWithVarsScope } from './process';

export const ProcessEsiVars = async (element: DomElement, options?: EsiProcessorOptions, request?: Request): Promise<DomElement[]> => {
    const children = getChildNodes(element);
    return await ProcessWithVarsScope(true, options, request, ...children);
};
