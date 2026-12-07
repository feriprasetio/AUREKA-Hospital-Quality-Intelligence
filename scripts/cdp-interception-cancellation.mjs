// An invalid interception may arrive before its matching network-cancel event.
export async function wasCancelledInterception(error, networkId, cancelled, settle = () => new Promise(resolve => setTimeout(resolve, 400))) {
  if (!/Invalid InterceptionId/i.test(error.message) || typeof networkId !== 'string' || !networkId) return false
  if (cancelled.has(networkId)) return true
  await settle()
  return cancelled.has(networkId)
}
