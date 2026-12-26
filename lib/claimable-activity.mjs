// A claimable balance is not a credit until it is claimed. Horizon includes
// claimant accounts in operation history even when they did not submit it.
export function claimableDirection(op,wallet){
  const source=op.source_account||"";
  const recipient=(op.claimants||[]).find(c=>c.destination!==source&&c.predicate?.abs_before);
  const expiry=recipient?.predicate?.abs_before;
  if(source===wallet)return {kind:"send",title:"Waiting transfer",sign:"-",recipient:recipient?.destination||"",expiry};
  if(recipient?.destination===wallet||(op.claimants||[]).some(c=>c.destination===wallet))return {kind:"receive",title:"Incoming claimable transfer",sign:"",recipient:wallet,expiry};
  return null;
}
