// Only source-defined test callbacks are serialized. All variable data travels
// as CDP CallArgument values, never as executable JavaScript.
export async function callBrowserFunction(send, fn, args = []) {
  if (typeof fn !== 'function') throw new TypeError('A source-defined browser callback is required')
  const context = await send('Runtime.evaluate', { expression: 'globalThis', returnByValue: false })
  if (context.exceptionDetails || !context.result?.objectId) throw new Error('Browser execution context unavailable')
  const objectId = context.result.objectId
  try {
    const response = await send('Runtime.callFunctionOn', {
      objectId,
      functionDeclaration: Function.prototype.toString.call(fn),
      arguments: args.map(value => ({ value })),
      awaitPromise: true,
      returnByValue: true,
    })
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
    return response.result.value
  } finally {
    // Navigation may destroy the remote handle before cleanup. Preserve the
    // original execution result or exception rather than masking it.
    await send('Runtime.releaseObject', { objectId }).catch(() => {})
  }
}
