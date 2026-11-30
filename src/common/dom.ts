import { AnyNode, Comment, Element, ProcessingInstruction, Text, hasChildren, isComment, isDirective, isTag, isText } from 'domhandler';

export type DomElement = AnyNode;

const esiNamespace = 'http://www.edge-delivery.org/esi/1.0';

export const isTagNode = (node: DomElement): node is Element => {
    return isTag(node);
};

export const getEsiTagName = (node: DomElement): string | undefined => {
    if (!isTagNode(node)) {
        return undefined;
    }

    const separator = node.name.indexOf(':');
    const prefix = separator === -1 ? '' : node.name.slice(0, separator);
    const localName = separator === -1 ? node.name : node.name.slice(separator + 1);
    const namespaceAttribute = prefix ? 'xmlns:' + prefix : 'xmlns';
    let ancestor: DomElement | null = node;

    while (ancestor) {
        if (isTagNode(ancestor) && Object.prototype.hasOwnProperty.call(ancestor.attribs, namespaceAttribute)) {
            return ancestor.attribs[namespaceAttribute] === esiNamespace ? localName : undefined;
        }
        ancestor = ancestor.parent;
    }

    return prefix === 'esi' ? localName : undefined;
};

export const hasChildNodes = (node: DomElement): boolean => {
    return hasChildren(node);
};

export const getChildNodes = (node: DomElement): DomElement[] => {
    return hasChildren(node) ? node.children : [];
};

export const setChildNodes = (node: DomElement, children: DomElement[]): void => {
    if (hasChildren(node)) {
        node.children = children;
    }
};

export const isDataNode = (node: DomElement): node is Text | Comment | ProcessingInstruction => {
    return isText(node) || isComment(node) || isDirective(node);
};

export const createCommentNode = (value: string): DomElement => {
    return new Comment(value);
};

export const createTextNode = (value: string): DomElement => {
    return new Text(value);
};
