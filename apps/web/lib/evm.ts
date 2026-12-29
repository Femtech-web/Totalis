import type { RemoteChain } from "@totalis/core";

interface Provider {
  request(call: { method: string; params?: unknown[] }): Promise<unknown>;
}

/** Sends one prepared call from whatever Ethereum wallet the browser has. */
export async function sendOnEvm(
  chain: RemoteChain,
  call: { to: string; data: string },
): Promise<string> {
  const provider = (window as { ethereum?: Provider }).ethereum;
  if (!provider) throw new Error("This browser has no Ethereum wallet installed.");
  const [from] = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  const chainId = `0x${chain.chainId.toString(16)}`;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    const UNKNOWN_CHAIN = 4902;
    if ((error as { code?: number }).code !== UNKNOWN_CHAIN) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: chain.name,
          rpcUrls: [chain.rpcUrls[1] ?? chain.rpcUrls[0]],
          blockExplorerUrls: [chain.explorerUrl],
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        },
      ],
    });
  }
  return (await provider.request({
    method: "eth_sendTransaction",
    params: [{ from, to: call.to, data: call.data }],
  })) as string;
}
