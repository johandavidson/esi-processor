# esi-processor
![node](https://img.shields.io/node/v/esi-processor.svg?style=popout-square) ![npm](https://img.shields.io/npm/v/esi-processor.svg?style=popout-square)

A processor for processing ESI tags in html documents. Currently supporting `esi:include`, `esi:remove`, `esi:comment`, `<!--esi -->`, `esi:choose`, `esi:try` and `esi:vars`.

## Installation
```node
npm install esi-processor
```

## Usage

```node
const esi = require('esi-processor').ESI;

const processed = await esi(html, [options]);
```

## Options
You can use the following options:

### BaseUrl
Set the absolute URL of the template for resolving relative `esi:include` URIs. Use a trailing slash for a directory URL. Nested includes resolve against the URL of their containing fragment; provide `BaseUrl` when the initial template URL is not otherwise available.

### Headers
Add custom HTTP headers for remote esi:includes e.g. ```{ 'X-Custom-Header': 'x-custom-value' }```

### IgnoreEsiChooseTags
Ignore the esi:choose tags, only returning a comment

### XmlMode
Use xmlMode (defaults to `true`). This option is passed to `htmlparser2`.

### Verbose
Print extended log to the console.

### ParallelProcessing
Process sibling nodes in parallel (useful when multiple `esi:include` tags fetch remote content). Defaults to `false`.

### ParallelProcessingMaxConcurrency
Optional max concurrency for `ParallelProcessing`. Defaults to unlimited sibling concurrency when `ParallelProcessing` is enabled.

## Notes

- `esi:vars` resolves variables recursively in descendant text nodes and attributes inside the `esi:vars` block.
- Outside `esi:vars`, variables are only resolved in the attributes of ESI tags (e.g. `esi:include src`).
- ESI tags nested inside `esi:vars` are processed after variable substitution.
- ESI elements declared in the `http://www.edge-delivery.org/esi/1.0` namespace are recognized regardless of their prefix. The conventional `esi:` prefix is also accepted when undeclared.
- Supported variables are `HTTP_ACCEPT_LANGUAGE`, `HTTP_COOKIE`, `HTTP_HOST`, `HTTP_REFERER`, `HTTP_USER_AGENT` and `QUERY_STRING`. Unknown uppercase ESI variable names resolve to an empty string; non-ESI expressions such as jQuery's `$(document)` are left untouched.
- `HTTP_USER_AGENT` supports the case-sensitive `browser`, `version` and `os` substructures. Variables accept ESI `|default` values when their value is empty or unknown.
- `esi:comment` and `esi:remove` are omitted from processed output. Failed includes try `alt` when provided; without a successful `alt`, they throw unless `onerror="continue"` is set.
- `esi:inline` is optional in ESI 1.0 and is not implemented. `IgnoreEsiChooseTags` and JavaScript-style `&&`, `||`, `===`, and `!==` expressions are compatibility extensions.
