import * as Stellar from "@stellar/stellar-sdk";
export function validDirectAddress(value) {return typeof value==="string"&&(Stellar.StrKey.isValidEd25519PublicKey(value)||Stellar.StrKey.isValidMed25519PublicKey(value));}
export function baseAddress(value){if(!validDirectAddress(value))throw Error("Invalid Stellar address.");return Stellar.extractBaseAddress(value);}
export function operationRecipient(op){return op?.to_muxed||op?.to||"";}
