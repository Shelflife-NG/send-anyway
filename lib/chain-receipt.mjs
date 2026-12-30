// A transaction hash alone does not establish that a particular payment settled.
export function classifyChainReceipt(tx, page) {
  const common = {kind:"transaction",title:"Transaction",amount:"",asset:"",status:tx.successful?"done":"failed",from:tx.source_account||"",to:"",receivingWallet:"",detail:"This confirms a transaction, not a specific payment."};
  if (!tx.successful) return {...common,detail:"This transaction did not complete."};
  const ops=page?.records;
  if (!Array.isArray(ops)||ops.length!==1||Number(tx.operation_count)!==1) return common;
  const o=ops[0], path=["path_payment_strict_send","path_payment_strict_receive"].includes(o.type);
  if (!path && !["payment","create_account"].includes(o.type)) return common;
  const from=o.from_muxed||o.from||o.funder||o.source_account||"", to=o.to_muxed||o.to||o.account||"";
  const amount=String(o.amount||o.starting_balance||""), asset=o.asset_type==="native"||o.type==="create_account"?"XLM":o.asset_code||"";
  if (!from||!to||!asset||!/^\d+(\.\d{1,7})?$/.test(amount))return common;
  const swap=path && from===to;
  return {...common,kind:swap?"swap":"send",title:swap?"Swap":"Payment delivered",status:swap?"done":"landed",amount,asset,assetIssuer:o.asset_issuer||"",from,to,receivingWallet:to,detail:"Verify the network, asset and receiving wallet."};
}
