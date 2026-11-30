import { DomElement, getEsiTagName, isDataNode, isTagNode } from './dom';
import { Request } from 'express';
import { ESIVARIABLES } from './constants';

const esivarregex = /\$\((?:(?!\$\()(?:\{[^}]*\}|[^)'{]|'[^']*'))*\)/gm;
const esivarskeyregex = /\{[^}]*\}/m;
const esivarstart = '$(';

/**
 * Resolves a `$(NAME)` or `$(NAME{key})` token.
 * Returns `undefined` when NAME is not a supported ESI variable, so callers can decide
 * whether to keep the token (e.g. `$(document)` in inline scripts) or drop it.
 */
const resolveVariable = (token: string, req?: Request): string | undefined => {
    const body = token.slice(2, -1);
    let defaultSeparator = -1;
    let inKey = false;
    for (let i = 0; i < body.length; i++) {
        if (body[i] === '{') {
            inKey = true;
        } else if (body[i] === '}') {
            inKey = false;
        } else if (body[i] === '|' && !inKey) {
            defaultSeparator = i;
            break;
        }
    }
    const variable = (defaultSeparator === -1 ? body : body.slice(0, defaultSeparator)).trim();
    const defaultValue = defaultSeparator === -1 ? undefined : body.slice(defaultSeparator + 1).trim();
    const matches = variable.match(esivarskeyregex);
    const varkey = matches ? matches[0].slice(1, -1) : undefined;
    const varname = (matches ? variable.replace(esivarskeyregex, '') : variable).trim();
    const supported = Object.prototype.hasOwnProperty.call(ESIVARIABLES, varname);
    if (!supported && !/^[A-Z_][A-Z0-9_]*$/.test(varname)) {
        return undefined;
    }
    let value: unknown = supported && req ? ESIVARIABLES[varname](req, varkey) : '';
    if (value === undefined || value === null) {
        value = '';
    }
    if (value === '' && defaultValue !== undefined) {
        return defaultValue[0] === '\'' && defaultValue[defaultValue.length - 1] === '\''
            ? defaultValue.slice(1, -1)
            : defaultValue;
    }
    return String(value);
};

/**
 * Replaces every `$(...)` token in `value`. Tokens that are not supported ESI variables
 * are kept as written, or replaced with '' when `dropUnknown` is set.
 */
export const substituteVariables = (value: string, req?: Request, dropUnknown = false): string => {
    if (!value.includes(esivarstart)) {
        return value;
    }
    return value.replace(esivarregex, (token) => {
        const resolved = resolveVariable(token, req);
        if (resolved === undefined) {
            return dropUnknown ? '' : token;
        }
        return resolved;
    });
};

export const isEsiTag = (element: DomElement): boolean => {
    return getEsiTagName(element) !== undefined;
};

export const ParseVars = (element: DomElement, request?: Request): DomElement => {
    if (isTagNode(element) && element.attribs) {
        for (const prop in element.attribs) {
            element.attribs[prop] = substituteVariables(element.attribs[prop], request);
        }
    }
    if (isDataNode(element)) {
        element.data = substituteVariables(element.data, request);
    }
    return element;
};
