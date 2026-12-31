/** Minimal CCIP v2.0.0 TokenPool read ABI: rate-limit buckets toward a remote chain and configured lanes. */
const tokenBucketComponents = [
  { name: "tokens", type: "uint128" },
  { name: "lastUpdated", type: "uint32" },
  { name: "isEnabled", type: "bool" },
  { name: "capacity", type: "uint128" },
  { name: "rate", type: "uint128" },
] as const;

export const tokenPoolAbi = [
  {
    type: "function",
    name: "getCurrentRateLimiterState",
    stateMutability: "view",
    inputs: [
      { name: "remoteChainSelector", type: "uint64" },
      { name: "fastFinality", type: "bool" },
    ],
    outputs: [
      { name: "outboundRateLimiterState", type: "tuple", components: tokenBucketComponents },
      { name: "inboundRateLimiterState", type: "tuple", components: tokenBucketComponents },
    ],
  },
  {
    type: "function",
    name: "getSupportedChains",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint64[]" }],
  },
] as const;
