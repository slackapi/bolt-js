# parseAndVerifyHTTPRequest()

```ts
function parseAndVerifyHTTPRequest(
   options, 
   req, 
   _res?
): Promise<BufferedIncomingMessage>;
```

Defined in: [src/receivers/HTTPModuleFunctions.ts:84](https://github.com/slackapi/bolt-js/blob/main/src/receivers/HTTPModuleFunctions.ts#L84)

## Parameters

### options

[`RequestVerificationOptions`](../interfaces/RequestVerificationOptions.md)

### req

`IncomingMessage`

### \_res?

`ServerResponse`\<`IncomingMessage`\>

## Returns

`Promise`\<[`BufferedIncomingMessage`](../../../../interfaces/BufferedIncomingMessage.md)\>
