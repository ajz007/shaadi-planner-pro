const key = 'spp-budget-draft'
export function rememberBudget(values: Record<string,number>) {
  try {
    sessionStorage.setItem(key,JSON.stringify({values,at:Date.now()}))
    return true
  } catch { return false }
}
export function forgetBudget() {
  try { sessionStorage.removeItem(key) } catch { /* unavailable */ }
}
export function readBudget(): Record<string,number> | undefined {
  try {
    const data = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (data && Number.isFinite(data.at) && data.at <= Date.now() && Date.now()-data.at < 3600000 &&
        Object.entries(data.values).every(([k,v]) => ['Venue','Rooms','Decor','Photography','Other','Food','Reserve'].includes(k) &&
          typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 1000000000)) return data.values
  } catch { /* Invalid draft */ }
  forgetBudget()
}
