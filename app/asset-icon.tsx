/** Identifying marks from Cryptocurrency Icons. Adjacent text names the asset. */
export function AssetIcon({asset,size=24}:{asset:string;size?:number}){
 const code=asset==="XLM"?"xlm":asset==="USDC"?"usdc":null;
 return code?<img className="asset-logo" src={"/assets/"+code+".svg"} width={size} height={size} alt="" aria-hidden="true"/>:null;
}
