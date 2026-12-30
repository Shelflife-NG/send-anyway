export function paymentMemo(type,value) {
 if(!type||type==="none")return {type:"none",value:""};
 if(type==="text"&&typeof value==="string"&&value.length&&new TextEncoder().encode(value).length<=28)return {type,value};
 if(type==="id"&&typeof value==="string"&&/^\d{1,20}$/.test(value)&&BigInt(value)<=18446744073709551615n)return {type,value:String(BigInt(value))};
 throw Error("Enter a valid memo (text up to 28 bytes or numeric ID).");
}
export function matchesPaymentMemo(memo,type,value){try{const expected=paymentMemo(type,value);return memo.type===expected.type&&(expected.type==="none"||String(memo.value)===expected.value);}catch{return false;}}
