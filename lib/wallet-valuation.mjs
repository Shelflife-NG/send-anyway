// Currency selection and price estimates, never used for signing or spending limits.
const defaultCurrencies = ["USD","NGN","EUR","GBP","CAD","AUD","ZAR","GHS","KES","JPY","INR","CHF","CNY","AED","BRL","MXN","SGD","NZD","PHP","IDR","UGX","TZS","RWF","XAF","XOF"];
const regionCurrency = {
  US:"USD",NG:"NGN",GB:"GBP",CA:"CAD",AU:"AUD",ZA:"ZAR",GH:"GHS",KE:"KES",JP:"JPY",IN:"INR",CH:"CHF",CN:"CNY",AE:"AED",BR:"BRL",MX:"MXN",SG:"SGD",NZ:"NZD",PH:"PHP",ID:"IDR",UG:"UGX",TZ:"TZS",RW:"RWF",
  DE:"EUR",FR:"EUR",ES:"EUR",IT:"EUR",NL:"EUR",BE:"EUR",PT:"EUR",IE:"EUR",AT:"EUR",FI:"EUR",GR:"EUR",SK:"EUR",SI:"EUR",LT:"EUR",LV:"EUR",EE:"EUR",HR:"EUR",LU:"EUR",CY:"EUR",MT:"EUR",
  SN:"XOF",BJ:"XOF",CI:"XOF",BF:"XOF",ML:"XOF",NE:"XOF",TG:"XOF",GW:"XOF",CM:"XAF",GA:"XAF",TD:"XAF",CG:"XAF",CF:"XAF",GQ:"XAF",
  EG:"EGP",ET:"ETB",MA:"MAD",DZ:"DZD",TN:"TND",SD:"SDG",ZM:"ZMW",BW:"BWP",MZ:"MZN",AO:"AOA",CD:"CDF",MW:"MWK",SL:"SLE",LR:"LRD",GM:"GMD",GN:"GNF",SO:"SOS",
  KR:"KRW",HK:"HKD",TW:"TWD",TH:"THB",VN:"VND",MY:"MYR",PK:"PKR",BD:"BDT",LK:"LKR",NP:"NPR",IL:"ILS",SA:"SAR",QA:"QAR",KW:"KWD",OM:"OMR",BH:"BHD",TR:"TRY",JO:"JOD",
  NO:"NOK",SE:"SEK",DK:"DKK",PL:"PLN",CZ:"CZK",HU:"HUF",RO:"RON",BG:"BGN",IS:"ISK",UA:"UAH",RS:"RSD",AL:"ALL",GE:"GEL",AM:"AMD",AZ:"AZN",
  AR:"ARS",CL:"CLP",CO:"COP",PE:"PEN",UY:"UYU",PY:"PYG",BO:"BOB",CR:"CRC",PA:"PAB",GT:"GTQ",DO:"DOP",JM:"JMD",TT:"TTD",EC:"USD",SV:"USD"
};
const fiatCodes = new Set(typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("currency") : defaultCurrencies);
const excluded = new Set(["XAU","XAG","XPD","XPT","XDR","XTS","XXX","XSU","XUA","XBA","XBB","XBC","XBD"]);
export const isFiat = code => typeof code === "string" && /^[A-Z]{3}$/.test(code) && fiatCodes.has(code) && !excluded.has(code);
const positive = v => Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null;

export function currencyForLocale(locale) {
  try { const region = new Intl.Locale(locale).region; const code = regionCurrency[region]; return isFiat(code) ? code : "USD"; }
  catch { return "USD"; }
}

export function normalizeMarketRates(payload) {
  if (payload?.data?.currency !== "USD" || !payload.data.rates || typeof payload.data.rates !== "object") return null;
  const raw = payload.data.rates;
  const xlmPerUsd = positive(raw.XLM), usdcPerUsd = positive(raw.USDC);
  const fx = { USD: 1 };
  for (const [code, value] of Object.entries(raw)) if (isFiat(code) && positive(value) !== null) fx[code] = positive(value);
  return { xlmUsd: xlmPerUsd === null ? null : 1 / xlmPerUsd, usdcUsd: usdcPerUsd === null ? null : 1 / usdcPerUsd, fx };
}

export function currencyOptions(rates, selected = "USD") {
  const available = rates?.fx ? Object.keys(rates.fx).filter(isFiat) : defaultCurrencies;
  return Array.from(new Set(["USD", ...available, selected])).filter(isFiat).sort((a,b)=>a==="USD"?-1:b==="USD"?1:a.localeCompare(b));
}

export function walletValuation(balances, rates, currency) {
  if (!balances) return { total: null, xlm: null, usdc: null };
  const fx = positive(rates?.fx?.[currency]);
  const value = (amount, usd) => {
    const a = Number(amount);
    if (!Number.isFinite(a) || a < 0 || amount === null || amount === undefined || amount === "") return null;
    if (a === 0) return 0;
    const p = positive(usd);
    if (p === null || fx === null) return null;
    const result = a * p * fx;
    return Number.isFinite(result) ? result : null;
  };
  const xlm = value(balances.xlm, rates?.xlmUsd), usdc = value(balances.usdc, rates?.usdcUsd);
  const total = xlm !== null && usdc !== null && Number.isFinite(xlm + usdc) ? xlm+usdc : null;
  return {total,xlm,usdc};
}
export function formatFiat(value, currency, locale) {
  if (value === null || !Number.isFinite(value)) return "Unavailable";
  return new Intl.NumberFormat(locale, {style:"currency",currency,currencyDisplay:"narrowSymbol"}).format(value);
}

export function currencyName(code) { try { return new Intl.DisplayNames(["en"], {type:"currency"}).of(code) || code; } catch { return code; } }
