import { DomElement, getEsiTagName, isTagNode } from '../common/dom';
import { ProcessEsiRemove } from './processEsiRemove';
import { ProcessOther } from './processOther';
import { ProcessEsiRenderWithoutProcessing } from './processEsiRemoveWithoutProcessing';
import { ProcessEsiChoose } from './processEsiChoose';
import { ProcessEsiInclude } from './processEsiInclude';
import { ProcessEsiComment } from './processEsiComment';
import { EsiProcessorOptions } from '../common/types';
import { ProcessEsiVars } from './processEsiVars';
import { Request } from 'express';
import { isEsiTag, ParseVars } from '../common/parseVars';
import { ProcessEsiTry } from './processEsiTry';
import { AsyncLocalStorage } from 'async_hooks';
import { decodeEsiAttribute, ParseHtml } from './parseHtml';
import { isComment } from 'domhandler';

interface ProcessContext {
    maxConcurrency: number;
    activeWorkers: number;
    queue: Array<() => void>;
}

interface ProcessExecutionState {
    context: ProcessContext;
    insideWorker: boolean;
    insideVars: boolean;
}

const processStateStorage = new AsyncLocalStorage<ProcessExecutionState>();

export const Process = async (options?: EsiProcessorOptions, request?: Request, ...elements: DomElement[]): Promise<DomElement[]> => {
    const processState = processStateStorage.getStore();
    if (!processState) {
        const rootContext: ProcessContext = {
            maxConcurrency: resolveMaxConcurrency(options),
            activeWorkers: 0,
            queue: []
        };
        return await processStateStorage.run({ context: rootContext, insideWorker: false, insideVars: false }, async () => {
            return await processElements(elements, options, request);
        });
    }

    return await processElements(elements, options, request);
};

export const ProcessWithVarsScope = async (
    insideVars: boolean, options?: EsiProcessorOptions, request?: Request, ...elements: DomElement[]
): Promise<DomElement[]> => {
    const state = processStateStorage.getStore();
    if (!state) {
        throw new Error('ESI variable scope requires an active processing context.');
    }
    return await processStateStorage.run({ ...state, insideVars }, async () => {
        return await processElements(elements, options, request);
    });
};

const resolveMaxConcurrency = (options?: EsiProcessorOptions): number => {
    if (!options || !options.ParallelProcessing) {
        return 1;
    }
    if (!options.ParallelProcessingMaxConcurrency || options.ParallelProcessingMaxConcurrency < 1) {
        return Number.MAX_SAFE_INTEGER;
    }
    return Math.floor(options.ParallelProcessingMaxConcurrency);
};

const processElements = async (elements: DomElement[], options?: EsiProcessorOptions, request?: Request): Promise<DomElement[]> => {
    const processState = processStateStorage.getStore();
    const shouldParallelize = !!options && options.ParallelProcessing && elements.length > 1 &&
        !!processState && !processState.insideWorker && processState.context.maxConcurrency > 1;

    if (shouldParallelize && processState) {
        const tasks = elements.map(async (currentElement) => {
            return await runWithLimiter(processState.context, async () => {
                return await processStateStorage.run({ ...processState, insideWorker: true }, async () => {
                    if (options.Verbose) {
                        console.log('Process: Processing ' + (isTagNode(currentElement) ? currentElement.name : currentElement.type));
                    }
                    return await _process(currentElement, options, request);
                });
            });
        });

        const taskResults = await Promise.allSettled(tasks);
        const firstRejection = taskResults.find((taskResult) => taskResult.status === 'rejected') as PromiseRejectedResult | undefined;
        if (firstRejection) {
            throw firstRejection.reason;
        }
        return taskResults
            .filter((taskResult): taskResult is PromiseFulfilledResult<DomElement[]> => taskResult.status === 'fulfilled')
            .flatMap((taskResult) => taskResult.value);
    }

    const returnvalue: DomElement[] = [];
    for (let i = 0; i < elements.length; i++) {
        const currentElement = elements[i];
        if (options && options.Verbose) {
            console.log('Process: Processing ' + (isTagNode(currentElement) ? currentElement.name : currentElement.type));
        }
        returnvalue.push(...await _process(currentElement, options, request));
    }
    return returnvalue;
};

const runWithLimiter = async (context: ProcessContext, worker: () => Promise<DomElement[]>): Promise<DomElement[]> => {
    await acquireWorkerSlot(context);
    try {
        return await worker();
    } finally {
        releaseWorkerSlot(context);
    }
};

const acquireWorkerSlot = async (context: ProcessContext): Promise<void> => {
    if (context.activeWorkers < context.maxConcurrency) {
        context.activeWorkers++;
        return;
    }

    await new Promise<void>((resolve) => {
        context.queue.push(() => {
            context.activeWorkers++;
            resolve();
        });
    });
};

const releaseWorkerSlot = (context: ProcessContext): void => {
    context.activeWorkers--;
    const nextWorker = context.queue.shift();
    if (nextWorker) {
        nextWorker();
    }
};

const _process = async (element: DomElement, options?: EsiProcessorOptions, request?: Request): Promise<DomElement[]> => {
    if (isComment(element) && element.data.startsWith('esi')) {
        const content = await ParseHtml(element.data.slice(3), options);
        content.forEach((child) => {
            child.parent = element.parent;
        });
        return await Process(options, request, ...content);
    }

    const esiTagName = getEsiTagName(element);
    if (esiTagName === 'include' && isTagNode(element)) {
        for (const name of Object.keys(element.attribs)) {
            element.attribs[name] = decodeEsiAttribute(element.attribs[name], options);
        }
        element = ParseVars(element, request);
    } else if (!isEsiTag(element) && processStateStorage.getStore()?.insideVars) {
        element = ParseVars(element, request);
    }
    if (!isTagNode(element)) {
        return await ProcessOther(element, options, request);
    }

    switch (esiTagName) {
        case 'include':
            return await ProcessEsiInclude(element, options, request);
        case 'comment':
            return ProcessEsiComment(element);
        case 'remove':
            return ProcessEsiRemove(element);
        case 'rwp':
            return await ProcessEsiRenderWithoutProcessing(element, options, request);
        case 'choose':
            return await ProcessEsiChoose(element, options, request);
        case 'try':
            return await ProcessEsiTry(element, options, request);
        case 'vars':
            return await ProcessEsiVars(element, options, request);
        default:
            return await ProcessOther(element, options, request);
    }
};
