export const usableRecipient=v=>typeof v==="string"&&!v.includes("*")&&v.length<=254&&(/^G[A-Z2-7]{55}$|^M[A-Z2-7]{68}$/.test(v)||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
export function activityMatches(i,q){q=q.trim().toLowerCase();return !q||[i.title,i.detail,i.status,i.amountText,i.at,i.txHash,i.sender,i.receiver,i.send?.contact].some(v=>String(v||"").toLowerCase().includes(q));}
const cell=v=>{let s=String(v??"");if(/^\s*[=+\-@]|^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
export const activityCsv=items=>[["Date","Type","Status","Amount","Network","Transaction hash"],...items.map(i=>[i.at,i.title,i.status,i.amountText,i.network,i.txHash])].map(r=>r.map(cell).join(",")).join("\r\n");
export const paymentRequest=(origin,wallet,network,asset,amount)=>origin+"/send?"+new URLSearchParams({receiver:wallet,network,asset,amount});

export function parsePaymentQr(value,origin) {
 if(usableRecipient(value)&&/^[GM]/.test(value))return {receiver:value};
 try{const u=new URL(value);if(u.origin!==origin||u.pathname!=="/send")return null;const receiver=u.searchParams.get("receiver"),network=u.searchParams.get("network"),asset=u.searchParams.get("asset"),amount=u.searchParams.get("amount");if(!receiver||!/^G[A-Z2-7]{55}$|^M[A-Z2-7]{68}$/.test(receiver)||!["mainnet","testnet"].includes(network)||!["USDC","XLM"].includes(asset)||!/^\d*\.?\d+$/.test(amount)||!Number.isFinite(Number(amount))||Number(amount)<=0||((amount.split(".")[1]||"").length>7))return null;return {receiver,network,asset,amount};}catch{return null;}
}
