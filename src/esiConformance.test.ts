import { ESI } from './app';
import nock from 'nock';
import httpMocks from 'node-mocks-http';
import axios from 'axios';

const choose = (expression: string): string =>
    `<esi:choose><esi:when test="${expression}">yes</esi:when><esi:otherwise>no</esi:otherwise></esi:choose>`;

describe('ESI 1.0 conformance', () => {
    afterEach(() => {
        nock.cleanAll();
        jest.restoreAllMocks();
    });

    test.each([
        ["'2'&lt;'10'", 'yes'],
        ["'2'&gt;'10'", 'no'],
        ["'02'==2", 'yes'],
        ["'3.01.23'&gt;'1.05a'", 'yes'],
        ["'02'=='2'", 'yes'],
        ['(1&lt;2)&amp;(3&gt;2)', 'yes'],
        ['(1==2)&#124;(2==2)', 'yes'],
        ["'2'&lt;'10a'", 'no']
    ])('evaluates XML expression %s', async (expression, expected) => {
        expect(await ESI(choose(expression))).toBe(expected);
    });

    test('resolves unknown ESI variables and defaults without affecting jQuery', async () => {
        const html = '<esi:vars>$(UNKNOWN)|$(UNKNOWN|fallback)|$(UNKNOWN{key}|\'new user\')|$(document)</esi:vars>';
        expect(await ESI(html)).toBe('|fallback|new user|$(document)');
    });

    test('resolves variables in expressions without a request', async () => {
        expect(await ESI(choose("$(UNKNOWN|fallback)=='fallback'"))).toBe('yes');
        expect(await ESI(choose("$(HTTP_HOST|fallback)=='fallback'"))).toBe('yes');
    });

    test('supports parentheses in quoted defaults and pipes in dictionary keys', async () => {
        const req = httpMocks.createRequest({ headers: { Cookie: 'a|b=value; a\'b=second' } });
        const html = '<esi:vars>$(UNKNOWN|\'new (user)\')|$(HTTP_COOKIE{a|b}|fallback)|$(HTTP_COOKIE{a\'b})</esi:vars>';
        expect(await ESI(html, undefined, req)).toBe('new (user)|value|second');
    });

    test('preserves numeric spelling when comparing a variable with a nonnumeric operand', async () => {
        const req = httpMocks.createRequest({ headers: { Cookie: 'value=02' } });
        expect(await ESI(choose("$(HTTP_COOKIE{value})&lt;'1x'"), undefined, req)).toBe('yes');
    });

    test('decodes URI entities before substituting request variables', async () => {
        const server = nock('http://esi.test').get('/path').query(true).reply(200, 'ok');
        const requestSpy = jest.spyOn(axios, 'get');
        const req = httpMocks.createRequest({ query: { value: '&amp;' } });
        const html = '<esi:include src="http://esi.test/path?a=$(QUERY_STRING{value})&amp;b=2"/>';
        expect(await ESI(html, undefined, req)).toBe('ok');
        expect(requestSpy).toHaveBeenCalledWith('http://esi.test/path?a=&amp;&b=2', { responseType: 'text' });
        expect(server.isDone()).toBe(true);
    });

    test('resolves escaped URI attributes relative to the template and nested fragment', async () => {
        const server = nock('http://esi.test')
            .get('/fragments/one?x=1&y=2')
            .reply(200, '<esi:include src="../two"/>')
            .get('/two')
            .reply(200, 'nested');

        const html = '<esi:include src="../fragments/one?x=1&amp;y=2"/>';
        expect(await ESI(html, { BaseUrl: 'http://esi.test/pages/index.html' })).toBe('nested');
        expect(server.isDone()).toBe(true);
    });

    test('resolves relative alt against the containing template', async () => {
        const server = nock('http://esi.test')
            .get('/pages/missing').reply(404)
            .get('/fallback').reply(200, 'alternate');
        const html = '<esi:include src="missing" alt="../fallback"/>';
        expect(await ESI(html, { BaseUrl: 'http://esi.test/pages/index.html' })).toBe('alternate');
        expect(server.isDone()).toBe(true);
    });

    test('processes ESI comments inside included fragments', async () => {
        const server = nock('http://esi.test').get('/fragment')
            .reply(200, '<!--esi <esi:vars>$(HTTP_HOST)</esi:vars> -->');
        const req = httpMocks.createRequest({ headers: { Host: 'example.test' } });
        expect(await ESI('<esi:include src="http://esi.test/fragment"/>', undefined, req)).toBe(' example.test ');
        expect(server.isDone()).toBe(true);
    });

    test('processes ESI comments even when the esi prefix is bound to another namespace', async () => {
        const html = '<root xmlns:esi="urn:other"><!--esi <p>visible</p> --></root>';
        expect(await ESI(html)).toBe('<root xmlns:esi="urn:other"> <p>visible</p> </root>');
    });

    test('preserves namespace bindings inside ESI comments', async () => {
        const html = '<root xmlns:e="http://www.edge-delivery.org/esi/1.0">'
            + '<!--esi <e:comment text="hidden"/><b>visible</b> --></root>';
        expect(await ESI(html)).toBe('<root xmlns:e="http://www.edge-delivery.org/esi/1.0"> <b>visible</b> </root>');
    });

    test('does not process ESI comment text inside an HTML script', async () => {
        const html = '<script>const x = "<!--esi <p>example</p> -->";</script>';
        expect(await ESI(html, { XmlMode: false })).toBe(html);
    });

    test('user-agent dictionary keys are case-sensitive', async () => {
        const req = httpMocks.createRequest({ headers: { 'User-Agent': 'Mozilla/5.0' } });
        expect(await ESI('<esi:vars>$(HTTP_USER_AGENT{version})|$(HTTP_USER_AGENT{Browser}|unknown)</esi:vars>', undefined, req))
            .toBe('5.0|unknown');
    });

    test('undefined substructures and missing user-agent values use their defaults', async () => {
        const req = httpMocks.createRequest({ headers: { Host: 'example.test', Referer: 'https://example.test/' } });
        const html = '<esi:vars>$(HTTP_HOST{x}|host-default)|$(HTTP_REFERER{x}|referer-default)'
            + '|$(HTTP_USER_AGENT{browser}|agent-default)|$(QUERY_STRING{toString}|query-default)</esi:vars>';
        expect(await ESI(html, undefined, req)).toBe('host-default|referer-default|agent-default|query-default');
    });

    test('does not evaluate variables in comments or discarded branches inside esi:vars', async () => {
        const req = httpMocks.createRequest();
        jest.spyOn(req, 'header').mockImplementation(() => {
            throw new Error('unexpected variable resolution');
        });
        const html = '<esi:vars><esi:comment text="$(HTTP_HOST)"/><esi:remove>$(HTTP_HOST)</esi:remove>'
            + '<esi:choose><esi:when test="1==0">$(HTTP_HOST)</esi:when>'
            + '<esi:otherwise>safe</esi:otherwise></esi:choose></esi:vars>';
        expect(await ESI(html, undefined, req)).toBe('safe');
    });

    test('does not extend the variable scope into included fragments', async () => {
        const server = nock('http://esi.test').get('/vars')
            .reply(200, '<p>$(HTTP_HOST)</p><esi:vars>$(HTTP_HOST)</esi:vars>');
        const req = httpMocks.createRequest({ headers: { Host: 'example.test' } });
        const html = '<esi:vars><esi:include src="http://esi.test/vars"/></esi:vars>';
        expect(await ESI(html, undefined, req)).toBe('<p>$(HTTP_HOST)</p>example.test');
        expect(server.isDone()).toBe(true);
    });

    test('keeps variable scopes isolated during parallel processing', async () => {
        const req = httpMocks.createRequest({ headers: { Host: 'example.test' } });
        const html = '<esi:vars><span>$(HTTP_HOST)</span></esi:vars><p>$(HTTP_HOST)</p>';
        expect(await ESI(html, { ParallelProcessing: true, ParallelProcessingMaxConcurrency: 2 }, req))
            .toBe('<span>example.test</span><p>$(HTTP_HOST)</p>');
    });

    test('does not turn non-include errors into esi:except output', async () => {
        const req = httpMocks.createRequest();
        jest.spyOn(req, 'header').mockImplementation(() => {
            throw new Error('request failure');
        });
        const html = '<esi:try><esi:attempt><esi:vars>$(HTTP_HOST)</esi:vars></esi:attempt>'
            + '<esi:except>fallback</esi:except></esi:try>';
        await expect(ESI(html, undefined, req)).rejects.toThrow('request failure');
    });

    test('propagates a nested include failure rather than retrying the parent alt', async () => {
        const server = nock('http://esi.test')
            .get('/parent').reply(200, '<esi:include src="/child"/>')
            .get('/child').reply(500);
        const html = '<esi:include src="http://esi.test/parent" alt="http://esi.test/alternate"/>';
        await expect(ESI(html)).rejects.toThrow('http://esi.test/child');
        expect(server.isDone()).toBe(true);
    });

    test('continues an attempt after a failed include with onerror continue', async () => {
        const server = nock('http://esi.test').get('/missing').reply(500);
        const html = '<esi:try><esi:attempt>before<esi:include src="http://esi.test/missing"'
            + ' onerror="continue"/>after</esi:attempt><esi:except>fallback</esi:except></esi:try>';
        expect(await ESI(html)).toBe('beforeafter');
        expect(server.isDone()).toBe(true);
    });

    test('renders except after both the primary and alternate include fail', async () => {
        const server = nock('http://esi.test').get('/missing').reply(500).get('/alternate').reply(404);
        const html = '<esi:try><esi:attempt>before<esi:include src="http://esi.test/missing"'
            + ' alt="http://esi.test/alternate"/>after</esi:attempt><esi:except>fallback</esi:except></esi:try>';
        expect(await ESI(html)).toBe('fallback');
        expect(server.isDone()).toBe(true);
    });
});
