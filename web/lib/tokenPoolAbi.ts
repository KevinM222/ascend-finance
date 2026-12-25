/** Minimal CCIP TokenPool (v1.5) read ABI: rate-limit buckets toward a remote chain and configured lanes. */
export const tokenPoolAbi = [
  {
    type: "function",
    name: "getCurrentOutboundRateLimiterState",
    stateMutability: "view",
    inputs: [{ name: "remoteChainSelector", type: "uint64" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "tokens", type: "uint128" },
          { name: "lastUpdated", type: "uint32" },
          { name: "isEnabled", type: "bool" },
          { name: "capacity", type: "uint128" },
          { name: "rate", type: "uint128" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "getCurrentInboundRateLimiterState",
    stateMutability: "view",
    inputs: [{ name: "remoteChainSelector", type: "uint64" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "tokens", type: "uint128" },
          { name: "lastUpdated", type: "uint32" },
          { name: "isEnabled", type: "bool" },
          { name: "capacity", type: "uint128" },
          { name: "rate", type: "uint128" },
        ],
      },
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
