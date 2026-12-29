import { Networks } from "@stellar/stellar-sdk";
export const MAINNET_USDC_ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
export function authorityNetwork(network) {
  if (network === "testnet") return { network, passphrase: Networks.TESTNET, horizon: "https://horizon-testnet.stellar.org" };
  if (network === "mainnet") return { network, passphrase: Networks.PUBLIC, horizon: "https://horizon.stellar.org" };
  throw Error("Unsupported authority network.");
}
