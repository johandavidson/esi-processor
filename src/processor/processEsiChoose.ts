import { createCommentNode, DomElement, getChildNodes, getEsiTagName, isTagNode } from '../common/dom';
import { Process } from './process';
import { EsiProcessorOptions } from '../common/types';
import { Request } from 'express';
import { substituteVariables } from '../common/parseVars';
import { decodeEsiAttribute } from './parseHtml';

export const ProcessEsiChoose = async (chooseElement: DomElement, options?: EsiProcessorOptions, req?: Request): Promise<DomElement[]> => {
    if (options && options.IgnoreEsiChooseTags) {
        return [createCommentNode('esi:choose')];
    }

    const children = getChildNodes(chooseElement);
    const whenElements = children.filter((element) => getEsiTagName(element) === 'when');
    const otherwiseElements = children.filter((element) => getEsiTagName(element) === 'otherwise');
    if (whenElements.length === 0 || otherwiseElements.length > 1) {
        return [];
    }

    const contentElement = findMatchingChooseChild(children, options, req);
    if (!contentElement) {
        return [];
    }

    return await Process(options, req, ...getChildNodes(contentElement));
};

const findMatchingChooseChild = (children: DomElement[], options?: EsiProcessorOptions, req?: Request): DomElement | undefined => {
    return children.find((element) => resolveWhenContent(element, options, req) !== undefined) ||
        children.find((element) => getEsiTagName(element) === 'otherwise');
};

const resolveWhenContent = (whenElement: DomElement, options?: EsiProcessorOptions, req?: Request): DomElement[] | undefined => {
    if (!isTagNode(whenElement) || getEsiTagName(whenElement) !== 'when') {
        return undefined;
    }

    const testExpression = whenElement.attribs ? whenElement.attribs.test : undefined;
    if (testExpression === undefined) {
        return undefined;
    }

    return evaluateExpression(decodeEsiAttribute(testExpression, options), req) ? getChildNodes(whenElement) : undefined;
};

const evaluateExpression = (expression: string, req?: Request): boolean => {
    const trimmed = unwrapOuterParentheses(expression.trim());
    if (!trimmed) {
        return false;
    }

    const orSegments = splitByOperator(trimmed, '||');
    if (orSegments.length > 1) {
        return orSegments.some((segment) => evaluateExpression(segment, req));
    }

    const singleOrSegments = splitByOperator(trimmed, '|');
    if (singleOrSegments.length > 1) {
        return singleOrSegments.some((segment) => evaluateExpression(segment, req));
    }

    const andSegments = splitByOperator(trimmed, '&&');
    if (andSegments.length > 1) {
        return andSegments.every((segment) => evaluateExpression(segment, req));
    }

    const singleAndSegments = splitByOperator(trimmed, '&');
    if (singleAndSegments.length > 1) {
        return singleAndSegments.every((segment) => evaluateExpression(segment, req));
    }

    if (trimmed[0] === '!') {
        return !evaluateExpression(trimmed.slice(1), req);
    }

    return evaluateComparison(trimmed, req);
};

const evaluateComparison = (expression: string, req?: Request): boolean => {
    const comparators = ['===', '!==', '==', '!=', '>=', '<=', '>', '<'];

    for (const comparator of comparators) {
        const parts = splitByOperator(expression, comparator);
        if (parts.length === 2) {
            const left = parseLiteral(parts[0], req);
            const right = parseLiteral(parts[1], req);
            if (left === undefined || right === undefined || left === '' || right === '') {
                return false;
            }

            const leftText = String(left);
            const rightText = String(right);
            const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
            const bothNumbers = numeric.test(leftText) && numeric.test(rightText);
            const leftComparable = bothNumbers ? Number(leftText) : leftText;
            const rightComparable = bothNumbers ? Number(rightText) : rightText;
            switch (comparator) {
                case '===':
                    return bothNumbers ? leftComparable === rightComparable : left === right;
                case '!==':
                    return bothNumbers ? leftComparable !== rightComparable : left !== right;
                case '==':
                    return leftComparable === rightComparable;
                case '!=':
                    return leftComparable !== rightComparable;
                case '>':
                    return leftComparable > rightComparable;
                case '>=':
                    return leftComparable >= rightComparable;
                case '<':
                    return leftComparable < rightComparable;
                case '<=':
                    return leftComparable <= rightComparable;
            }
        }
    }

    const value = parseLiteral(expression, req);
    if (typeof value === 'string' && expression.trim()[0] !== '\'' && expression.trim()[0] !== '"' &&
        value.trim() !== '' && !isNaN(Number(value))) {
        return Boolean(Number(value));
    }
    return value !== undefined ? Boolean(value) : false;
};

const splitByOperator = (expression: string, operator: string): string[] => {
    const parts: string[] = [];
    let currentPart = '';
    let quoteCharacter = '';
    let parenthesisDepth = 0;

    for (let i = 0; i < expression.length; i++) {
        const currentCharacter = expression[i];
        const isQuoted = quoteCharacter !== '';
        if (!isQuoted && (currentCharacter === '\'' || currentCharacter === '"')) {
            quoteCharacter = currentCharacter;
            currentPart += currentCharacter;
            continue;
        }
        if (isQuoted && currentCharacter === quoteCharacter) {
            quoteCharacter = '';
            currentPart += currentCharacter;
            continue;
        }
        if (!isQuoted && currentCharacter === '(') {
            parenthesisDepth++;
            currentPart += currentCharacter;
            continue;
        }
        if (!isQuoted && currentCharacter === ')' && parenthesisDepth > 0) {
            parenthesisDepth--;
            currentPart += currentCharacter;
            continue;
        }

        if (!isQuoted && parenthesisDepth === 0 && expression.slice(i, i + operator.length) === operator) {
            parts.push(currentPart.trim());
            currentPart = '';
            i += operator.length - 1;
            continue;
        }

        currentPart += currentCharacter;
    }

    parts.push(currentPart.trim());
    return parts;
};

const parseLiteral = (value: string, req?: Request): string | number | boolean | undefined => {
    const trimmedValue = unwrapOuterParentheses(value.trim());
    if (!trimmedValue) {
        return undefined;
    }

    if ((trimmedValue[0] === '\'' && trimmedValue[trimmedValue.length - 1] === '\'') ||
        (trimmedValue[0] === '"' && trimmedValue[trimmedValue.length - 1] === '"')) {
        return resolveInterpolatedVariables(trimmedValue.slice(1, -1), req);
    }
    const hasInterpolation = trimmedValue.indexOf('$(') !== -1;
    const interpolatedValue = resolveInterpolatedVariables(trimmedValue, req);
    if (interpolatedValue === 'true') {
        return true;
    }
    if (interpolatedValue === 'false') {
        return false;
    }
    if (hasInterpolation && interpolatedValue === '') {
        return interpolatedValue;
    }

    const numberValue = Number(interpolatedValue);
    if (!isNaN(numberValue)) {
        return interpolatedValue;
    }

    return hasInterpolation ? interpolatedValue : undefined;
};

const unwrapOuterParentheses = (expression: string): string => {
    let normalizedExpression = expression;
    while (normalizedExpression[0] === '(' && normalizedExpression[normalizedExpression.length - 1] === ')' &&
        hasBalancedOuterParentheses(normalizedExpression)) {
        normalizedExpression = normalizedExpression.slice(1, -1).trim();
    }
    return normalizedExpression;
};

const hasBalancedOuterParentheses = (expression: string): boolean => {
    let quoteCharacter = '';
    let depth = 0;

    for (let i = 0; i < expression.length; i++) {
        const currentCharacter = expression[i];
        const isQuoted = quoteCharacter !== '';

        if (!isQuoted && (currentCharacter === '\'' || currentCharacter === '"')) {
            quoteCharacter = currentCharacter;
            continue;
        }
        if (isQuoted && currentCharacter === quoteCharacter) {
            quoteCharacter = '';
            continue;
        }
        if (isQuoted) {
            continue;
        }

        if (currentCharacter === '(') {
            depth++;
            continue;
        }
        if (currentCharacter === ')') {
            depth--;
            if (depth === 0 && i < expression.length - 1) {
                return false;
            }
        }
    }

    return depth === 0;
};

const resolveInterpolatedVariables = (value: string, req?: Request): string => {
    // Unknown tokens become '' so a test expression never compares against literal $(...) text.
    return substituteVariables(value, req, true);
};
