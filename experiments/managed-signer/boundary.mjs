import { Horizon } from "@stellar/stellar-sdk";
import { authorizeAndSignTestnetClaim } from "./authorize.mjs";
// Trusted process configuration, not a public app route. sql must be a
// separately controlled database connection with no app write permissions.
export function createManagedTestnetBoundary({sql,authority,signer}){
  if(!sql||!authority||!signer)throw Error("Independent signer configuration is required.");
  const horizon=new Horizon.Server("https://horizon-testnet.stellar.org");
  return request=>authorizeAndSignTestnetClaim(request,{
    authority,signer,
    readTransfer:async id=>{
      const rows=await sql`select id,network,status,sender,destination,asset,issuer,amount,balance_id as "balanceId",create_tx as "createTx",expires_at as "expiresAt" from verified_testnet_deposits where id=${id}`;
      if(!rows[0])return null;
      return {...rows[0],expiresAt:new Date(rows[0].expiresAt).toISOString()};
    },
    readClaimable:id=>horizon.claimableBalances().claimableBalance(id).call(),
    claimOnce:async ({id,balanceId,jti,txHash,expiresAt})=>{
      const rows=await sql`insert into claim_authorizations(id,balance_id,jti,tx_hash,grant_expires_at)
        values(${id},${balanceId},${jti},${txHash},${new Date(expiresAt).toISOString()})
        on conflict do nothing returning id`;
      return rows.length===1;
    }
  });
}
