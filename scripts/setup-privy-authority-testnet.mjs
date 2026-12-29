// Backward-compatible entry point, always Testnet.
process.env.AUTHORITY_NETWORK="testnet";
await import("./setup-privy-authority.mjs");
